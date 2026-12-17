from __future__ import annotations

import json
import math
import re
import subprocess
import sys
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError
from scipy import stats as scipy_stats

from app.config import DATA_DIR, SettingsStore
from app.explain.cache import StaticConceptCache
from app.explain.chi_square_fallback import _CONCEPTS, _resolve_key
from app.explain.fallback import build_context_aware_fallback
from app.explain.prompts import build_explain_prompts
from app.explain.text_pipeline import sanitize_for_speech
from app.main import create_app
from app.schemas.chi_square import ChiSquareOptions, ChiSquareRequest
from app.schemas.dataset import VariableUpdateRequest
from app.schemas.explain import ExplainContextPayload
from app.stats.datasets import DatasetRegistry, parse_csv_bytes
from app.stats.engine import SciPyStatsEngine


def _run_csv(csv_text: str, **kwargs: object):
    record = parse_csv_bytes(csv_text.encode(), dataset_id="synthetic", name="synthetic.csv")
    return SciPyStatsEngine().run_chi_square(
        record, ChiSquareRequest(dataset_id="synthetic", **kwargs)
    )


def _table_from_counts(counts: dict[tuple[str, str], int], header: str = "r,c\n") -> str:
    lines = [header.rstrip("\n")]
    for (r_val, c_val), n in counts.items():
        lines.extend([f"{r_val},{c_val}"] * n)
    return "\n".join(lines) + "\n"


def _run_syntax(syntax: str, csv_path: Path) -> str:
    compile(syntax, "<chi_square>", "exec")
    proc = subprocess.run(
        [sys.executable, "-W", "error", "-c", syntax, str(csv_path)],
        capture_output=True,
        text=True,
        check=True,
        timeout=20,
    )
    return proc.stdout


def test_builtin_course_outcomes_2x2_matches_scipy_and_cell_stats() -> None:
    registry = DatasetRegistry()
    summaries = registry.list_summaries()
    assert [s.id for s in summaries[:3]] == ["study_scores", "study_habits", "course_outcomes"]
    dataset = registry.get("course_outcomes")
    assert dataset is not None
    assert dataset.summary.row_count == 60
    assert len(dataset.summary.columns) == 4

    res = SciPyStatsEngine().run_chi_square(
        dataset,
        ChiSquareRequest(
            dataset_id="course_outcomes",
            row_var="study_method",
            col_var="exam_result",
            options=ChiSquareOptions(
                chi_squared=True,
                continuity_correction=True,
                likelihood_ratio=True,
                fisher_exact=True,
                phi_cramers_v=True,
                contingency_coefficient=True,
                expected_counts=True,
                row_percentages=True,
                col_percentages=True,
                total_percentages=True,
            ),
        ),
    )

    assert res.analysis.test_id == "chi_square"
    assert res.analysis.n_total == 60
    assert res.analysis.n_used == 60
    assert res.analysis.n_missing == 0

    tbl = res.contingency_table
    assert tbl.row_levels == ["Crammed", "Spaced"]
    assert tbl.col_levels == ["Fail", "Pass"]
    assert tbl.grand_total == 60
    assert tbl.col_totals == [21, 39]
    assert tbl.col_total_percents == pytest.approx([35.0, 65.0])
    assert tbl.rows[0].total == 30 and tbl.rows[0].total_percent == pytest.approx(50.0)
    assert tbl.rows[1].total == 30 and tbl.rows[1].total_percent == pytest.approx(50.0)
    assert [c.observed for c in tbl.rows[0].cells] == [16, 14]
    assert [c.observed for c in tbl.rows[1].cells] == [5, 25]

    arr = np.array([[16, 14], [5, 25]], dtype=np.int64)
    exp = scipy_stats.contingency.expected_freq(arr)
    assert tbl.rows[0].cells[0].expected == pytest.approx(float(exp[0, 0]))
    assert tbl.rows[0].cells[0].row_percent == pytest.approx(100.0 * 16 / 30)
    assert tbl.rows[0].cells[0].col_percent == pytest.approx(100.0 * 16 / 21)
    assert tbl.rows[0].cells[0].total_percent == pytest.approx(100.0 * 16 / 60)

    by_key = {row.test_key: row for row in res.tests}
    p_ref = scipy_stats.chi2_contingency(arr, correction=False)
    y_ref = scipy_stats.chi2_contingency(arr, correction=True)
    l_ref = scipy_stats.chi2_contingency(arr, correction=False, lambda_="log-likelihood")
    f_ref = scipy_stats.fisher_exact(arr, alternative="two-sided")

    assert by_key["pearson"].statistic == pytest.approx(float(p_ref.statistic))
    assert by_key["pearson"].df == 1
    assert by_key["pearson"].p_value == pytest.approx(float(p_ref.pvalue))
    assert by_key["continuity_correction"].statistic == pytest.approx(float(y_ref.statistic))
    assert by_key["continuity_correction"].p_value == pytest.approx(float(y_ref.pvalue))
    assert by_key["likelihood_ratio"].statistic == pytest.approx(float(l_ref.statistic))
    assert by_key["likelihood_ratio"].p_value == pytest.approx(float(l_ref.pvalue))
    assert by_key["fisher_exact"].statistic is None
    assert by_key["fisher_exact"].df is None
    assert by_key["fisher_exact"].p_value == pytest.approx(float(f_ref.pvalue))

    assert res.nominal is not None
    p_stat = float(p_ref.statistic)
    assert res.nominal.phi == pytest.approx(math.sqrt(p_stat / 60))
    assert res.nominal.cramers_v == pytest.approx(
        float(scipy_stats.contingency.association(arr, method="cramer"))
    )
    assert res.nominal.contingency_coefficient == pytest.approx(math.sqrt(p_stat / (p_stat + 60)))
    assert res.diagnostics.is_2x2 is True
    assert res.diagnostics.cochran_violated is False
    assert res.diagnostics.significant is True
    assert res.notes == []


