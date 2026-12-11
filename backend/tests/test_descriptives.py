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

from app.config import DATA_DIR, SettingsStore
from app.explain.cache import StaticConceptCache
from app.explain.fallback import build_context_aware_fallback
from app.explain.prompts import build_explain_prompts
from app.main import create_app
from app.schemas.descriptives import DescriptivesOptions, DescriptivesRequest
from app.schemas.explain import ExplainContextPayload, ExplainGroupSummary
from app.schemas.stats import IndependentTTestRequest
from app.stats.datasets import DatasetRegistry, parse_csv_bytes
from app.stats.engine import SciPyStatsEngine

FORBIDDEN_ELI5 = [
    re.compile(pattern, re.IGNORECASE)
    for pattern in (
        r"\bsd\b",
        r"\bdf\b",
        r"n equals",
        r"p equals",
        r"p-value",
        r"t-test",
        r"student's",
        r"welch's",
        r"levene",
        r"shapiro",
        r"cohen's d",
        r"variance",
        r"standard deviation",
        r"degrees of freedom",
        r"pooled",
        r"residuals?",
        r"standardized",
        r"distribution",
        r"statistically significant",
        r"\bmedian\b",
        r"\bwhisker",
        r"\bquartile",
        r"\bboxplot\b",
        r"\boutliers?\b",
    )
]

DESCRIPTIVES_TARGET_IDS = [
    ("descriptives.stat.n", "table_cell", "N of exam_score (Spaced)", 24),
    ("descriptives.stat.missing", "table_cell", "Missing of exam_score (Spaced)", 0),
    ("descriptives.stat.mean", "table_cell", "Mean of exam_score (Spaced)", 83.008),
    ("descriptives.stat.median", "table_cell", "Median of exam_score (Spaced)", 81.7),
    ("descriptives.stat.sd", "table_cell", "SD of exam_score (Spaced)", 7.005),
    ("descriptives.stat.se", "table_cell", "SE of exam_score (Spaced)", 1.43),
    ("descriptives.stat.min", "table_cell", "Minimum of exam_score (Spaced)", 68.9),
    ("descriptives.stat.max", "table_cell", "Maximum of exam_score (Spaced)", 96.4),
    ("descriptives.stat.q1", "table_cell", "First quartile of exam_score (Spaced)", 78.25),
    ("descriptives.stat.q3", "table_cell", "Third quartile of exam_score (Spaced)", 86.85),
    ("descriptives.stat.iqr", "table_cell", "IQR of exam_score (Spaced)", 8.6),
    ("descriptives.shapiro.w", "table_cell", "Shapiro-Wilk W of exam_score (Spaced)", 0.966),
    ("descriptives.shapiro.p", "table_cell", "Shapiro-Wilk p of exam_score (Spaced)", 0.564),
    ("descriptives.option.mean", "option_control", "Mean option", True),
    ("descriptives.option.quartiles", "option_control", "Quartiles option", False),
    ("descriptives.option.shapiro_wilk", "option_control", "Normality option", True),
    ("descriptives.option.boxplot", "option_control", "Boxplot option", True),
    ("descriptives.control.variables", "option_control", "Variables", None),
    ("descriptives.control.split_by", "option_control", "Split by", None),
    ("descriptives.plot.boxplot", "plot_region", "Boxplot Spread (Spaced)", 7.005),
    ("descriptives.plot.boxplot.median", "plot_region", "Boxplot Median (Spaced)", 81.7),
]


def _study() -> Any:
    record = DatasetRegistry().get("study_scores")
    assert record is not None
    return record


def _run(csv_text: str, **request_kwargs: Any) -> Any:
    record = parse_csv_bytes(csv_text.encode("utf-8"), dataset_id="synthetic", name="synthetic.csv")
    request = DescriptivesRequest(dataset_id="synthetic", **request_kwargs)
    return SciPyStatsEngine().run_descriptives(record, request)


