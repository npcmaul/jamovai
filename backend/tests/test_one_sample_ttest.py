from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError
from scipy import stats as scipy_stats

from app.config import SettingsStore
from app.explain.cache import StaticConceptCache
from app.explain.fallback import build_context_aware_fallback
from app.explain.one_sample_fallback import _CONCEPTS, _resolve_key, build_one_sample_fallback
from app.explain.prompts import build_explain_prompts
from app.main import create_app
from app.schemas.explain import ExplainContextPayload, ExplanationDepth
from app.schemas.one_sample_ttest import OneSampleTTestOptions, OneSampleTTestRequest
from app.stats.datasets import parse_csv_bytes
from app.stats.engine import SciPyStatsEngine

CSV_TEXT = "score,note\n10,a\n14,b\n20,c\n22,d\n28,e\n31,f\n"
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
        r"cohen",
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

ONE_SAMPLE_TARGETS = [
    ("one_sample.results.t", "table_cell", "One-sample t statistic", 2.4),
    ("one_sample.results.p", "table_cell", "One-sample t p", 0.061),
    ("one_sample.results.df", "table_cell", "One-sample degrees of freedom", 5.0),
    ("one_sample.results.mean", "table_cell", "One-sample mean", 20.83),
    ("one_sample.results.sd", "table_cell", "One-sample standard deviation", 7.91),
    ("one_sample.results.se", "table_cell", "One-sample standard error", 3.23),
    ("one_sample.results.ci", "table_cell", "One-sample confidence interval", "[12.53, 29.13]"),
    ("one_sample.results.cohens_d", "table_cell", "One-sample Cohen's d", 0.36),
    ("one_sample.assumptions.shapiro", "table_cell", "One-sample Shapiro-Wilk normality", 0.96),
    ("one_sample.descriptives.n", "table_cell", "N of score", 6),
    ("one_sample.descriptives.mean", "table_cell", "Mean of score", 20.83),
    ("one_sample.descriptives.sd", "table_cell", "SD of score", 7.91),
    ("one_sample.descriptives.se", "table_cell", "SE of score", 3.23),
    ("one_sample.descriptives.median", "table_cell", "Median of score", 21.0),
    ("one_sample.plot.boxplot", "plot_region", "Boxplot Spread (score, SD 7.91)", 7.91),
    ("one_sample.plot.boxplot.median", "plot_region", "Boxplot Median (score)", 21.0),
    ("one_sample.control.variable", "option_control", "One-sample variable", "score"),
    ("one_sample.control.test_value", "option_control", "One-sample test value", 18.0),
    ("one_sample.option.student_t", "option_control", "Student's t", True),
    ("one_sample.option.cohens_d", "option_control", "Effect size (Cohen's d)", True),
    ("one_sample.option.shapiro_wilk", "option_control", "Normality (Shapiro-Wilk)", True),
    ("one_sample.option.descriptives", "option_control", "Descriptives", True),
    ("one_sample.option.boxplot", "option_control", "Boxplot", True),
]


def _record(csv_text: str = CSV_TEXT):
    return parse_csv_bytes(csv_text.encode(), dataset_id="synthetic", name="synthetic.csv")


def _run(csv_text: str = CSV_TEXT, **kwargs: object):
    return SciPyStatsEngine().run_one_sample_ttest(
        _record(csv_text), OneSampleTTestRequest(dataset_id="synthetic", **kwargs)
    )


def test_one_sample_matches_scipy_and_keeps_plot_independent() -> None:
    response = _run(
        variable="score",
        test_value=18.0,
        options=OneSampleTTestOptions(descriptives=False, boxplot=True),
    )
    values = [10.0, 14.0, 20.0, 22.0, 28.0, 31.0]
    expected = scipy_stats.ttest_1samp(values, popmean=18.0)
    row = response.ttest_rows[0]

    assert response.analysis.test_id == "one_sample_ttest"
    assert response.analysis.n_used == 6
    assert row.statistic == pytest.approx(float(expected.statistic))
    assert row.p_value == pytest.approx(float(expected.pvalue))
    assert row.df == 5.0
    assert row.mean == pytest.approx(sum(values) / len(values))
    assert row.cohens_d == pytest.approx((row.mean - 18.0) / row.sd)
    assert response.descriptives == []
    assert response.boxplot_groups is not None
    assert response.boxplot_groups[0].name == "score"