def test_builtin_course_outcomes_3x2_handles_non_2x2_gates() -> None:
    dataset = DatasetRegistry().get("course_outcomes")
    assert dataset is not None
    res = SciPyStatsEngine().run_chi_square(
        dataset,
        ChiSquareRequest(
            dataset_id="course_outcomes",
            row_var="course_track",
            col_var="exam_result",
            options=ChiSquareOptions(
                chi_squared=True,
                continuity_correction=True,
                likelihood_ratio=True,
                fisher_exact=True,
                phi_cramers_v=True,
                contingency_coefficient=True,
            ),
        ),
    )

    assert res.contingency_table.row_levels == ["Business", "Humanities", "STEM"]
    assert res.contingency_table.col_levels == ["Fail", "Pass"]
    assert res.diagnostics.n_rows == 3 and res.diagnostics.n_cols == 2
    assert res.diagnostics.is_2x2 is False
    assert res.diagnostics.significant is False

    arr = np.array([[8, 8], [7, 13], [6, 18]], dtype=np.int64)
    p_ref = scipy_stats.chi2_contingency(arr, correction=False)
    l_ref = scipy_stats.chi2_contingency(arr, correction=False, lambda_="log-likelihood")
    by_key = {row.test_key: row for row in res.tests}

    assert by_key["pearson"].statistic == pytest.approx(float(p_ref.statistic))
    assert by_key["pearson"].df == 2
    assert by_key["likelihood_ratio"].statistic == pytest.approx(float(l_ref.statistic))
    assert by_key["continuity_correction"].statistic is None
    assert by_key["continuity_correction"].p_value is None
    assert by_key["continuity_correction"].note == "Available for 2x2 tables only."
    assert by_key["fisher_exact"].p_value is None
    assert by_key["fisher_exact"].note == "Available for 2x2 tables only."

    assert res.nominal is not None
    assert res.nominal.phi is None
    assert res.nominal.cramers_v == pytest.approx(
        float(scipy_stats.contingency.association(arr, method="cramer"))
    )
    assert res.nominal.contingency_coefficient == pytest.approx(
        math.sqrt(float(p_ref.statistic) / (float(p_ref.statistic) + 60))
    )
    assert any("Continuity correction applies only to 2x2" in n for n in res.notes)
    assert any("Fisher's exact test applies only to 2x2" in n for n in res.notes)
    assert any("Phi applies only to 2x2" in n for n in res.notes)


def test_option_matrix_effect_size_independence_and_cell_defaults() -> None:
    dataset = DatasetRegistry().get("course_outcomes")
    assert dataset is not None
    engine = SciPyStatsEngine()

    no_chi_with_effect = engine.run_chi_square(
        dataset,
        ChiSquareRequest(
            dataset_id="course_outcomes",
            row_var="study_method",
            col_var="exam_result",
            options=ChiSquareOptions(
                chi_squared=False,
                phi_cramers_v=True,
                contingency_coefficient=True,
            ),
        ),
    )
    assert no_chi_with_effect.tests == []
    assert no_chi_with_effect.diagnostics.significant is None
    assert no_chi_with_effect.nominal is not None
    assert no_chi_with_effect.nominal.phi is not None
    assert no_chi_with_effect.nominal.cramers_v is not None
    assert no_chi_with_effect.nominal.contingency_coefficient is not None
    assert any("Enable at least one chi-square test" in n for n in no_chi_with_effect.notes)

    for row in no_chi_with_effect.contingency_table.rows:
        for cell in row.cells:
            assert cell.expected is None
            assert cell.row_percent is None
            assert cell.col_percent is None
            assert cell.total_percent is None