def _values_by_group(column: str) -> dict[str, np.ndarray]:
    record = _study()
    grouped: dict[str, list[float]] = {}
    for row in record.rows:
        grouped.setdefault(str(row["study_method"]), []).append(float(row[column]))
    return {name: np.asarray(vals) for name, vals in grouped.items()}


def test_descriptives_matches_scipy_reference_with_split_by() -> None:
    response = SciPyStatsEngine().run_descriptives(
        _study(),
        DescriptivesRequest(
            dataset_id="study_scores",
            variables=["exam_score"],
            split_by="study_method",
            options=DescriptivesOptions(quartiles=True, iqr=True),
        ),
    )

    assert response.analysis.group_order == ["Crammed", "Spaced"]
    assert response.analysis.n_total == 48
    assert response.analysis.n_ungrouped == 0
    assert [row.group for row in response.rows] == ["Crammed", "Spaced"]

    for row in response.rows:
        values = _values_by_group("exam_score")[row.group or ""]
        q1, q3 = np.percentile(values, [25.0, 75.0])
        assert row.n == values.size == 24
        assert row.missing == 0
        assert row.mean == pytest.approx(float(np.mean(values)))
        assert row.sd == pytest.approx(float(np.std(values, ddof=1)))
        assert row.se == pytest.approx(float(scipy_stats.sem(values)))
        assert row.median == pytest.approx(float(np.median(values)))
        assert row.minimum == pytest.approx(float(values.min()))
        assert row.maximum == pytest.approx(float(values.max()))
        assert row.q1 == pytest.approx(float(q1))
        assert row.q3 == pytest.approx(float(q3))
        assert row.iqr == pytest.approx(float(q3 - q1))
        shapiro = scipy_stats.shapiro(values)
        assert row.shapiro_w == pytest.approx(float(shapiro.statistic))
        assert row.shapiro_p == pytest.approx(float(shapiro.pvalue))
        assert row.shapiro_violated is bool(shapiro.pvalue < 0.05)

    assert response.compute_ms < 150.0


def test_descriptives_without_split_aggregates_all_rows_and_toggles_plot_and_shapiro() -> None:
    response = SciPyStatsEngine().run_descriptives(
        _study(),
        DescriptivesRequest(
            dataset_id="study_scores",
            variables=["exam_score"],
            options=DescriptivesOptions(shapiro_wilk=False, boxplot=False),
        ),
    )
    assert len(response.rows) == 1
    row = response.rows[0]
    assert row.group is None
    assert row.n == 48
    assert row.shapiro_w is None
    assert row.shapiro_p is None
    assert row.shapiro_violated is None
    assert response.boxplots is None
    assert "stats.shapiro" not in response.python_syntax
    assert "Boxplot" not in response.python_syntax

    with_plot = SciPyStatsEngine().run_descriptives(
        _study(),
        DescriptivesRequest(dataset_id="study_scores", variables=["exam_score"]),
    )
    assert with_plot.boxplots is not None
    assert with_plot.boxplots[0].variable == "exam_score"
    assert with_plot.boxplots[0].groups[0].name == "All"
    assert with_plot.boxplots[0].groups[0].n == 48


