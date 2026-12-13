from __future__ import annotations

import json
import re
import subprocess
import sys
import warnings
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError
from scipy import stats as scipy_stats

from app.config import DATA_DIR, SettingsStore
from app.explain.cache import StaticConceptCache
from app.explain.correlation_fallback import _CONCEPTS, _resolve_key
from app.explain.fallback import build_context_aware_fallback
from app.explain.prompts import build_explain_prompts
from app.main import create_app
from app.schemas.correlation import CorrelationMatrixOptions, CorrelationMatrixRequest
from app.schemas.dataset import VariableUpdateRequest
from app.schemas.explain import ExplainContextPayload, ExplainDiagnosticsSummary
from app.stats.datasets import DatasetRegistry, parse_csv_bytes
from app.stats.engine import SciPyStatsEngine


def _stars_for(p_value: float) -> str:
    return "***" if p_value < 0.001 else "**" if p_value < 0.01 else "*" if p_value < 0.05 else ""


def _run_csv(csv_text: str, **kwargs: object):
    record = parse_csv_bytes(csv_text.encode(), dataset_id="synthetic", name="synthetic.csv")
    return SciPyStatsEngine().run_correlation_matrix(
        record, CorrelationMatrixRequest(dataset_id="synthetic", **kwargs)
    )


def test_correlation_matrix_matches_scipy_triad_and_ci() -> None:
    registry = DatasetRegistry()
    summaries = registry.list_summaries()
    assert summaries[0].id == "study_scores"
    assert summaries[1].id == "study_habits"
    dataset = registry.get("study_habits")
    assert dataset is not None
    assert dataset.summary.row_count == 30

    variables = ["study_hours", "sleep_hours", "practice_score", "exam_score"]
    response = SciPyStatsEngine().run_correlation_matrix(
        dataset,
        CorrelationMatrixRequest(
            dataset_id="study_habits",
            variables=variables,
            options=CorrelationMatrixOptions(
                pearson=True,
                spearman=True,
                kendall=True,
                report_significance=True,
                flag_significant=True,
                report_n=True,
                ci=True,
                heatmap=True,
            ),
        ),
    )

    assert response.analysis.test_id == "correlation_matrix"
    assert response.analysis.n_total == 30
    assert response.heatmap_metric == "pearson"
    assert response.compute_ms < 150.0
    assert len(response.pairs) == 6
    assert [(p.var_x, p.var_y) for p in response.pairs] == [
        ("sleep_hours", "study_hours"),
        ("practice_score", "study_hours"),
        ("practice_score", "sleep_hours"),
        ("exam_score", "study_hours"),
        ("exam_score", "sleep_hours"),
        ("exam_score", "practice_score"),
    ]

    expected_sig = 0
    best_pair = ""
    best_r: float | None = None
    for pair in response.pairs:
        assert pair.n == 30
        xs = [float(r[pair.var_x]) for r in dataset.rows]
        ys = [float(r[pair.var_y]) for r in dataset.rows]
        pr = scipy_stats.pearsonr(xs, ys)
        pr_ci = pr.confidence_interval(0.95)
        sr = scipy_stats.spearmanr(xs, ys)
        kt = scipy_stats.kendalltau(xs, ys, variant="b")

        assert pair.pearson is not None
        assert pair.pearson.estimate == pytest.approx(float(pr.statistic))
        assert pair.pearson.p_value == pytest.approx(float(pr.pvalue))
        assert pair.pearson.stars == _stars_for(float(pr.pvalue))
        assert pair.pearson.ci_low == pytest.approx(float(pr_ci.low))
        assert pair.pearson.ci_high == pytest.approx(float(pr_ci.high))

        assert pair.spearman is not None
        assert pair.spearman.estimate == pytest.approx(float(sr.statistic))
        assert pair.spearman.p_value == pytest.approx(float(sr.pvalue))
        assert pair.spearman.stars == _stars_for(float(sr.pvalue))

        assert pair.kendall is not None
        assert pair.kendall.estimate == pytest.approx(float(kt.statistic))
        assert pair.kendall.p_value == pytest.approx(float(kt.pvalue))
        assert pair.kendall.stars == _stars_for(float(kt.pvalue))

        if float(pr.pvalue) < 0.05:
            expected_sig += 1
        if best_r is None or abs(float(pr.statistic)) > abs(best_r):
            best_r = float(pr.statistic)
            best_pair = f"{pair.var_x} vs {pair.var_y}"

    assert response.diagnostics.pair_count == 6
    assert response.diagnostics.min_pair_n == 30
    assert response.diagnostics.max_pair_n == 30
    assert response.diagnostics.significant_pair_count == expected_sig
    assert response.diagnostics.strongest_pair == best_pair
    assert response.diagnostics.strongest_r == pytest.approx(best_r)


