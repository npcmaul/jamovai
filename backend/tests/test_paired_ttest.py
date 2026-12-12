from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError
from scipy import stats as scipy_stats

from app.config import SettingsStore
from app.explain.cache import StaticConceptCache
from app.explain.fallback import build_context_aware_fallback
from app.explain.paired_fallback import build_paired_fallback
from app.explain.prompts import build_explain_prompts
from app.main import create_app
from app.schemas.explain import ExplainContextPayload, ExplanationDepth
from app.schemas.paired_ttest import PairedTTestOptions, PairedTTestRequest
from app.stats.datasets import parse_csv_bytes
from app.stats.engine import SciPyStatsEngine

CSV_TEXT = (
    "before,after,note\n"
    "10,12,a\n"
    "14,13,b\n"
    "20,24,c\n"
    "22,21,d\n"
    "28,32,e\n"
    "31,30,f\n"
)

FORBIDDEN_ELI5 = [
    re.compile(pattern, re.IGNORECASE)
    for pattern in (
        r"\bsd\b",
        r"\bdf\b",
        r"p-value",
        r"t-test",
        r"student's",
        r"levene",
        r"shapiro",
        r"cohen's d",
        r"variance",
        r"standard deviation",
        r"degrees of freedom",
        r"distribution",
        r"statistically significant",
        r"\bmedian\b",
        r"\bwhisker",
        r"\bquartile",
        r"\bboxplot\b",
        r"\boutliers?\b",
        r"\banova\b",
    )
]

PAIRED_TARGET_IDS = [
    ("paired.results.student.t", "table_cell", "Paired t statistic", 2.4),
    ("paired.results.student.p", "table_cell", "Paired t p", 0.061),
    ("paired.results.student.df", "table_cell", "Paired degrees of freedom", 5.0),
    ("paired.results.mean_diff", "table_cell", "Mean paired difference", 0.5),
    ("paired.results.ci", "table_cell", "95% confidence interval", 0.1),
    ("paired.results.cohens_d", "table_cell", "Cohen's d_z", 0.98),
    ("paired.assumptions.shapiro", "table_cell", "Shapiro-Wilk difference", 0.41),
    ("paired.descriptives.mean", "table_cell", "Mean of before", 20.8),
    ("paired.descriptives.sd", "table_cell", "SD of before", 7.9),
    ("paired.descriptives.n", "table_cell", "N of before", 6),
    ("paired.plot.boxplot", "plot_region", "Boxplot Difference", 2.0),
    ("paired.plot.boxplot.median", "plot_region", "Boxplot Median Difference", 1.0),
    ("paired.option.student_t", "option_control", "Student's paired option", True),
    ("paired.option.cohens_d", "option_control", "Effect size option", True),
    ("paired.option.shapiro_wilk", "option_control", "Normality option", True),
    ("paired.option.descriptives", "option_control", "Descriptives option", True),
    ("paired.option.boxplot", "option_control", "Boxplot option", True),
    ("paired.control.variable_1", "option_control", "First variable", "before"),
    ("paired.control.variable_2", "option_control", "Second variable", "after"),
]


def _record(csv_text: str = CSV_TEXT) -> Any:
    return parse_csv_bytes(csv_text.encode("utf-8"), dataset_id="synthetic", name="synthetic.csv")


def _run(csv_text: str = CSV_TEXT, **request_kwargs: Any) -> Any:
    request = PairedTTestRequest(dataset_id="synthetic", **request_kwargs)
    return SciPyStatsEngine().run_paired_ttest(_record(csv_text), request)


def _pairs(csv_text: str = CSV_TEXT) -> tuple[np.ndarray, np.ndarray]:
    record = _record(csv_text)
    first: list[float] = []
    second: list[float] = []
    for row in record.rows:
        left, right = row.get("before"), row.get("after")
        if left is None or right is None:
            continue
        first.append(float(left))
        second.append(float(right))
    return np.asarray(first), np.asarray(second)