def test_descriptives_missing_values_multiple_variables_and_small_groups() -> None:
    csv_text = (
        "grp,a,b\n"
        "x,1,10\n"
        "x,2,\n"
        "x,NA,30\n"
        "y,5,40\n"
        "y,,\n"
        "z,7,50\n"
        "z,7,50\n"
        "z,7,50\n"
        ",9,60\n"
    )
    response = _run(csv_text, variables=["a", "b"], split_by="grp")

    assert response.analysis.group_order == ["x", "y", "z"]
    assert response.analysis.n_ungrouped == 1
    by_key = {(row.variable, row.group): row for row in response.rows}
    assert len(by_key) == 6

    ax = by_key[("a", "x")]
    assert (ax.n, ax.missing) == (2, 1)
    assert ax.mean == pytest.approx(1.5)
    assert ax.shapiro_w is None

    ay = by_key[("a", "y")]
    assert (ay.n, ay.missing) == (1, 1)
    assert ay.mean == ay.median == ay.minimum == ay.maximum == 5.0
    assert ay.sd is None and ay.se is None
    assert ay.iqr == 0.0

    by = by_key[("b", "y")]
    assert (by.n, by.missing) == (1, 1)

    az = by_key[("a", "z")]
    assert az.sd == 0.0
    assert (az.shapiro_w, az.shapiro_p, az.shapiro_violated) == (1.0, 1.0, False)

    empty = _run("g,v\nx,1\nx,2\nx,3\ny,\ny,\n", variables=["v"], split_by="g")
    y_row = next(row for row in empty.rows if row.group == "y")
    assert y_row.n == 0 and y_row.missing == 2
    assert y_row.mean is None and y_row.median is None
    assert empty.boxplots is not None
    assert [g.name for g in empty.boxplots[0].groups] == ["x"]


def test_descriptives_boxplot_reports_tukey_outliers() -> None:
    response = _run(
        "v\n10\n11\n12\n12\n13\n14\n40\n",
        variables=["v"],
    )
    assert response.boxplots is not None
    group = response.boxplots[0].groups[0]
    assert group.outliers == [pytest.approx(40.0)]
    assert group.whisker_high == pytest.approx(14.0)


@pytest.mark.parametrize(
    ("kwargs", "message"),
    [
        ({"variables": ["nope"]}, "not found"),
        ({"variables": ["student_id"]}, "not numeric"),
        ({"variables": ["exam_score", "exam_score"]}, "only once"),
        ({"variables": ["exam_score"], "split_by": "nope"}, "not found"),
        ({"variables": ["exam_score"], "split_by": "exam_score"}, "must differ"),
    ],
)
def test_descriptives_validation_errors(kwargs: dict[str, Any], message: str) -> None:
    with pytest.raises(ValueError, match=message):
        SciPyStatsEngine().run_descriptives(
            _study(), DescriptivesRequest(dataset_id="study_scores", **kwargs)
        )


def test_descriptives_rejects_too_many_split_levels() -> None:
    rows = "\n".join(f"g{i},{i}" for i in range(25))
    with pytest.raises(ValueError, match="at most 20"):
        _run(f"g,v\n{rows}\n", variables=["v"], split_by="g")


def test_descriptives_request_schema_is_strict() -> None:
    with pytest.raises(ValidationError):
        DescriptivesRequest(dataset_id="x", variables=[])
    with pytest.raises(ValidationError):
        DescriptivesRequest.model_validate(
            {"dataset_id": "x", "variables": ["a"], "rows": [{"a": 1}]}
        )