def test_correlation_option_decouplings() -> None:
    dataset = DatasetRegistry().get("study_habits")
    assert dataset is not None
    variables = ["study_hours", "exam_score"]

    spearman_only = SciPyStatsEngine().run_correlation_matrix(
        dataset,
        CorrelationMatrixRequest(
            dataset_id="study_habits",
            variables=variables,
            options=CorrelationMatrixOptions(
                pearson=False,
                spearman=True,
                kendall=False,
                report_significance=False,
                flag_significant=True,
                ci=True,
                heatmap=True,
            ),
        ),
    )
    pair = spearman_only.pairs[0]
    assert pair.pearson is None
    assert pair.kendall is None
    assert pair.spearman is not None
    assert pair.spearman.p_value is None
    assert pair.spearman.stars != ""
    assert spearman_only.heatmap_metric == "spearman"
    assert "95% confidence intervals apply only to Pearson's r." in spearman_only.notes

    none_selected = SciPyStatsEngine().run_correlation_matrix(
        dataset,
        CorrelationMatrixRequest(
            dataset_id="study_habits",
            variables=variables,
            options=CorrelationMatrixOptions(pearson=False, spearman=False, kendall=False),
        ),
    )
    assert none_selected.heatmap_metric is None
    assert none_selected.diagnostics.strongest_pair is None
    assert none_selected.diagnostics.strongest_r is None
    assert none_selected.diagnostics.significant_pair_count == 0
    assert any("Enable at least one correlation coefficient" in n for n in none_selected.notes)

    no_heatmap = SciPyStatsEngine().run_correlation_matrix(
        dataset,
        CorrelationMatrixRequest(
            dataset_id="study_habits",
            variables=variables,
            options=CorrelationMatrixOptions(heatmap=False),
        ),
    )
    assert no_heatmap.heatmap_metric is None
    assert no_heatmap.pairs[0].pearson is not None
    assert no_heatmap.diagnostics.strongest_pair == "exam_score vs study_hours"