def test_paired_ttest_matches_scipy_and_computes_effect_size() -> None:
    response = _run(
        variable_1="before",
        variable_2="after",
        options=PairedTTestOptions(boxplot=True),
    )
    first, second = _pairs()
    differences = first - second
    reference = scipy_stats.ttest_rel(first, second)
    n = differences.size
    sd_diff = float(differences.std(ddof=1))
    se_diff = sd_diff / np.sqrt(n)
    t_crit = float(scipy_stats.t.ppf(0.975, n - 1))
    mean_diff = float(differences.mean())

    assert response.analysis.test_id == "paired_ttest"
    assert (response.analysis.n_total, response.analysis.n_used) == (6, 6)
    assert response.analysis.n_missing == 0
    assert len(response.ttest_rows) == 1

    row = response.ttest_rows[0]
    assert row.statistic == pytest.approx(float(reference.statistic))
    assert row.p_value == pytest.approx(float(reference.pvalue))
    assert row.df == float(n - 1)
    assert row.mean_diff == pytest.approx(mean_diff)
    assert row.sd_diff == pytest.approx(sd_diff)
    assert row.se_diff == pytest.approx(se_diff)
    assert row.ci_low == pytest.approx(mean_diff - t_crit * se_diff)
    assert row.ci_high == pytest.approx(mean_diff + t_crit * se_diff)
    assert row.cohens_d == pytest.approx(mean_diff / sd_diff)

    shapiro = scipy_stats.shapiro(differences)
    assert response.assumptions.shapiro_wilk is not None
    assert response.assumptions.shapiro_wilk.residuals_statistic == pytest.approx(
        float(shapiro.statistic)
    )
    assert response.assumptions.shapiro_wilk.residuals_p_value == pytest.approx(
        float(shapiro.pvalue)
    )
    assert response.diagnostics.shapiro_p == pytest.approx(float(shapiro.pvalue))
    assert response.diagnostics.normality_violated is bool(shapiro.pvalue < 0.05)

    by_name = {desc.name: desc for desc in response.descriptives}
    assert set(by_name) == {"before", "after", "Difference"}
    assert by_name["before"].mean == pytest.approx(float(first.mean()))
    assert by_name["after"].mean == pytest.approx(float(second.mean()))
    assert by_name["Difference"].mean == pytest.approx(mean_diff)
    assert response.boxplot_groups is not None
    assert response.boxplot_groups[0].name == "Difference"
    assert response.boxplot_groups[0].n == n


def test_paired_boxplot_is_independent_of_descriptives_toggle() -> None:
    response = _run(
        variable_1="before",
        variable_2="after",
        options=PairedTTestOptions(descriptives=False, boxplot=True),
    )
    assert response.descriptives == []
    assert response.boxplot_groups is not None
    assert response.boxplot_groups[0].name == "Difference"
    assert response.boxplot_groups[0].n == response.analysis.n_used
    assert response.difference_sd == pytest.approx(response.ttest_rows[0].sd_diff)
    assert response.boxplot_groups[0].median == pytest.approx(
        float(np.median(_pairs()[0] - _pairs()[1]))
    )


def test_paired_ttest_drops_incomplete_pairs() -> None:
    response = _run("a,b\n1,2\n3,\n,5\n7,9\n10,13\n", variable_1="a", variable_2="b")
    assert response.analysis.n_total == 5
    assert response.analysis.n_used == 3
    assert response.analysis.n_missing == 2
    assert response.ttest_rows[0].df == 2.0


def test_paired_ttest_validates_columns_and_pair_count() -> None:
    with pytest.raises(ValueError, match="different columns"):
        _run(variable_1="before", variable_2="before")
    with pytest.raises(ValueError, match="not found"):
        _run(variable_1="before", variable_2="ghost")
    with pytest.raises(ValueError, match="not numeric"):
        _run(variable_1="before", variable_2="note")
    sparse = parse_csv_bytes(b"a,b\n1,2\n,4\n", dataset_id="sparse", name="sparse.csv")
    request = PairedTTestRequest(dataset_id="sparse", variable_1="a", variable_2="b")
    with pytest.raises(ValueError, match="at least 2 complete pairs"):
        SciPyStatsEngine().run_paired_ttest(sparse, request)


