"""Tests for Slice 1.4 boxplot_groups geometry and runnable Python syntax generation."""

from __future__ import annotations

import subprocess
import sys

import pytest

from app.config import DATA_DIR
from app.schemas.stats import IndependentTTestOptions, IndependentTTestRequest
from app.stats.datasets import DatasetRegistry, parse_csv_bytes
from app.stats.engine import SciPyStatsEngine
from app.stats.syntax import generate_independent_ttest_syntax


def test_boxplot_groups_toggle_and_outlier_detection() -> None:
    registry = DatasetRegistry()
    study = registry.get("study_scores")
    assert study is not None
    engine = SciPyStatsEngine()

    res_off = engine.run_independent_ttest(
        study,
        IndependentTTestRequest(
            dataset_id="study_scores",
            dependent_var="exam_score",
            grouping_var="study_method",
            options=IndependentTTestOptions(boxplot=False),
        ),
    )
    assert res_off.boxplot_groups is None
    assert "scipy" in res_off.python_syntax

    res_on = engine.run_independent_ttest(
        study,
        IndependentTTestRequest(
            dataset_id="study_scores",
            dependent_var="exam_score",
            grouping_var="study_method",
            options=IndependentTTestOptions(boxplot=True),
        ),
    )
    assert res_on.boxplot_groups is not None
    assert len(res_on.boxplot_groups) == 2
    by_name = {g.name: g for g in res_on.boxplot_groups}
    assert by_name["Crammed"].n == 24
    assert by_name["Spaced"].n == 24
    assert by_name["Crammed"].q1 < by_name["Crammed"].median < by_name["Crammed"].q3
    assert by_name["Spaced"].q1 < by_name["Spaced"].median < by_name["Spaced"].q3
    assert res_on.compute_ms < 150.0

    # Synthetic fixture with clear low and high outliers
    csv_outliers = (
        "grp,val\n"
        "A,10\nA,11\nA,12\nA,12\nA,13\nA,14\nA,40\n"
        "B,-20\nB,20\nB,21\nB,22\nB,22\nB,23\nB,24\n"
    )
    ds_out = parse_csv_bytes(csv_outliers.encode("utf-8"), dataset_id="out", name="out.csv")
    res_out = engine.run_independent_ttest(
        ds_out,
        IndependentTTestRequest(
            dataset_id="out",
            dependent_var="val",
            grouping_var="grp",
            options=IndependentTTestOptions(boxplot=True),
        ),
    )
    assert res_out.boxplot_groups is not None
    out_by_name = {g.name: g for g in res_out.boxplot_groups}
    assert out_by_name["A"].outliers == [pytest.approx(40.0)]
    assert out_by_name["A"].whisker_high == pytest.approx(14.0)
    assert out_by_name["B"].outliers == [pytest.approx(-20.0)]
    assert out_by_name["B"].whisker_low == pytest.approx(20.0)


def test_syntax_generator_toggles_and_safe_escaping() -> None:
    minimal = generate_independent_ttest_syntax(
        dataset_name="weird'file\"name\n;rm.csv",
        dependent_var="score 'A' (mg/dL)",
        grouping_var='group "B"\n',
        group_order=["G'1", 'G"2'],
        options=IndependentTTestOptions(
            student_t=True,
            welch_t=False,
            levene=False,
            shapiro_wilk=False,
            cohens_d=False,
            boxplot=False,
        ),
    )
    # Must compile cleanly with zero syntax errors despite hostile names
    compile(minimal, "<generated_minimal>", "exec")
    assert "equal_var=True" in minimal
    assert "equal_var=False" not in minimal
    assert "stats.levene" not in minimal
    assert "stats.shapiro" not in minimal
    assert "cohens_d" not in minimal
    assert "Boxplot" not in minimal


def test_generated_syntax_executes_against_study_scores_csv() -> None:
    registry = DatasetRegistry()
    study = registry.get("study_scores")
    assert study is not None
    engine = SciPyStatsEngine()

    res = engine.run_independent_ttest(
        study,
        IndependentTTestRequest(
            dataset_id="study_scores",
            dependent_var="exam_score",
            grouping_var="study_method",
            options=IndependentTTestOptions(
                student_t=True,
                welch_t=True,
                levene=True,
                shapiro_wilk=True,
                cohens_d=True,
                boxplot=True,
            ),
        ),
    )

    csv_path = DATA_DIR / "study_scores.csv"
    proc = subprocess.run(
        [sys.executable, "-c", res.python_syntax, str(csv_path)],
        capture_output=True,
        text=True,
        check=True,
        timeout=15,
    )
    out = proc.stdout
    assert "Student's t: t=-2.257, df=46, p=0.02883" in out
    assert "Welch's t: t=-2.257, df=33.83, p=0.03061" in out
    assert "Cohen's d: -0.651" in out
    assert "Levene (mean): F=7.633, df=(1, 46), p=0.00821" in out
    assert "Shapiro-Wilk residuals:" in out
    assert "Boxplot Crammed:" in out
    assert "Boxplot Spaced:" in out