def test_correlation_pairwise_missing_constant_decimal_and_n3_ci(tmp_path: Path) -> None:
    missing_csv = "a,b,c\n1,2,3\n2,4,1\n3,6,5\n4,7,\n5,9,\n"
    res = _run_csv(
        missing_csv,
        variables=["a", "b", "c"],
        options=CorrelationMatrixOptions(pearson=True, spearman=True, kendall=True, ci=True),
    )
    pair_map = {(p.var_x, p.var_y): p for p in res.pairs}
    assert pair_map[("b", "a")].n == 5
    assert pair_map[("b", "a")].pearson is not None
    assert pair_map[("b", "a")].pearson.ci_low is not None

    assert pair_map[("c", "a")].n == 3
    assert pair_map[("c", "a")].pearson is not None
    assert pair_map[("c", "a")].pearson.estimate is not None
    assert pair_map[("c", "a")].pearson.ci_low is None
    assert pair_map[("c", "a")].pearson.ci_high is None
    assert "95% confidence intervals require at least 4 complete observations." in res.notes

    sparse_csv = "a,b,c\n1,2,\n2,5,\n3,,1\n4,,4\n5,,2\n"
    sparse_res = _run_csv(
        sparse_csv,
        variables=["a", "b", "c"],
        options=CorrelationMatrixOptions(pearson=True, spearman=True, kendall=True),
    )
    sparse_map = {(p.var_x, p.var_y): p for p in sparse_res.pairs}
    assert sparse_map[("b", "a")].n == 2
    assert sparse_map[("b", "a")].pearson is not None
    assert sparse_map[("b", "a")].pearson.estimate is None
    assert sparse_map[("c", "a")].n == 3
    assert sparse_map[("c", "b")].n == 0
    assert "One or more variable pairs have fewer than 3 complete observations." in sparse_res.notes

    const_csv = "a,b\n0.1,1\n0.1,2\n0.1,3\n0.1,4\n"
    with warnings.catch_warnings():
        warnings.simplefilter("error")
        const_res = _run_csv(
            const_csv,
            variables=["a", "b"],
            options=CorrelationMatrixOptions(pearson=True, spearman=True, kendall=True, ci=True),
        )
    const_pair = const_res.pairs[0]
    assert const_pair.pearson is not None and const_pair.pearson.estimate is None
    assert const_pair.pearson.p_value is None
    assert const_pair.spearman is not None and const_pair.spearman.estimate is None
    assert const_pair.kendall is not None and const_pair.kendall.estimate is None
    assert "Correlation is undefined for constant variable pairs: b vs a." in const_res.notes

    const_path = tmp_path / "const_corr.csv"
    const_path.write_text(const_csv, encoding="utf-8")
    proc = subprocess.run(
        [sys.executable, "-W", "error", "-c", const_res.python_syntax, str(const_path)],
        capture_output=True,
        text=True,
        check=True,
        timeout=20,
    )
    assert "NA (insufficient or constant data)" in proc.stdout

    collinear = _run_csv(
        "x,y\n1,2\n2,4\n3,6\n4,8\n",
        variables=["x", "y"],
        options=CorrelationMatrixOptions(ci=True),
    )
    assert collinear.pairs[0].pearson is not None
    assert collinear.pairs[0].pearson.estimate == 1.0
    assert collinear.pairs[0].pearson.ci_low == 1.0
    assert collinear.pairs[0].pearson.ci_high == 1.0