def test_paired_ttest_request_schema_is_strict() -> None:
    with pytest.raises(ValidationError):
        PairedTTestRequest(dataset_id="", variable_1="a", variable_2="b")
    with pytest.raises(ValidationError):
        PairedTTestRequest.model_validate(
            {
                "dataset_id": "synthetic",
                "variable_1": "a",
                "variable_2": "b",
                "rows": [{"a": 1}],
            }
        )
    with pytest.raises(ValidationError):
        PairedTTestRequest.model_validate(
            {
                "dataset_id": "synthetic",
                "variable_1": "a",
                "variable_2": "b",
                "options": {"student_t": True, "unknown": True},
            }
        )


def test_paired_ttest_rest_endpoint_upload_and_errors(tmp_path: Path) -> None:
    app = create_app(
        settings_store=SettingsStore(path=tmp_path / "settings.json"),
        concept_cache=StaticConceptCache(path=tmp_path / "cache.db"),
    )
    client = TestClient(app)

    upload = client.post(
        "/api/datasets/upload",
        files={"file": ("pairs.csv", CSV_TEXT.encode("utf-8"), "text/csv")},
    )
    assert upload.status_code == 201
    dataset_id = upload.json()["dataset"]["id"]

    ok = client.post(
        "/api/analyze/paired-ttest",
        json={"dataset_id": dataset_id, "variable_1": "before", "variable_2": "after"},
    )
    assert ok.status_code == 200
    body = ok.json()
    assert body["analysis"]["test_id"] == "paired_ttest"
    assert len(body["ttest_rows"]) == 1
    assert body["compute_ms"] < 150.0
    assert "scipy" in body["python_syntax"]

    assert (
        client.post(
            "/api/analyze/paired-ttest",
            json={"dataset_id": "ghost", "variable_1": "a", "variable_2": "b"},
        ).status_code
        == 404
    )
    assert (
        client.post(
            "/api/analyze/paired-ttest",
            json={"dataset_id": dataset_id, "variable_1": "before", "variable_2": "note"},
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/analyze/paired-ttest",
            json={
                "dataset_id": dataset_id,
                "variable_1": "before",
                "variable_2": "after",
                "extra": 1,
            },
        ).status_code
        == 422
    )


def _run_syntax(code: str, csv_path: Path) -> str:
    proc = subprocess.run(
        [sys.executable, "-c", code, str(csv_path)],
        capture_output=True,
        text=True,
        check=True,
        timeout=20,
    )
    return proc.stdout


def test_generated_paired_syntax_executes_and_matches_api_numbers(tmp_path: Path) -> None:
    csv_path = tmp_path / "pairs.csv"
    csv_path.write_text(CSV_TEXT, encoding="utf-8")
    response = _run(
        variable_1="before",
        variable_2="after",
        options=PairedTTestOptions(boxplot=True),
    )
    compile(response.python_syntax, "<generated_paired>", "exec")
    out = _run_syntax(response.python_syntax, csv_path)

    row = response.ttest_rows[0]
    assert (
        f"Student's t: t={row.statistic:.3f}, df={row.df:.0f}, p={row.p_value:.5f}" in out
    )
    assert f"Cohen's d_z: {row.cohens_d:.3f}" in out
    assert "Paired Descriptives:" in out
    assert "before: n=6, mean=" in out
    assert "Difference: mean=" in out
    shapiro = response.assumptions.shapiro_wilk
    assert shapiro is not None
    assert f"Shapiro-Wilk difference: W={shapiro.residuals_statistic:.3f}" in out
    assert "Boxplot Difference:" in out