def test_descriptives_rest_endpoint_builtin_and_upload(tmp_path: Path) -> None:
    app = create_app(
        settings_store=SettingsStore(path=tmp_path / "settings.json"),
        concept_cache=StaticConceptCache(path=tmp_path / "cache.db"),
    )
    client = TestClient(app)

    ok = client.post(
        "/api/analyze/descriptives",
        json={
            "dataset_id": "study_scores",
            "variables": ["exam_score"],
            "split_by": "study_method",
            "options": {"boxplot": True, "shapiro_wilk": True},
        },
    )
    assert ok.status_code == 200
    body = ok.json()
    assert [row["group"] for row in body["rows"]] == ["Crammed", "Spaced"]
    assert body["rows"][0]["mean"] == pytest.approx(75.79583333333333)
    assert body["boxplots"][0]["variable"] == "exam_score"
    assert "scipy" in body["python_syntax"]

    upload = client.post(
        "/api/datasets/upload",
        files={"file": ("my data.csv", b"team,score\nA,1\nA,2\nA,4\nB,3\nB,9\nB,12\n", "text/csv")},
    )
    assert upload.status_code == 201
    uploaded_id = upload.json()["dataset"]["id"]
    uploaded = client.post(
        "/api/analyze/descriptives",
        json={"dataset_id": uploaded_id, "variables": ["score"], "split_by": "team"},
    )
    assert uploaded.status_code == 200
    rows = uploaded.json()["rows"]
    assert [row["n"] for row in rows] == [3, 3]
    assert rows[1]["mean"] == pytest.approx(8.0)

    assert (
        client.post(
            "/api/analyze/descriptives", json={"dataset_id": "ghost", "variables": ["a"]}
        ).status_code
        == 404
    )
    assert (
        client.post(
            "/api/analyze/descriptives",
            json={"dataset_id": "study_scores", "variables": ["study_method"]},
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/analyze/descriptives",
            json={"dataset_id": "study_scores", "variables": ["exam_score"], "extra": 1},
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


def test_generated_descriptives_syntax_executes_and_matches_api_numbers() -> None:
    response = SciPyStatsEngine().run_descriptives(
        _study(),
        DescriptivesRequest(
            dataset_id="study_scores",
            variables=["exam_score"],
            split_by="study_method",
            options=DescriptivesOptions(quartiles=True, iqr=True),
        ),
    )
    compile(response.python_syntax, "<generated_descriptives>", "exec")
    out = _run_syntax(response.python_syntax, DATA_DIR / "study_scores.csv")

    for row in response.rows:
        assert row.mean is not None and row.sd is not None and row.se is not None
        assert row.q1 is not None and row.iqr is not None and row.shapiro_w is not None
        line = next(
            ln for ln in out.splitlines() if ln.startswith(f"exam_score [study_method={row.group}]")
        )
        assert f"n={row.n}," in line
        assert f"missing={row.missing}," in line
        assert f"mean={row.mean:.3f}" in line
        assert f"sd={row.sd:.3f}" in line
        assert f"se={row.se:.3f}" in line
        assert f"q1={row.q1:.3f}" in line
        assert f"iqr={row.iqr:.3f}" in line
    assert "Shapiro-Wilk: W=0.956, p=0.36723" in out
    assert out.count("Boxplot:") == 2


def test_generated_descriptives_syntax_executes_on_uploaded_csv_with_hostile_names(
    tmp_path: Path,
) -> None:
    header = "grp 'A' \"q\",score (mg/dL)\n"
    body = "g1,1\ng1,2\ng1,\ng1,5\ng2,10\ng2,NA\ng2,\n,99\n"
    csv_text = header + body
    csv_path = tmp_path / "hostile.csv"
    csv_path.write_text(csv_text, encoding="utf-8")

    response = _run(
        csv_text,
        variables=["score (mg/dL)"],
        split_by="grp 'A' \"q\"",
        options=DescriptivesOptions(boxplot=False),
    )
    compile(response.python_syntax, "<hostile>", "exec")
    out = _run_syntax(response.python_syntax, csv_path)

    by_group = {row.group: row for row in response.rows}
    assert by_group["g1"].n == 3 and by_group["g1"].missing == 1
    assert by_group["g2"].n == 1 and by_group["g2"].missing == 2
    assert "n=3, missing=1, mean=2.667" in out
    assert "n=1, missing=2, mean=10.000" in out
    assert "sd=NA" in out
    assert "Boxplot" not in out


@pytest.mark.parametrize(
    ("csv_text", "expected_groups"),
    [
        ("grp, score\nA, 10\nA, 20\nB, 30\n", ["A", "B"]),
        ("cohort,score\n1.00,10\n1.00,20\n2.00,30\n", ["1", "2"]),
        ("cohort,score\n01,10\n01,20\n02,30\n", ["1", "2"]),
        ("cohort,score\n1,10\n1.0,20\n2,30\n", ["1", "2"]),
    ],
)
def test_generated_descriptives_syntax_handles_padded_headers_and_numeric_split_formats(
    tmp_path: Path,
    csv_text: str,
    expected_groups: list[str],
) -> None:
    csv_path = tmp_path / "adversarial.csv"
    csv_path.write_text(csv_text, encoding="utf-8")
    record = parse_csv_bytes(csv_text.encode("utf-8"), dataset_id="adv", name="adv.csv")
    split_col = record.summary.columns[0].name
    score_col = record.summary.columns[1].name

    response = SciPyStatsEngine().run_descriptives(
        record,
        DescriptivesRequest(dataset_id="adv", variables=[score_col], split_by=split_col),
    )
    assert response.analysis.group_order == expected_groups
    assert [row.n for row in response.rows] == [2, 1]
    assert [row.mean for row in response.rows] == [pytest.approx(15.0), pytest.approx(30.0)]

    out = _run_syntax(response.python_syntax, csv_path)
    assert f"[{split_col}={expected_groups[0]}]: n=2, missing=0, mean=15.000" in out
    assert f"[{split_col}={expected_groups[1]}]: n=1, missing=0, mean=30.000" in out


def test_generated_ttest_syntax_handles_padded_headers_and_numeric_groups(tmp_path: Path) -> None:
    csv_text = "grp, val\n01, 10\n1.0, 12\n01, 14\n2.0, 20\n2, 22\n02, 24\n"
    csv_path = tmp_path / "ttest_adv.csv"
    csv_path.write_text(csv_text, encoding="utf-8")
    record = parse_csv_bytes(csv_text.encode("utf-8"), dataset_id="tt_adv", name="tt_adv.csv")
    res = SciPyStatsEngine().run_independent_ttest(
        record,
        IndependentTTestRequest(dataset_id="tt_adv", dependent_var="val", grouping_var="grp"),
    )
    assert res.analysis.group_order == ["1", "2"]
    out = _run_syntax(res.python_syntax, csv_path)
    assert "1: n=3, mean=12.000" in out
    assert "2: n=3, mean=22.000" in out


def test_generated_descriptives_syntax_respects_disabled_statistics() -> None:
    response = SciPyStatsEngine().run_descriptives(
        _study(),
        DescriptivesRequest(
            dataset_id="study_scores",
            variables=["exam_score"],
            options=DescriptivesOptions(
                mean=True,
                median=False,
                sd=False,
                se=False,
                minimum=False,
                maximum=False,
                shapiro_wilk=False,
                boxplot=False,
            ),
        ),
    )
    out = _run_syntax(response.python_syntax, DATA_DIR / "study_scores.csv")
    assert "mean=" in out
    for absent in ("median=", "sd=", "se=", "min=", "max=", "q1=", "iqr=", "Shapiro", "Boxplot"):
        assert absent not in out


def _descriptives_payload(
    target_id: str,
    kind: str,
    label: str,
    value: Any,
    *,
    tier: str = "confused",
    direction: str = "simpler",
    revision_step: int = 2,
) -> ExplainContextPayload:
    return ExplainContextPayload.model_validate(
        {
            "request_id": f"req_{target_id}_{revision_step}",
            "audio_enabled": False,
            "comprehension_tier": tier,
            "refinement_direction": direction,
            "revision_step": revision_step,
            "target": {
                "id": target_id,
                "kind": kind,
                "label": label,
                "value": value,
                "parent_component": "Descriptives Table",
            },
            "analysis": {
                "test_id": "descriptives",
                "dependent_var": "exam_score",
                "grouping_var": "study_method",
                "group_order": ["Crammed", "Spaced"],
                "n_used": 48,
                "groups": [
                    {"name": "Crammed", "n": 24, "mean": 75.8, "sd": 14.0, "median": 76.0},
                    {"name": "Spaced", "n": 24, "mean": 83.0, "sd": 7.0, "median": 81.7},
                ],
                "options_enabled": ["mean", "median", "sd", "shapiro_wilk", "boxplot"],
            },
            "diagnostics": {"shapiro_p_min": 0.367, "normality_violated": False},
        }
    )


@pytest.mark.parametrize(("target_id", "kind", "label", "value"), DESCRIPTIVES_TARGET_IDS)
def test_descriptives_eli5_depth_zero_is_short_and_jargon_free(
    target_id: str, kind: str, label: str, value: Any
) -> None:
    for step in (2, 3):
        payload = _descriptives_payload(target_id, kind, label, value, revision_step=step)
        text = build_context_aware_fallback(payload)
        assert 0 < len(text.split()) <= 45, text
        for pattern in FORBIDDEN_ELI5:
            assert pattern.search(text) is None, (pattern.pattern, text)


@pytest.mark.parametrize(("target_id", "kind", "label", "value"), DESCRIPTIVES_TARGET_IDS)
def test_descriptives_every_depth_is_distinct_and_never_mentions_ttest(
    target_id: str, kind: str, label: str, value: Any
) -> None:
    texts: dict[str, str] = {}
    shapes = {
        "eli5": ("confused", "simpler", 2),
        "plain": ("partial", "simpler", 1),
        "bridge": ("partial", "none", 0),
        "standard": ("initial", "none", 0),
        "technical": ("understand", "technical", 1),
    }
    for name, (tier, direction, step) in shapes.items():
        payload = _descriptives_payload(
            target_id, kind, label, value, tier=tier, direction=direction, revision_step=step
        )
        texts[name] = build_context_aware_fallback(payload)
        assert texts[name].strip()
        assert "{" not in texts[name]
        lowered = texts[name].lower()
        assert "welch" not in lowered and "student's t" not in lowered and "levene" not in lowered
    assert len(set(texts.values())) == len(texts)


def test_descriptives_fallback_includes_live_target_value() -> None:
    payload = _descriptives_payload(
        "descriptives.stat.mean",
        "table_cell",
        "Mean of exam_score (Spaced)",
        83.008,
        tier="initial",
        direction="none",
        revision_step=0,
    )
    assert "83.01" in build_context_aware_fallback(payload)


def test_descriptives_unknown_target_uses_generic_text() -> None:
    payload = _descriptives_payload(
        "ui.text.descriptives_summary",
        "ui_text",
        "Descriptives summary",
        None,
        tier="initial",
        direction="none",
        revision_step=0,
    )
    text = build_context_aware_fallback(payload)
    assert "Descriptives" in text
    assert "t-test" not in text.lower()


def test_descriptives_prompt_rejects_ttest_framing_and_stays_aggregate_only() -> None:
    payload = _descriptives_payload(
        "descriptives.stat.sd",
        "table_cell",
        "SD of exam_score (Spaced)",
        7.005,
        tier="initial",
        direction="none",
        revision_step=0,
    )
    system_prompt, user_prompt = build_explain_prompts(payload)
    assert "DESCRIPTIVES CONTEXT" in system_prompt
    assert "Diagnostic gating rule" not in system_prompt
    assert "Mann-Whitney" not in system_prompt
    context = json.loads(user_prompt.split("context:\n", 1)[1])
    assert context["analysis"]["test_id"] == "descriptives"
    assert "rows" not in context
    assert "outliers" not in user_prompt


def test_explain_schema_remains_strict_for_descriptives() -> None:
    base = _descriptives_payload(
        "descriptives.stat.mean", "table_cell", "Mean", 1.0
    ).model_dump(mode="json")
    base["analysis"]["rows"] = [{"exam_score": 80.9}]
    with pytest.raises(ValidationError):
        ExplainContextPayload.model_validate(base)

    base = _descriptives_payload(
        "descriptives.stat.mean", "table_cell", "Mean", 1.0
    ).model_dump(mode="json")
    base["analysis"]["test_id"] = "paired_ttest"
    with pytest.raises(ValidationError):
        ExplainContextPayload.model_validate(base)

    with pytest.raises(ValidationError):
        ExplainGroupSummary(name="Solo", n=1, mean=4242.5, sd=0.0, median=4242.5)


def test_descriptives_shapiro_w_negative_value_and_dataset_syntax_routing() -> None:
    for tier, direction, step in (("partial", "simpler", 1), ("partial", "none", 0)):
        w_text = build_context_aware_fallback(
            _descriptives_payload(
                "descriptives.shapiro.w",
                "table_cell",
                "Shapiro-Wilk W of exam_score (Spaced)",
                0.82,
                tier=tier,
                direction=direction,
                revision_step=step,
            )
        )
        assert "0.82" in w_text
        assert "below .05" not in w_text and "below 0.05" not in w_text

    neg_mean = build_context_aware_fallback(
        _descriptives_payload(
            "descriptives.stat.mean",
            "table_cell",
            "Mean of delta",
            -0.0004,
            tier="initial",
            direction="none",
            revision_step=0,
        )
    )
    assert "-0.0004" in neg_mean
    assert "less than 0.001" not in neg_mean

    col_text = build_context_aware_fallback(
        _descriptives_payload(
            "dataset.column.student_id",
            "ui_text",
            "Column student_id (categorical)",
            None,
            tier="initial",
            direction="none",
            revision_step=0,
        )
    )
    assert "Raw individual observations never leave this machine." in col_text
    assert "part of the Descriptives summary" not in col_text

    syntax_text = build_context_aware_fallback(
        _descriptives_payload(
            "syntax.drawer",
            "ui_text",
            "Python Syntax Preview",
            None,
            tier="initial",
            direction="none",
            revision_step=0,
        )
    )
    assert "Descriptives summary" in syntax_text
    assert "Independent Samples t-test" not in syntax_text


def test_descriptives_eli5_prompt_omits_forbidden_jargon_when_normality_violated() -> None:
    payload = _descriptives_payload(
        "descriptives.stat.mean",
        "table_cell",
        "Mean of exam_score (Spaced)",
        83.008,
        tier="confused",
        direction="simpler",
        revision_step=2,
    )
    assert payload.diagnostics is not None
    payload.diagnostics.normality_violated = True
    system_prompt, _ = build_explain_prompts(payload)
    normality_line = next(
        line for line in system_prompt.splitlines() if line.startswith("ACTIVE SHAPE NOTE")
    )
    for pattern in FORBIDDEN_ELI5:
        assert pattern.search(normality_line) is None, (pattern.pattern, normality_line)


def test_ws_serves_descriptives_option_from_tier1_cache_and_stat_from_fallback(
    tmp_path: Path,
) -> None:
    app = create_app(
        settings_store=SettingsStore(path=tmp_path / "settings.json"),
        concept_cache=StaticConceptCache(path=tmp_path / "cache.db"),
    )
    client = TestClient(app)

    def ask(payload: ExplainContextPayload) -> dict[str, Any]:
        with client.websocket_connect("/ws/explain") as ws:
            ws.send_json(
                {"type": "explain_request", "payload": payload.model_dump(mode="json")}
            )
            while True:
                msg = ws.receive_json()
                if msg["type"] == "done":
                    return msg
                assert msg["type"] != "error" or msg["code"] == "llm_not_configured"

    option = ask(
        _descriptives_payload(
            "descriptives.option.shapiro_wilk",
            "option_control",
            "Normality (Shapiro-Wilk)",
            True,
            tier="initial",
            direction="none",
            revision_step=0,
        )
    )
    assert option["source"] == "tier1_cache"
    assert "Shapiro-Wilk" in option["full_text"]

    stat = ask(
        _descriptives_payload(
            "descriptives.stat.sd",
            "table_cell",
            "SD of exam_score (Spaced)",
            7.005,
            tier="confused",
            direction="simpler",
            revision_step=2,
        )
    )
    assert stat["source"] == "local_context_fallback"
    assert 0 < len(stat["full_text"].split()) <= 45