def test_correlation_validation_endpoint_and_syntax_subprocess(tmp_path: Path) -> None:
    with pytest.raises(ValidationError):
        CorrelationMatrixRequest.model_validate(
            {"dataset_id": "study_habits", "variables": ["study_hours", "exam_score"], "x": 1}
        )
    with pytest.raises(ValidationError):
        CorrelationMatrixRequest.model_validate(
            {"dataset_id": "study_habits", "variables": ["study_hours"]}
        )

    registry = DatasetRegistry()
    dataset = registry.get("study_habits")
    assert dataset is not None
    engine = SciPyStatsEngine()

    with pytest.raises(ValueError, match="selected only once"):
        engine.run_correlation_matrix(
            dataset,
            CorrelationMatrixRequest(
                dataset_id="study_habits", variables=["exam_score", "exam_score"]
            ),
        )
    with pytest.raises(ValueError, match="not found"):
        engine.run_correlation_matrix(
            dataset,
            CorrelationMatrixRequest(dataset_id="study_habits", variables=["exam_score", "nope"]),
        )
    with pytest.raises(ValueError, match="not numeric"):
        engine.run_correlation_matrix(
            dataset,
            CorrelationMatrixRequest(
                dataset_id="study_habits", variables=["exam_score", "study_method"]
            ),
        )
    nominal_rec = parse_csv_bytes(
        b"a,b\n1,2\n2,4\n3,6\n", dataset_id="nom", name="nom.csv"
    )
    nominal_rec.summary.columns[0].measure_type = "nominal"
    with pytest.raises(ValueError, match="Nominal variable"):
        engine.run_correlation_matrix(
            nominal_rec, CorrelationMatrixRequest(dataset_id="nom", variables=["a", "b"])
        )
    with pytest.raises(ValueError, match="at least 3 complete observations"):
        _run_csv("a,b\n1,2\n2,3\n", variables=["a", "b"])

    app = create_app(
        settings_store=SettingsStore(path=tmp_path / "settings.json"),
        concept_cache=StaticConceptCache(path=tmp_path / "cache.db"),
    )
    client = TestClient(app)
    ds_list = client.get("/api/datasets").json()["datasets"]
    assert ds_list[0]["id"] == "study_scores"
    assert ds_list[1]["id"] == "study_habits"

    ok = client.post(
        "/api/analyze/correlation-matrix",
        json={
            "dataset_id": "study_habits",
            "variables": ["study_hours", "sleep_hours", "practice_score", "exam_score"],
            "options": {
                "pearson": True,
                "spearman": True,
                "kendall": True,
                "report_significance": True,
                "flag_significant": True,
                "report_n": True,
                "ci": True,
            },
        },
    )
    assert ok.status_code == 200
    body = ok.json()
    assert len(body["pairs"]) == 6
    assert body["compute_ms"] < 150.0
    assert (
        client.post(
            "/api/analyze/correlation-matrix",
            json={"dataset_id": "study_habits", "variables": ["study_hours", "study_method"]},
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/analyze/correlation-matrix",
            json={"dataset_id": "missing", "variables": ["study_hours", "exam_score"]},
        ).status_code
        == 404
    )
    assert (
        client.post(
            "/api/analyze/correlation-matrix",
            json={
                "dataset_id": "study_habits",
                "variables": ["study_hours", "exam_score"],
                "extra": True,
            },
        ).status_code
        == 422
    )

    compile(body["python_syntax"], "<correlation>", "exec")
    habits_proc = subprocess.run(
        [
            sys.executable,
            "-W",
            "error",
            "-c",
            body["python_syntax"],
            str(DATA_DIR / "study_habits.csv"),
        ],
        capture_output=True,
        text=True,
        check=True,
        timeout=20,
    )
    assert "Pearson's r=" in habits_proc.stdout
    assert "Spearman's rho=" in habits_proc.stdout
    assert "Kendall's tau-b=" in habits_proc.stdout
    assert "95% CI=[" in habits_proc.stdout
    assert "(n=30)" in habits_proc.stdout

    renamed_csv = "Study Hours,Exam Score\n2,60\n4,72\n6,83\n8,92\n"
    renamed_reg = DatasetRegistry(builtin_data_dir=tmp_path / "empty")
    up = renamed_reg.register_upload("renamed.csv", renamed_csv.encode())
    renamed_reg.update_variable(
        up.summary.id, "Study Hours", VariableUpdateRequest(name="study_hours")
    )
    renamed_rec = renamed_reg.get(up.summary.id)
    assert renamed_rec is not None
    renamed_res = engine.run_correlation_matrix(
        renamed_rec,
        CorrelationMatrixRequest(dataset_id=up.summary.id, variables=["study_hours", "Exam Score"]),
    )
    renamed_path = tmp_path / "renamed.csv"
    renamed_path.write_text(renamed_csv, encoding="utf-8")
    renamed_proc = subprocess.run(
        [sys.executable, "-W", "error", "-c", renamed_res.python_syntax, str(renamed_path)],
        capture_output=True,
        text=True,
        check=True,
        timeout=20,
    )
    assert "Pearson's r=" in renamed_proc.stdout


_P_LBL = "for exam_score and sleep_hours"
CORRELATION_TARGETS = [
    ("correlation.option.pearson", "option_control", "Pearson's r", True, False),
    ("correlation.option.spearman", "option_control", "Spearman's rho", True, False),
    ("correlation.option.kendall", "option_control", "Kendall's tau-b", True, False),
    (
        "correlation.option.report_significance",
        "option_control",
        "Report significance",
        True,
        False,
    ),
    (
        "correlation.option.flag_significant",
        "option_control",
        "Flag significant correlations",
        True,
        False,
    ),
    ("correlation.option.report_n", "option_control", "N", True, False),
    ("correlation.option.ci", "option_control", "Confidence intervals (95%)", True, False),
    ("correlation.option.heatmap", "option_control", "Correlation heatmap", True, False),
    ("correlation.results.pearson", "table_cell", f"Pearson's r {_P_LBL}", 0.45, True),
    ("correlation.results.spearman", "table_cell", f"Spearman's rho {_P_LBL}", 0.43, True),
    ("correlation.results.kendall", "table_cell", f"Kendall's tau-b {_P_LBL}", 0.31, True),
    ("correlation.results.pearson.p", "table_cell", f"Pearson's r p-value {_P_LBL}", 0.012, True),
    (
        "correlation.results.spearman.p",
        "table_cell",
        f"Spearman's rho p-value {_P_LBL}",
        0.017,
        True,
    ),
    (
        "correlation.results.kendall.p",
        "table_cell",
        f"Kendall's tau-b p-value {_P_LBL}",
        0.02,
        True,
    ),
    ("correlation.results.ci", "table_cell", f"95% CI {_P_LBL}", "[0.110, 0.700]", True),
    ("correlation.results.n", "table_cell", f"N {_P_LBL}", 30, True),
    (
        "correlation.plot.heatmap",
        "plot_region",
        "Correlation Heatmap (Pearson's r)",
        "pearson",
        False,
    ),
    ("correlation.plot.cell", "plot_region", f"Heatmap cell {_P_LBL}", 0.45, True),
]