def test_bar_plot_row_percent_mode_computes_row_percent_without_cell_toggle() -> None:
    dataset = DatasetRegistry().get("course_outcomes")
    assert dataset is not None
    engine = SciPyStatsEngine()

    plotted = engine.run_chi_square(
        dataset,
        ChiSquareRequest(
            dataset_id="course_outcomes",
            row_var="study_method",
            col_var="exam_result",
            options=ChiSquareOptions(row_percentages=False, bar_plot_mode="row_percent"),
        ),
    )
    percents = [
        cell.row_percent for row in plotted.contingency_table.rows for cell in row.cells
    ]
    assert all(value is not None for value in percents)
    for row in plotted.contingency_table.rows:
        assert sum(cell.row_percent or 0.0 for cell in row.cells) == pytest.approx(100.0)

    hidden = engine.run_chi_square(
        dataset,
        ChiSquareRequest(
            dataset_id="course_outcomes",
            row_var="study_method",
            col_var="exam_result",
            options=ChiSquareOptions(
                row_percentages=False, bar_plot=False, bar_plot_mode="row_percent"
            ),
        ),
    )
    assert all(
        cell.row_percent is None
        for row in hidden.contingency_table.rows
        for cell in row.cells
    )


def test_edge_cases_cochran_zeros_identical_missing_and_numeric_categories() -> None:
    small_2x2 = _table_from_counts({("A", "X"): 1, ("A", "Y"): 6, ("B", "X"): 5, ("B", "Y"): 1})
    res_2x2 = _run_csv(small_2x2, row_var="r", col_var="c")
    assert res_2x2.diagnostics.cochran_violated is True
    assert res_2x2.diagnostics.cells_below_5 == 4
    assert res_2x2.diagnostics.cells_below_5_pct == pytest.approx(100.0)
    assert any("consider Fisher's exact test" in n for n in res_2x2.notes)

    small_3x2 = _table_from_counts(
        {
            ("A", "X"): 1, ("A", "Y"): 4,
            ("B", "X"): 2, ("B", "Y"): 3,
            ("C", "X"): 1, ("C", "Y"): 4,
        }
    )
    res_3x2 = _run_csv(small_3x2, row_var="r", col_var="c")
    assert res_3x2.diagnostics.cochran_violated is True
    assert any("approximation may be unreliable" in n for n in res_3x2.notes)

    zeros_csv = _table_from_counts({("A", "X"): 10, ("B", "Y"): 10})
    res_zeros = _run_csv(
        zeros_csv,
        row_var="r",
        col_var="c",
        options=ChiSquareOptions(
            chi_squared=True, continuity_correction=True, likelihood_ratio=True, fisher_exact=True
        ),
    )
    assert res_zeros.nominal is not None
    assert res_zeros.nominal.phi == pytest.approx(1.0)
    assert res_zeros.nominal.cramers_v == pytest.approx(1.0)
    assert all(row.p_value is not None for row in res_zeros.tests)

    same_csv = _table_from_counts({("A", "X"): 10, ("A", "Y"): 10, ("B", "X"): 10, ("B", "Y"): 10})
    res_same = _run_csv(same_csv, row_var="r", col_var="c")
    assert res_same.tests[0].statistic == pytest.approx(0.0)
    assert res_same.tests[0].p_value == pytest.approx(1.0)
    assert res_same.nominal is not None and res_same.nominal.cramers_v == pytest.approx(0.0)

    missing_csv = "id,r,c\n1,A,X\n2,A,X\n3,B,Y\n4,B,Y\n5,A,NA\n6,,Y\n7,NA,NA\n"
    res_missing = _run_csv(missing_csv, row_var="r", col_var="c")
    assert res_missing.analysis.n_total == 7
    assert res_missing.analysis.n_used == 4
    assert res_missing.analysis.n_missing == 3

    num_csv = "code,outcome\n-0.0,0\n0,0\n1.0,1\n1,1\n-0.0,1\n1.0,0\n"
    res_num = _run_csv(num_csv, row_var="code", col_var="outcome")
    assert res_num.contingency_table.row_levels == ["0", "1"]
    assert res_num.contingency_table.col_levels == ["0", "1"]
    assert res_num.analysis.n_used == 6