def test_one_sample_effect_size_is_independent_of_student_t(tmp_path: Path) -> None:
    response = _run(
        variable="score",
        test_value=18.0,
        options=OneSampleTTestOptions(
            student_t=False,
            cohens_d=True,
            shapiro_wilk=False,
            descriptives=False,
            boxplot=False,
        ),
    )
    values = [10.0, 14.0, 20.0, 22.0, 28.0, 31.0]
    mean = sum(values) / len(values)
    sd = response.variable_sd
    assert response.ttest_rows == []
    assert response.cohens_d == pytest.approx((mean - 18.0) / sd)
    assert response.descriptives == []
    assert response.assumptions.shapiro_wilk is None
    assert response.boxplot_groups is None

    csv_path = tmp_path / "scores.csv"
    csv_path.write_text(CSV_TEXT, encoding="utf-8")
    compile(response.python_syntax, "<one-sample-effect-only>", "exec")
    result = subprocess.run(
        [sys.executable, "-c", response.python_syntax, str(csv_path)],
        capture_output=True,
        text=True,
        check=True,
        timeout=20,
    )
    assert "Cohen's d:" in result.stdout
    assert "Student's t:" not in result.stdout


def test_one_sample_validates_shape_and_missing_values() -> None:
    response = _run("score,note\n1,a\n,b\n4,c\n", variable="score")
    assert response.analysis.n_total == 3
    assert response.analysis.n_used == 2
    assert response.analysis.n_missing == 1
    assert response.ttest_rows[0].df == 1.0
    assert response.assumptions.shapiro_wilk is None
    assert any("Shapiro-Wilk needs between 3 and 5000" in note for note in response.notes)

    constant_match = _run("score\n5\n5\n5\n", variable="score", test_value=5.0)
    assert constant_match.ttest_rows[0].statistic == 0.0
    assert constant_match.ttest_rows[0].p_value == 1.0
    assert constant_match.ttest_rows[0].ci_low == 5.0
    assert constant_match.ttest_rows[0].ci_high == 5.0
    assert constant_match.cohens_d is None
    assert constant_match.ttest_rows[0].cohens_d is None
    assert constant_match.assumptions.shapiro_wilk is not None
    assert constant_match.assumptions.shapiro_wilk.residuals_p_value == 1.0
    assert any("standard deviation is zero" in note for note in constant_match.notes)

    nominal_record = _record()
    nominal_record.summary.columns[0].measure_type = "nominal"
    with pytest.raises(ValueError, match="Nominal variable"):
        SciPyStatsEngine().run_one_sample_ttest(
            nominal_record, OneSampleTTestRequest(dataset_id="synthetic", variable="score")
        )

    with pytest.raises(ValueError, match="not numeric"):
        _run(variable="note")
    with pytest.raises(ValueError, match="at least 2"):
        _run("score\n4\n", variable="score")
    with pytest.raises(ValueError, match="undefined"):
        _run("score\n4\n4\n", variable="score", test_value=0.0)


def test_one_sample_constant_decimal_column_and_syntax_parity(tmp_path: Path) -> None:
    decimal_csv = "x\n0.1\n0.1\n0.1\n"
    response = _run(decimal_csv, variable="x", test_value=0.1)
    row = response.ttest_rows[0]
    assert row.statistic == 0.0
    assert row.p_value == 1.0
    assert row.mean == 0.1
    assert row.sd == 0.0
    assert row.se == 0.0
    assert row.ci_low == 0.1
    assert row.ci_high == 0.1
    assert row.cohens_d is None
    assert response.cohens_d is None
    assert response.variable_sd == 0.0
    assert response.descriptives[0].mean == 0.1
    assert response.descriptives[0].sd == 0.0
    assert response.descriptives[0].se == 0.0
    assert response.assumptions.shapiro_wilk is not None
    assert response.assumptions.shapiro_wilk.residuals_p_value == 1.0
    assert any("standard deviation is zero" in note for note in response.notes)

    csv_path = tmp_path / "const_decimal.csv"
    csv_path.write_text(decimal_csv, encoding="utf-8")
    compile(response.python_syntax, "<one-sample-const-decimal>", "exec")
    result = subprocess.run(
        [sys.executable, "-c", response.python_syntax, str(csv_path)],
        capture_output=True,
        text=True,
        check=True,
        timeout=20,
    )
    assert "mean=0.100, sd=0.000, se=0.000, test value=0.100" in result.stdout
    assert "Student's t: t=0.000, df=2, p=1.00000, 95% CI=[0.10, 0.10]" in result.stdout
    assert "Cohen's d: nan" in result.stdout
    assert "Shapiro-Wilk: W=1.000, p=1.00000" in result.stdout

    with pytest.raises(ValueError, match="undefined"):
        _run(decimal_csv, variable="x", test_value=0.2)

    app = create_app(
        settings_store=SettingsStore(path=tmp_path / "settings.json"),
        concept_cache=StaticConceptCache(path=tmp_path / "cache.db"),
    )
    client = TestClient(app)
    uploaded = client.post(
        "/api/datasets/upload",
        files={"file": ("const_decimal.csv", decimal_csv.encode(), "text/csv")},
    )
    dataset_id = uploaded.json()["dataset"]["id"]

    ok = client.post(
        "/api/analyze/one-sample-ttest",
        json={"dataset_id": dataset_id, "variable": "x", "test_value": 0.1},
    )
    assert ok.status_code == 200
    body = ok.json()
    assert body["ttest_rows"][0]["statistic"] == 0.0
    assert body["ttest_rows"][0]["p_value"] == 1.0
    assert body["ttest_rows"][0]["ci_low"] == 0.1
    assert body["ttest_rows"][0]["ci_high"] == 0.1
    assert body["cohens_d"] is None
    assert body["variable_sd"] == 0.0
    assert any("standard deviation is zero" in note for note in body["notes"])

    unequal = client.post(
        "/api/analyze/one-sample-ttest",
        json={"dataset_id": dataset_id, "variable": "x", "test_value": 0.2},
    )
    assert unequal.status_code == 422