FORBIDDEN_CORR_ELI5 = [
    re.compile(p, re.IGNORECASE)
    for p in (
        r"\bsd\b", r"\bdf\b", r"n equals", r"p equals", r"p\s*<", r"p-value", r"t-test",
        r"student's", r"welch's", r"levene", r"shapiro", r"cohen", r"variance",
        r"standard deviation", r"degrees of freedom", r"distribution", r"statistically significant",
        r"anova", r"\bf-test", r"median", r"quartile", r"whisker", r"boxplot", r"pooled",
        r"residual", r"heteroscedasticity", r"homoscedasticity", r"type i error", r"satterthwaite",
        r"confidence interval", r"pearson", r"spearman", r"kendall", r"tau-b", r"\brho\b",
        r"fisher", r"monotonic", r"covariance",
    )
]


def _corr_payload(
    target_id: str,
    kind: str,
    label: str,
    value: object,
    paired: bool,
    **overrides: object,
) -> ExplainContextPayload:
    method = (
        "spearman"
        if ".spearman" in target_id
        else ("kendall" if ".kendall" in target_id else "pearson")
    )
    vars_list = ["study_hours", "sleep_hours", "practice_score", "exam_score"]
    return ExplainContextPayload.model_validate({
        "request_id": "corr-1",
        "mode": "spoken_concise",
        "user_level": "beginner",
        "dataset_loaded": True,
        "analysis": {
            "test_id": "correlation_matrix",
            "dependent_var": "exam_score" if paired else ", ".join(vars_list),
            "grouping_var": "sleep_hours" if paired else "",
            "group_order": vars_list,
            "n_used": 30,
            "n_missing": 0,
            "groups": [],
            "options_enabled": [
                "pearson", "spearman", "kendall", "report_significance",
                "flag_significant", "report_n", "ci", "heatmap",
            ],
        },
        "results_summary": {
            "corr_method": method,
            "corr_estimate": (
                0.43 if method == "spearman" else (0.31 if method == "kendall" else 0.45)
            ),
            "corr_p": 0.017 if method == "spearman" else (0.02 if method == "kendall" else 0.012),
            "corr_ci_low": None if method != "pearson" else 0.11,
            "corr_ci_high": None if method != "pearson" else 0.70,
            "corr_pair_n": 30 if paired else None,
            "corr_pair_count": 6,
            "corr_sig_count": 4,
            "corr_strongest_pair": "exam_score vs practice_score",
            "corr_strongest_r": 0.9802,
        },
        "target": {
            "id": target_id,
            "kind": kind,
            "label": label,
            "value": value,
            "parent_component": "Correlation Matrix",
        },
        **overrides,
    })