def test_api_contract_validation_and_subprocess_syntax_parity(tmp_path: Path) -> None:
    app = create_app(
        settings_store=SettingsStore(path=tmp_path / "settings.json"),
        concept_cache=StaticConceptCache(path=tmp_path / "cache.db"),
    )
    client = TestClient(app)
    ds_list = client.get("/api/datasets").json()["datasets"]
    assert [d["id"] for d in ds_list[:3]] == ["study_scores", "study_habits", "course_outcomes"]

    ok = client.post(
        "/api/analyze/chi-square",
        json={
            "dataset_id": "course_outcomes",
            "row_var": "study_method",
            "col_var": "exam_result",
            "options": {
                "chi_squared": True,
                "continuity_correction": True,
                "likelihood_ratio": True,
                "fisher_exact": True,
                "phi_cramers_v": True,
                "contingency_coefficient": True,
                "expected_counts": True,
                "row_percentages": True,
                "col_percentages": True,
                "total_percentages": True,
            },
        },
    )
    assert ok.status_code == 200
    body = ok.json()
    assert body["compute_ms"] < 150.0
    csv_path = DATA_DIR / "course_outcomes.csv"
    out_2x2 = _run_syntax(body["python_syntax"], csv_path)
    assert "Chi-squared: chi2=8.8645, df=1, p=0.00291" in out_2x2
    assert "Continuity correction: chi2=" in out_2x2
    assert "Likelihood ratio: G=9.2045, df=1, p=0.00241" in out_2x2
    assert "Fisher's exact test: p=0.00611" in out_2x2
    assert "Phi: 0.3844" in out_2x2
    assert "Cramer's V: 0.3844" in out_2x2
    assert "Contingency coefficient:" in out_2x2
    assert "exp=" in out_2x2 and "row=" in out_2x2 and "col=" in out_2x2 and "tot=" in out_2x2

    out_3x2 = _run_syntax(
        client.post(
            "/api/analyze/chi-square",
            json={
                "dataset_id": "course_outcomes",
                "row_var": "course_track",
                "col_var": "exam_result",
                "options": {
                    "chi_squared": True,
                    "continuity_correction": True,
                    "likelihood_ratio": True,
                    "fisher_exact": True,
                    "phi_cramers_v": True,
                },
            },
        ).json()["python_syntax"],
        csv_path,
    )
    assert "Chi-squared: chi2=2.6374, df=2, p=0.26749" in out_3x2
    assert "Continuity correction: available for 2x2 tables only" in out_3x2
    assert "Fisher's exact test: available for 2x2 tables only" in out_3x2
    assert "Cramer's V: 0.2097" in out_3x2
    assert "Phi:" not in out_3x2

    out_effect_only = _run_syntax(
        client.post(
            "/api/analyze/chi-square",
            json={
                "dataset_id": "course_outcomes",
                "row_var": "study_method",
                "col_var": "exam_result",
                "options": {"chi_squared": False, "phi_cramers_v": True},
            },
        ).json()["python_syntax"],
        csv_path,
    )
    assert "Chi-squared:" not in out_effect_only
    assert "Phi: 0.3844" in out_effect_only
    assert "Cramer's V: 0.3844" in out_effect_only

    assert client.post(
        "/api/analyze/chi-square",
        json={"dataset_id": "missing", "row_var": "study_method", "col_var": "exam_result"},
    ).status_code == 404
    for bad in (
        {"dataset_id": "course_outcomes", "row_var": "study_method", "col_var": "study_method"},
        {"dataset_id": "course_outcomes", "row_var": "nope", "col_var": "exam_result"},
        {"dataset_id": "course_outcomes", "row_var": "study_method", "col_var": "nope"},
        {"dataset_id": "course_outcomes", "row_var": "student_id", "col_var": "exam_result"},
        {
            "dataset_id": "course_outcomes",
            "row_var": "study_method",
            "col_var": "exam_result",
            "extra": True,
        },
    ):
        assert client.post("/api/analyze/chi-square", json=bad).status_code == 422

    with pytest.raises(ValidationError):
        ChiSquareRequest(
            dataset_id="course_outcomes", row_var="study_method", col_var="exam_result", bogus=1
        )
    assert client.post(
        "/api/analyze/chi-square",
        json={"dataset_id": "study_scores", "row_var": "study_method", "col_var": "exam_score"},
    ).status_code == 422

    one_level_csv = "a,b\nX,1\nX,2\n"
    with pytest.raises(ValueError, match="at least 2 distinct values"):
        _run_csv(one_level_csv, row_var="a", col_var="b")
    with pytest.raises(ValueError, match="valid non-missing"):
        _run_csv("a,b\nNA,1\n,2\n", row_var="a", col_var="b")

    renamed_csv = (
        "Old Group,Outcome Code\n"
        "-0.0,1.0\n0,2.0\n0,2.0\n0,2.0\n0,2.0\n"
        "1.0,1.0\n1,1.0\n1,1.0\n1,1.0\n1,2.0\n"
    )
    reg = DatasetRegistry(builtin_data_dir=tmp_path / "empty")
    up = reg.register_upload("renamed.csv", renamed_csv.encode())
    reg.update_variable(up.summary.id, "Old Group", VariableUpdateRequest(name="grp"))
    rec = reg.get(up.summary.id)
    assert rec is not None
    renamed_res = SciPyStatsEngine().run_chi_square(
        rec, ChiSquareRequest(dataset_id=up.summary.id, row_var="grp", col_var="Outcome Code")
    )
    renamed_path = tmp_path / "renamed.csv"
    renamed_path.write_text(renamed_csv, encoding="utf-8")
    out_renamed = _run_syntax(renamed_res.python_syntax, renamed_path)
    assert "Contingency Tables: grp x Outcome Code (N=10)" in out_renamed
    assert "Cochran check:" in out_renamed
    assert f"chi2={renamed_res.tests[0].statistic:.4f}" in out_renamed