def test_one_sample_schema_endpoint_and_generated_syntax(tmp_path: Path) -> None:
    with pytest.raises(ValidationError):
        OneSampleTTestRequest.model_validate({"dataset_id": "x", "variable": "score", "x": 1})
    with pytest.raises(ValidationError):
        OneSampleTTestRequest.model_validate(
            {"dataset_id": "x", "variable": "score", "test_value": True}
        )
    with pytest.raises(ValidationError):
        OneSampleTTestRequest.model_validate(
            {"dataset_id": "x", "variable": "score", "test_value": float("nan")}
        )
    with pytest.raises(ValidationError):
        OneSampleTTestRequest.model_validate(
            {"dataset_id": "x", "variable": "score", "test_value": float("inf")}
        )
    app = create_app(
        settings_store=SettingsStore(path=tmp_path / "settings.json"),
        concept_cache=StaticConceptCache(path=tmp_path / "cache.db"),
    )
    client = TestClient(app)
    uploaded = client.post(
        "/api/datasets/upload", files={"file": ("scores.csv", CSV_TEXT.encode(), "text/csv")}
    )
    dataset_id = uploaded.json()["dataset"]["id"]
    ok = client.post(
        "/api/analyze/one-sample-ttest",
        json={"dataset_id": dataset_id, "variable": "score", "test_value": 18},
    )
    assert ok.status_code == 200
    body = ok.json()
    assert body["analysis"]["test_id"] == "one_sample_ttest"
    assert body["compute_ms"] < 150.0
    assert (
        client.post(
            "/api/analyze/one-sample-ttest", json={"dataset_id": dataset_id, "variable": "note"}
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/analyze/one-sample-ttest", json={"dataset_id": "missing", "variable": "score"}
        ).status_code
        == 404
    )
    response = _run(variable="score", test_value=18.0)
    compile(response.python_syntax, "<one-sample>", "exec")
    csv_path = tmp_path / "scores.csv"
    csv_path.write_text(CSV_TEXT)
    result = subprocess.run(
        [sys.executable, "-c", response.python_syntax, str(csv_path)],
        capture_output=True,
        text=True,
        check=True,
        timeout=20,
    )
    assert "Student's t:" in result.stdout
    assert "Cohen's d:" in result.stdout