def test_correlation_explain_targets_eli5_depths_and_privacy() -> None:
    base_opt = _corr_payload(
        "correlation.option.pearson", "option_control", "Pearson's r", True, False
    )
    with pytest.raises(ValidationError):
        ExplainContextPayload.model_validate({**base_opt.model_dump(), "raw_rows": [[1, 2]]})

    seen_eli5: set[str] = set()
    shapes = [
        ("eli5", "confused", "simpler", 2),
        ("plain", "partial", "simpler", 1),
        ("bridge", "partial", "none", 0),
        ("standard", "initial", "none", 0),
        ("technical", "understand", "technical", 1),
    ]
    for target_id, kind, label, value, paired in CORRELATION_TARGETS:
        key = _resolve_key(target_id)
        assert key is not None and key in _CONCEPTS, target_id
        texts: dict[str, str] = {}
        for name, tier, direction, step in shapes:
            payload = _corr_payload(
                target_id, kind, label, value, paired,
                comprehension_tier=tier, refinement_direction=direction, revision_step=step,
            )
            txt = build_context_aware_fallback(payload)
            assert txt
            for bad in ("t-test", "Levene", "ANOVA", "Cohen's d"):
                assert bad.lower() not in txt.lower(), (target_id, name, txt)
            texts[name] = txt
        assert len(set(texts.values())) == 5, (target_id, texts)

        for step in (0, 1):
            eli5 = build_context_aware_fallback(
                _corr_payload(
                    target_id, kind, label, value, paired,
                    comprehension_tier="confused",
                    refinement_direction="simpler",
                    revision_step=step,
                )
            )
            assert len(eli5.split()) <= 45, (target_id, step, eli5)
            for pattern in FORBIDDEN_CORR_ELI5:
                assert pattern.search(eli5) is None, (target_id, pattern.pattern, eli5)
            seen_eli5.add(eli5)
    assert len(seen_eli5) >= 16

    p_text = build_context_aware_fallback(
        _corr_payload("correlation.results.pearson.p", "table_cell", f"p {_P_LBL}", 0.012, True)
    )
    assert "exam_score" in p_text and "sleep_hours" in p_text
    assert "0.450" in p_text and "30" in p_text

    ci_payload = _corr_payload(
        "correlation.results.ci", "table_cell", f"95% CI {_P_LBL}", "[0.110, 0.700]", True
    )
    for tier, direction, step in (("initial", "none", 0), ("understand", "technical", 1)):
        ci_txt = build_context_aware_fallback(
            ci_payload.model_copy(
                update={
                    "comprehension_tier": tier,
                    "refinement_direction": direction,
                    "revision_step": step,
                }
            )
        )
        assert "0.110" in ci_txt and "0.700" in ci_txt

    na_payload = _corr_payload(
        "correlation.results.pearson", "table_cell", f"r {_P_LBL}", None, True
    )
    assert na_payload.results_summary is not None
    na_payload = na_payload.model_copy(
        update={
            "results_summary": na_payload.results_summary.model_copy(
                update={
                    "corr_estimate": None,
                    "corr_p": None,
                    "corr_ci_low": None,
                    "corr_ci_high": None,
                }
            )
        }
    )
    na_txt = build_context_aware_fallback(na_payload)
    assert "None" not in na_txt and "not available" in na_txt

    zero_payload = na_payload.model_copy(
        update={
            "results_summary": na_payload.results_summary.model_copy(
                update={"corr_estimate": -0.0, "corr_p": 0.99}
            )
        }
    )
    assert "0.000" in build_context_aware_fallback(zero_payload)

    pos_tile = build_context_aware_fallback(
        _corr_payload("correlation.plot.cell", "plot_region", f"Tile {_P_LBL}", 0.45, True)
    )
    neg_tile_payload = _corr_payload(
        "correlation.plot.cell", "plot_region", "Tile sleep_hours and study_hours", -0.81, True
    )
    assert neg_tile_payload.results_summary is not None
    neg_tile = build_context_aware_fallback(
        neg_tile_payload.model_copy(
            update={
                "results_summary": neg_tile_payload.results_summary.model_copy(
                    update={"corr_estimate": -0.81}
                )
            }
        )
    )
    na_tile = build_context_aware_fallback(
        na_payload.model_copy(
            update={
                "target": na_payload.target.model_copy(
                    update={"id": "correlation.plot.cell", "kind": "plot_region"}
                )
            }
        )
    )
    assert "Cerulean" in pos_tile and "Deep Indigo" in neg_tile and "gray NA" in na_tile

    opt_txt = build_context_aware_fallback(
        _corr_payload(
            "correlation.option.spearman", "option_control", "Spearman's rho", True, False
        )
    )
    assert "4 variables" in opt_txt and "6 pairs" in opt_txt and "0.980" in opt_txt

    tech_prompt, user_prompt = build_explain_prompts(
        ci_payload.model_copy(
            update={
                "comprehension_tier": "understand",
                "refinement_direction": "technical",
                "revision_step": 1,
                "diagnostics": ExplainDiagnosticsSummary(
                    shapiro_p_min=0.01, normality_violated=True
                ),
            }
        )
    )
    assert "CORRELATION MATRIX CONTEXT" in tech_prompt
    assert "pairwise complete deletion" in tech_prompt.lower()
    assert "Mann-Whitney" not in tech_prompt and "Welch-Satterthwaite" not in tech_prompt
    assert "raw_rows" not in json.dumps(ci_payload.model_dump()) and "corr_ci_high" in user_prompt