_CHI_CELL_LBL = "for Spaced and Pass"
CHI_SQUARE_TARGETS = [
    ("chi_square.option.chi_squared", "option_control", "Pearson chi-square", True, False),
    (
        "chi_square.option.continuity_correction",
        "option_control",
        "Continuity correction",
        True,
        False,
    ),
    ("chi_square.option.likelihood_ratio", "option_control", "Likelihood ratio", True, False),
    ("chi_square.option.fisher_exact", "option_control", "Fisher's exact test", True, False),
    ("chi_square.option.phi_cramers_v", "option_control", "Phi and Cramér's V", True, False),
    (
        "chi_square.option.contingency_coefficient",
        "option_control",
        "Contingency coefficient",
        True,
        False,
    ),
    ("chi_square.option.expected_counts", "option_control", "Expected counts", True, False),
    ("chi_square.option.row_percentages", "option_control", "% within row", True, False),
    ("chi_square.option.col_percentages", "option_control", "% within column", True, False),
    ("chi_square.option.total_percentages", "option_control", "% within total", True, False),
    ("chi_square.option.bar_plot", "option_control", "Bar plot", True, False),
    ("chi_square.option.bar_plot_mode", "option_control", "Bar values", "counts", False),
    ("chi_square.option.bar_plot_layout", "option_control", "Layout", "grouped", False),
    ("chi_square.control.rows", "option_control", "Rows", "study_method", False),
    ("chi_square.control.columns", "option_control", "Columns", "exam_result", False),
    ("chi_square.control.swap", "option_control", "Swap rows and columns", None, False),
    ("chi_square.results.observed", "table_cell", f"Observed {_CHI_CELL_LBL}", 20, True),
    ("chi_square.results.expected", "table_cell", f"Expected {_CHI_CELL_LBL}", 14.0, True),
    ("chi_square.results.row_percent", "table_cell", f"% within row {_CHI_CELL_LBL}", 66.7, True),
    (
        "chi_square.results.col_percent",
        "table_cell",
        f"% within column {_CHI_CELL_LBL}",
        71.4,
        True,
    ),
    (
        "chi_square.results.total_percent",
        "table_cell",
        f"% within total {_CHI_CELL_LBL}",
        33.3,
        True,
    ),
    ("chi_square.results.total", "table_cell", "Grand total", 60, False),
    ("chi_square.tests.pearson", "table_cell", "Pearson chi-square statistic", 8.864, False),
    ("chi_square.tests.continuity_correction", "table_cell", "Continuity statistic", 7.5, False),
    ("chi_square.tests.likelihood_ratio", "table_cell", "Likelihood ratio statistic", 9.1, False),
    ("chi_square.tests.fisher_exact", "table_cell", "Fisher's exact test", None, False),
    ("chi_square.tests.df", "table_cell", "Pearson chi-square df", 1, False),
    ("chi_square.tests.pearson.p", "table_cell", "Pearson chi-square p-value", 0.0029, False),
    (
        "chi_square.tests.continuity_correction.p",
        "table_cell",
        "Continuity p-value",
        0.0062,
        False,
    ),
    (
        "chi_square.tests.likelihood_ratio.p",
        "table_cell",
        "Likelihood ratio p-value",
        0.0025,
        False,
    ),
    ("chi_square.tests.fisher_exact.p", "table_cell", "Fisher's exact p-value", 0.0021, False),
    ("chi_square.nominal.phi", "table_cell", "Phi value", 0.3844, False),
    ("chi_square.nominal.cramers_v", "table_cell", "Cramér's V value", 0.3844, False),
    (
        "chi_square.nominal.contingency_coefficient",
        "table_cell",
        "Contingency coefficient value",
        0.3588,
        False,
    ),
    ("chi_square.plot.barplot", "plot_region", "Bar Plot (Counts)", "counts:grouped", False),
    ("chi_square.plot.bar", "plot_region", f"Bar {_CHI_CELL_LBL}", 20, True),
    ("chi_square.diagnostics.cochran", "diagnostic_badge", "Cochran check note", False, False),
]