def test_one_sample_explain_is_private_grounded_and_eli5_safe() -> None:
    response = _run(variable="score", test_value=18.0)
    row = response.ttest_rows[0]
    base_payload = {
        "request_id": "one",
        "mode": "spoken_concise",
        "user_level": "beginner",
        "dataset_loaded": True,
        "analysis": {
            "test_id": "one_sample_ttest",
            "dependent_var": "score",
            "grouping_var": "",
            "group_order": [],
            "n_used": 6,
            "n_missing": 0,
            "groups": [{"name": "score", "n": 6, "mean": row.mean, "sd": row.sd}],
            "options_enabled": ["student_t", "cohens_d", "shapiro_wilk"],
        },
        "results_summary": {
            "one_sample_t": row.statistic,
            "one_sample_df": row.df,
            "one_sample_p": row.p_value,
            "one_sample_mean": row.mean,
            "one_sample_sd": row.sd,
            "one_sample_se": row.se,
            "one_sample_ci_low": row.ci_low,
            "one_sample_ci_high": row.ci_high,
            "one_sample_d": row.cohens_d,
            "one_sample_test_value": 18.0,
        },
    }

    seen_eli5: set[str] = set()
    for target_id, kind, label, value in ONE_SAMPLE_TARGETS:
        resolved_key = _resolve_key(target_id)
        assert resolved_key is not None and resolved_key in _CONCEPTS, target_id
        for normality_violated in (False, True):
            for step in (0, 1):
                eli5_payload = ExplainContextPayload.model_validate(
                    {
                        **base_payload,
                        "comprehension_tier": "confused",
                        "refinement_direction": "simpler",
                        "revision_step": step,
                        "diagnostics": {
                            "shapiro_p_min": 0.021 if normality_violated else 0.74,
                            "normality_violated": normality_violated,
                        },
                        "target": {
                            "id": target_id,
                            "kind": kind,
                            "label": label,
                            "value": value,
                            "parent_component": "One-Sample T-Test Table",
                        },
                    }
                )
                eli5 = build_context_aware_fallback(eli5_payload)
                assert eli5
                assert len(eli5.split()) <= 45, (target_id, step, normality_violated, eli5)
                assert not any(pattern.search(eli5) for pattern in FORBIDDEN_ELI5), (
                    target_id,
                    eli5,
                )
                seen_eli5.add(eli5)
    assert len(seen_eli5) >= 16

    ci_payload = ExplainContextPayload.model_validate(
        {
            **base_payload,
            "diagnostics": {
                "shapiro_p_min": response.diagnostics.shapiro_p,
                "normality_violated": response.diagnostics.normality_violated,
            },
            "target": {
                "id": "one_sample.results.ci",
                "kind": "table_cell",
                "label": "One-sample confidence interval",
                "value": f"[{row.ci_low:.2f}, {row.ci_high:.2f}]",
                "parent_component": "One-Sample T-Test Table",
            },
        }
    )
    for depth in (ExplanationDepth.STANDARD, ExplanationDepth.TECHNICAL):
        ci_text = build_one_sample_fallback(ci_payload, depth)
        assert f"{row.ci_low:.2f}" in ci_text and f"{row.ci_high:.2f}" in ci_text

    missing_test_val_payload = ExplainContextPayload.model_validate(
        {
            **base_payload,
            "results_summary": {
                "one_sample_t": row.statistic,
                "one_sample_test_value": None,
            },
            "target": {
                "id": "one_sample.option.student_t",
                "kind": "option_control",
                "label": "Student's t",
                "value": True,
                "parent_component": "One-Sample T-Test Options",
            },
        }
    )
    option_text = build_one_sample_fallback(missing_test_val_payload, ExplanationDepth.STANDARD)
    assert "not available" in option_text
    assert f"{row.mean:.2f}" not in option_text

    assert missing_test_val_payload.results_summary is not None
    zero_test_val_payload = missing_test_val_payload.model_copy(
        update={
            "results_summary": missing_test_val_payload.results_summary.model_copy(
                update={"one_sample_test_value": 0.0}
            )
        }
    )
    zero_option_text = build_one_sample_fallback(zero_test_val_payload, ExplanationDepth.STANDARD)
    assert "against 0" in zero_option_text
    assert "0.0000" not in zero_option_text

    tech_prompt, user_prompt = build_explain_prompts(
        ci_payload.model_copy(
            update={
                "comprehension_tier": "understand",
                "refinement_direction": "technical",
                "revision_step": 1,
                "diagnostics": ci_payload.diagnostics.model_copy(
                    update={"shapiro_p_min": 0.02, "normality_violated": True}
                ),
            }
        )
    )
    assert "one_sample_ci_high" in tech_prompt
    assert "one-sample degrees of freedom" in tech_prompt
    assert "Welch-Satterthwaite" not in tech_prompt
    assert "Wilcoxon signed-rank" in tech_prompt
    assert "Mann-Whitney" not in tech_prompt
    assert "raw rows" not in json.dumps(ci_payload.model_dump())
    assert "one_sample_ci_high" in user_prompt

    eli5_normality_prompt, _ = build_explain_prompts(
        ci_payload.model_copy(
            update={
                "comprehension_tier": "confused",
                "refinement_direction": "simpler",
                "revision_step": 2,
                "diagnostics": ci_payload.diagnostics.model_copy(
                    update={"shapiro_p_min": 0.02, "normality_violated": True}
                ),
            }
        )
    )
    assert "smooth hill" in eli5_normality_prompt
    assert "Mann-Whitney" not in eli5_normality_prompt