def test_syntax_explain_fallback_branches_across_all_six_analyses() -> None:
    cases = [
        ("independent_ttest", "score", "group", [], "Independent Samples t-test"),
        ("descriptives", "score", "group", [], "Descriptives summary"),
        ("one_way_anova", "score", "group", [], "One-Way ANOVA"),
        ("paired_ttest", "before", "after", [], "Paired Samples t-test"),
        ("one_sample_ttest", "score", "", [], "One-Sample t-test"),
        (
            "correlation_matrix",
            "study_hours, exam_score",
            "",
            ["study_hours", "exam_score"],
            "Correlation Matrix",
        ),
    ]
    shapes = [("partial", "none", 0), ("initial", "none", 0), ("understand", "technical", 1)]
    for test_id, dep, grp, order, expected_title in cases:
        for target_id in ("syntax.code", "syntax.preview"):
            for tier, direction, step in shapes:
                payload = ExplainContextPayload.model_validate({
                    "request_id": f"syn-{test_id}",
                    "mode": "spoken_concise",
                    "user_level": "beginner",
                    "comprehension_tier": tier,
                    "refinement_direction": direction,
                    "revision_step": step,
                    "dataset_loaded": True,
                    "analysis": {
                        "test_id": test_id,
                        "dependent_var": dep,
                        "grouping_var": grp,
                        "group_order": order,
                        "n_used": 30,
                        "n_missing": 0,
                        "groups": [],
                        "options_enabled": ["pearson"],
                    },
                    "target": {
                        "id": target_id,
                        "kind": "option_control",
                        "label": "Syntax Preview",
                        "parent_component": "Results Document",
                    },
                })
                txt = build_context_aware_fallback(payload)
                assert "by  using" not in txt, (test_id, txt)
                if test_id != "independent_ttest":
                    assert "Independent Samples t-test" not in txt, (test_id, txt)
                if tier != "partial":
                    assert expected_title in txt, (test_id, tier, txt)


def test_correlation_ws_explain_end_to_end(tmp_path: Path) -> None:
    app = create_app(
        settings_store=SettingsStore(path=tmp_path / "settings.json"),
        concept_cache=StaticConceptCache(path=tmp_path / "cache.db"),
    )
    client = TestClient(app)
    for target_id, kind, label, value in (
        ("correlation.results.pearson", "table_cell", f"Pearson's r {_P_LBL}", 0.45),
        ("correlation.plot.cell", "plot_region", f"Heatmap cell {_P_LBL}", 0.45),
    ):
        payload = _corr_payload(target_id, kind, label, value, True, request_id=f"ws-{target_id}")
        with client.websocket_connect("/ws/explain") as ws:
            ws.send_json({"type": "explain_request", "payload": payload.model_dump(mode="json")})
            while True:
                ev = ws.receive_json()
                if ev["type"] == "done":
                    assert ev["source"] == "local_context_fallback"
                    assert "exam_score" in ev["full_text"] and "sleep_hours" in ev["full_text"]
                    break
                assert ev["type"] != "error" or ev["code"] == "llm_not_configured"