FORBIDDEN_CHI_ELI5 = [
    re.compile(p, re.IGNORECASE)
    for p in (
        r"\bsd\b", r"\bdf\b", r"n equals", r"p equals", r"p\s*<", r"p-value", r"t-test",
        r"student's", r"welch's", r"levene", r"shapiro", r"cohen", r"variance",
        r"standard deviation", r"degrees of freedom", r"distribution", r"statistically significant",
        r"anova", r"\bf-test", r"median", r"quartile", r"whisker", r"boxplot", r"pooled",
        r"residual", r"heteroscedasticity", r"homoscedasticity", r"type i error", r"satterthwaite",
        r"confidence interval", r"chi-square", r"chi squared", r"χ²", r"yates",
        r"continuity correction", r"likelihood ratio", r"g-test", r"fisher", r"cochran",
        r"cramer", r"cramér", r"\bphi\b", r"contingency", r"asymptotic", r"hypergeometric",
        r"marginal", r"independence", r"expected frequency", r"observed frequency",
        r"null hypothesis",
    )
]


def _chi_payload(
    target_id: str,
    kind: str,
    label: str,
    value: object,
    cell: bool,
    *,
    test_key: str = "pearson",
    cochran_violated: bool = False,
    n_rows: int = 2,
    n_cols: int = 2,
    fisher_p: float | None = 0.0021,
    chi_p: float | None = 0.0029,
    chi_stat: float | None = 8.8645,
    chi_df: int | None = 1,
    phi: float | None = 0.3844,
    observed: int | None = 20,
    **overrides: object,
) -> ExplainContextPayload:
    parts = target_id.split(".")
    resolved_key = (
        parts[2] if target_id.startswith("chi_square.tests.") and parts[2] != "df" else test_key
    )
    rec = "fisher_exact" if cochran_violated and n_rows == 2 and n_cols == 2 else (
        None if cochran_violated else "pearson_chi2"
    )
    diag = {
        "chi_min_expected": 2.5 if cochran_violated else 14.0,
        "chi_cells_below_5": 2 if cochran_violated else 0,
        "chi_total_cells": n_rows * n_cols,
        "chi_cochran_violated": cochran_violated,
        "recommended_test": rec,
    }
    return ExplainContextPayload.model_validate({
        "request_id": "chi-1",
        "mode": "spoken_concise",
        "user_level": "beginner",
        "dataset_loaded": True,
        "analysis": {
            "test_id": "chi_square",
            "dependent_var": "study_method",
            "grouping_var": "exam_result",
            "group_order": ["Spaced", "Crammed"],
            "n_used": 60,
            "n_missing": 0,
            "groups": [],
            "options_enabled": ["chi_squared", "phi_cramers_v", "bar_plot"],
        },
        "diagnostics": diag,
        "results_summary": {
            "chi_test_key": resolved_key,
            "chi_stat": None if resolved_key == "fisher_exact" else chi_stat,
            "chi_df": None if resolved_key == "fisher_exact" else chi_df,
            "chi_p": fisher_p if resolved_key == "fisher_exact" else chi_p,
            "chi_fisher_p": fisher_p,
            "chi_phi": phi,
            "chi_cramers_v": 0.3844,
            "chi_contingency_c": 0.3588,
            "chi_n_rows": n_rows,
            "chi_n_cols": n_cols,
            "chi_cell_row": "Spaced" if cell else None,
            "chi_cell_col": "Pass" if cell else None,
            "chi_cell_observed": observed if cell else None,
            "chi_cell_expected": 14.0 if cell and observed is not None else None,
            "chi_cell_row_pct": 66.7 if cell and observed is not None else None,
            "chi_cell_col_pct": 71.4 if cell and observed is not None else None,
            "chi_cell_total_pct": 33.3 if cell and observed is not None else None,
            "chi_bar_mode": "counts",
            "chi_bar_layout": "grouped",
        },
        "target": {
            "id": target_id,
            "kind": kind,
            "label": label,
            "value": value,
            "parent_component": "Contingency Tables",
        },
        **overrides,
    })