def test_paired_explain_fallback_depth_limits_and_eli5_jargon() -> None:
    response = _run(variable_1="before", variable_2="after")
    base = {
        "request_id": "req_paired",
        "mode": "spoken_concise",
        "user_level": "beginner",
        "audio_enabled": False,
        "dataset_loaded": True,
        "analysis": {
            "test_id": "paired_ttest",
            "dependent_var": "before",
            "grouping_var": "after",
            "group_order": [],
            "n_used": response.analysis.n_used,
            "n_missing": 0,
            "groups": [
                {"name": desc.name, "n": desc.n, "mean": desc.mean, "sd": desc.sd}
                for desc in response.descriptives
            ],
            "options_enabled": ["student_t", "cohens_d", "shapiro_wilk"],
        },
        "diagnostics": {
            "shapiro_p_min": response.diagnostics.shapiro_p,
            "normality_violated": response.diagnostics.normality_violated,
        },
        "results_summary": {
            "paired_t": response.ttest_rows[0].statistic,
            "paired_df": response.ttest_rows[0].df,
            "paired_p": response.ttest_rows[0].p_value,
            "paired_mean_diff": response.ttest_rows[0].mean_diff,
            "paired_sd_diff": response.ttest_rows[0].sd_diff,
            "paired_ci_low": response.ttest_rows[0].ci_low,
            "paired_ci_high": response.ttest_rows[0].ci_high,
            "cohens_d": response.ttest_rows[0].cohens_d,
        },
    }
    seen: set[str] = set()
    for target_id, kind, label, value in PAIRED_TARGET_IDS:
        for step in (0, 1):
            payload = ExplainContextPayload.model_validate(
                {
                    **base,
                    "comprehension_tier": "confused",
                    "refinement_direction": "simpler",
                    "revision_step": step,
                    "target": {
                        "id": target_id,
                        "kind": kind,
                        "label": label,
                        "value": value,
                        "parent_component": "Paired Samples T-Test",
                    },
                }
            )
            text = build_context_aware_fallback(payload)
            assert text
            assert len(text.split()) <= 45, (target_id, text)
            for pattern in FORBIDDEN_ELI5:
                assert not pattern.search(text), (target_id, pattern.pattern, text)
            seen.add(text)
    assert len(seen) >= 8

    prompt, user_prompt = build_explain_prompts(payload)
    assert "PAIRED SAMPLES T-TEST CONTEXT" in prompt
    assert "paired_t" in prompt
    assert "structured analysis context" in user_prompt.lower()


def test_paired_ci_explanation_grounds_both_bounds() -> None:
    response = _run(variable_1="before", variable_2="after")
    row = response.ttest_rows[0]
    payload = ExplainContextPayload.model_validate(
        {
            "request_id": "req_paired_ci",
            "mode": "spoken_concise",
            "user_level": "intermediate",
            "comprehension_tier": "understand",
            "refinement_direction": "none",
            "revision_step": 0,
            "audio_enabled": False,
            "dataset_loaded": True,
            "analysis": {
                "test_id": "paired_ttest",
                "dependent_var": "before",
                "grouping_var": "after",
                "group_order": [],
                "n_used": response.analysis.n_used,
                "n_missing": 0,
                "groups": [
                    {"name": desc.name, "n": desc.n, "mean": desc.mean, "sd": desc.sd}
                    for desc in response.descriptives
                ],
                "options_enabled": ["student_t", "cohens_d", "shapiro_wilk"],
            },
            "diagnostics": {
                "shapiro_p_min": response.diagnostics.shapiro_p,
                "normality_violated": response.diagnostics.normality_violated,
            },
            "results_summary": {
                "paired_t": row.statistic,
                "paired_df": row.df,
                "paired_p": row.p_value,
                "paired_mean_diff": row.mean_diff,
                "paired_sd_diff": row.sd_diff,
                "paired_ci_low": row.ci_low,
                "paired_ci_high": row.ci_high,
                "cohens_d": row.cohens_d,
            },
            "target": {
                "id": "paired.results.ci",
                "kind": "table_cell",
                "label": "95% confidence interval",
                "value": row.ci_low,
                "parent_component": "Paired Samples T-Test",
            },
        }
    )
    expected_interval = f"[{row.ci_low:.2f}, {row.ci_high:.2f}]"
    for depth in (ExplanationDepth.STANDARD, ExplanationDepth.TECHNICAL):
        text = build_paired_fallback(payload, depth)
        assert expected_interval in text
        assert f"{row.ci_low:.2f}" in text
        assert f"{row.ci_high:.2f}" in text

    system_prompt, user_prompt = build_explain_prompts(payload)
    assert "paired_ci_low" in system_prompt
    assert "paired_ci_high" in system_prompt
    context = json.loads(user_prompt.split("\n", 1)[1])
    summary = context["results_summary"]
    assert summary["paired_ci_low"] == pytest.approx(row.ci_low)
    assert summary["paired_ci_high"] == pytest.approx(row.ci_high)