def test_chi_square_explain_targets_eli5_depths_cochran_and_privacy() -> None:
    assert len(CHI_SQUARE_TARGETS) == 37
    base_opt = _chi_payload(
        "chi_square.option.chi_squared", "option_control", "Pearson", True, False
    )
    with pytest.raises(ValidationError):
        ExplainContextPayload.model_validate(
            {**base_opt.model_dump(), "raw_rows": [["Spaced", "Pass"]]}
        )
    for bad_obs in (0, 1):
        bad_cell = base_opt.model_dump()
        bad_cell["results_summary"]["chi_cell_observed"] = bad_obs
        with pytest.raises(ValidationError):
            ExplainContextPayload.model_validate(bad_cell)

    seen_eli5: set[str] = set()
    shapes = [
        ("eli5", "confused", "simpler", 2),
        ("plain", "partial", "simpler", 1),
        ("bridge", "partial", "none", 0),
        ("standard", "initial", "none", 0),
        ("technical", "understand", "technical", 1),
    ]
    for target_id, kind, label, value, cell in CHI_SQUARE_TARGETS:
        key = _resolve_key(target_id)
        assert key is not None and key in _CONCEPTS, target_id
        texts: dict[str, str] = {}
        for name, tier, direction, step in shapes:
            txt = build_context_aware_fallback(
                _chi_payload(
                    target_id, kind, label, value, cell,
                    comprehension_tier=tier, refinement_direction=direction, revision_step=step,
                )
            )
            assert txt and "None" not in txt, (target_id, name, txt)
            for bad in ("t-test", "Levene", "ANOVA", "Cohen's d", "Shapiro"):
                assert bad.lower() not in txt.lower(), (target_id, name, txt)
            texts[name] = txt
        assert len(set(texts.values())) == 5, (target_id, texts)

        for step in (0, 1):
            eli5 = build_context_aware_fallback(
                _chi_payload(
                    target_id, kind, label, value, cell,
                    comprehension_tier="confused",
                    refinement_direction="simpler",
                    revision_step=step,
                )
            )
            assert len(eli5.split()) <= 45, (target_id, step, eli5)
            for pattern in FORBIDDEN_CHI_ELI5:
                assert pattern.search(eli5) is None, (target_id, pattern.pattern, eli5)
            seen_eli5.add(eli5)
    assert len(seen_eli5) >= 34

    generic_txt = build_context_aware_fallback(
        _chi_payload("ui.text.contingency_tables", "ui_text", "Contingency Tables", None, False)
    )
    assert "Contingency Tables" in generic_txt

    obs_txt = build_context_aware_fallback(
        _chi_payload(
            "chi_square.results.observed", "table_cell", f"Observed {_CHI_CELL_LBL}", 20, True
        )
    )
    assert "Spaced / Pass" in obs_txt and "observed = 20" in obs_txt
    assert "14.0" in obs_txt and "above expectation" in obs_txt

    bar_pct_txt = build_context_aware_fallback(
        _chi_payload("chi_square.plot.bar", "plot_region", f"Bar {_CHI_CELL_LBL}", 66.7, True)
    )
    assert "66.7% within row" in bar_pct_txt and "Spaced / Pass" in bar_pct_txt

    sparse_txt = build_context_aware_fallback(
        _chi_payload(
            "chi_square.results.observed",
            "table_cell",
            f"Observed {_CHI_CELL_LBL}",
            None,
            True,
            observed=None,
        )
    )
    assert "withheld" in sparse_txt and "None" not in sparse_txt

    cochran_2x2_fisher = build_context_aware_fallback(
        _chi_payload(
            "chi_square.tests.pearson.p",
            "table_cell",
            "Pearson p",
            0.04,
            False,
            cochran_violated=True,
            fisher_p=0.062,
        )
    )
    assert "Cochran's rule failed" in cochran_2x2_fisher
    assert "Fisher's exact test" in cochran_2x2_fisher and "0.062" in cochran_2x2_fisher

    cochran_2x2_no_fisher = build_context_aware_fallback(
        _chi_payload(
            "chi_square.tests.pearson",
            "table_cell",
            "Pearson",
            4.1,
            False,
            cochran_violated=True,
            fisher_p=None,
        )
    )
    assert "Enable Fisher's exact test" in cochran_2x2_no_fisher

    cochran_3x2 = build_context_aware_fallback(
        _chi_payload(
            "chi_square.tests.pearson",
            "table_cell",
            "Pearson",
            5.2,
            False,
            cochran_violated=True,
            n_rows=3,
            n_cols=2,
            fisher_p=None,
        )
    )
    assert "Asymptotic chi-square approximation may be unreliable" in cochran_3x2

    passed_cochran = build_context_aware_fallback(
        _chi_payload(
            "chi_square.diagnostics.cochran",
            "diagnostic_badge",
            "Cochran",
            False,
            False,
            cochran_violated=False,
        )
    )
    assert "Cochran's rule passed" in passed_cochran and "14.00" in passed_cochran

    unavail_phi = build_context_aware_fallback(
        _chi_payload(
            "chi_square.nominal.phi", "table_cell", "Phi", None, False, n_rows=3, n_cols=2, phi=None
        )
    )
    assert "2x2" in unavail_phi and "None" not in unavail_phi

    unavail_fisher = build_context_aware_fallback(
        _chi_payload(
            "chi_square.tests.fisher_exact",
            "table_cell",
            "Fisher's exact",
            None,
            False,
            n_rows=3,
            n_cols=2,
            fisher_p=None,
        )
    )
    assert "applies only to 2x2 tables" in unavail_fisher and "None" not in unavail_fisher

    no_tests = build_context_aware_fallback(
        _chi_payload(
            "chi_square.results.total",
            "table_cell",
            "Grand total",
            60,
            False,
            chi_stat=None,
            chi_p=None,
            chi_df=None,
            fisher_p=None,
        )
    )
    assert "No chi-square hypothesis test is currently enabled" in no_tests
    assert "None" not in no_tests

    tiny_p = build_context_aware_fallback(
        _chi_payload(
            "chi_square.tests.pearson.p", "table_cell", "Pearson p", 0.0001, False, chi_p=0.0001
        )
    )
    assert "p < .001" in tiny_p
    spoken_tiny_p = sanitize_for_speech(tiny_p)
    assert "p less than 0.001" in spoken_tiny_p and "p equals less than" not in spoken_tiny_p

    prompt_payload = _chi_payload(
        "chi_square.tests.pearson.p",
        "table_cell",
        "Pearson p",
        0.04,
        False,
        cochran_violated=True,
        comprehension_tier="understand",
        refinement_direction="technical",
        revision_step=1,
    )
    assert prompt_payload.diagnostics is not None
    prompt_with_norm = prompt_payload.model_copy(
        update={
            "diagnostics": prompt_payload.diagnostics.model_copy(
                update={"shapiro_p_min": 0.01, "normality_violated": True}
            )
        }
    )
    sys_prompt, user_prompt = build_explain_prompts(prompt_with_norm)
    assert "CONTINGENCY TABLES CONTEXT" in sys_prompt
    assert "ACTIVE COCHRAN ALERT" in sys_prompt and "Fisher's exact test" in sys_prompt
    assert "marginal expected counts" in sys_prompt.lower()
    assert "Mann-Whitney" not in sys_prompt and "Welch-Satterthwaite" not in sys_prompt
    assert "raw_rows" not in json.dumps(prompt_payload.model_dump())
    assert "chi_fisher_p" in user_prompt


def test_syntax_explain_fallback_dispatch_includes_chi_square() -> None:
    shapes = (("partial", "none", 0), ("initial", "none", 0), ("understand", "technical", 1))
    for target_id in ("syntax.code", "syntax.preview"):
        for tier, direction, step in shapes:
            payload = ExplainContextPayload.model_validate({
                "request_id": "syn-chi",
                "mode": "spoken_concise",
                "user_level": "beginner",
                "comprehension_tier": tier,
                "refinement_direction": direction,
                "revision_step": step,
                "dataset_loaded": True,
                "analysis": {
                    "test_id": "chi_square",
                    "dependent_var": "study_method",
                    "grouping_var": "exam_result",
                    "group_order": ["Spaced", "Crammed"],
                    "n_used": 60,
                    "n_missing": 0,
                    "groups": [],
                    "options_enabled": ["chi_squared"],
                },
                "target": {
                    "id": target_id,
                    "kind": "option_control",
                    "label": "Syntax Preview",
                    "parent_component": "Results Document",
                },
            })
            txt = build_context_aware_fallback(payload)
            assert "Independent Samples t-test" not in txt
            assert "by  using" not in txt
            if tier != "partial":
                assert "Contingency Tables chi-square test" in txt


def test_chi_square_ws_explain_end_to_end(tmp_path: Path) -> None:
    app = create_app(
        settings_store=SettingsStore(path=tmp_path / "settings.json"),
        concept_cache=StaticConceptCache(path=tmp_path / "cache.db"),
    )
    client = TestClient(app)
    cases = (
        (
            "chi_square.results.observed",
            "table_cell",
            f"Observed {_CHI_CELL_LBL}",
            20,
            True,
            False,
            "Spaced / Pass",
        ),
        (
            "chi_square.plot.bar",
            "plot_region",
            f"Bar {_CHI_CELL_LBL}",
            20,
            True,
            False,
            "Spaced / Pass",
        ),
        (
            "chi_square.tests.pearson.p",
            "table_cell",
            "Pearson p",
            0.04,
            False,
            True,
            "Fisher's exact test",
        ),
    )
    for target_id, kind, label, value, cell, cochran, expected in cases:
        payload = _chi_payload(
            target_id,
            kind,
            label,
            value,
            cell,
            cochran_violated=cochran,
            request_id=f"ws-{target_id}",
        )
        with client.websocket_connect("/ws/explain") as ws:
            ws.send_json({"type": "explain_request", "payload": payload.model_dump(mode="json")})
            while True:
                ev = ws.receive_json()
                if ev["type"] == "done":
                    assert ev["source"] == "local_context_fallback"
                    assert expected in ev["full_text"]
                    break
                assert ev["type"] != "error" or ev["code"] == "llm_not_configured"
