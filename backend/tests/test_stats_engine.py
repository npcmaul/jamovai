"""Unit tests for SciPyStatsEngine and study_scores.csv statistical invariants."""

from __future__ import annotations

import math

import numpy as np
import pytest
from scipy import stats as scipy_stats

from app.schemas.stats import IndependentTTestOptions, IndependentTTestRequest
from app.stats.datasets import DatasetRegistry, parse_csv_bytes
from app.stats.engine import SciPyStatsEngine


def test_study_scores_deterministic_properties() -> None:
    registry = DatasetRegistry()
    dataset = registry.get("study_scores")
    assert dataset is not None
    assert dataset.summary.row_count == 48

    engine = SciPyStatsEngine()
    res = engine.run_independent_ttest(
        dataset,
        IndependentTTestRequest(
            dataset_id="study_scores",
            dependent_var="exam_score",
            grouping_var="study_method",
        ),
    )

    assert res.analysis.n_total == 48
    assert res.analysis.n_used == 48
    assert res.analysis.n_missing == 0
    assert res.analysis.group_order == ["Crammed", "Spaced"]

    # Hard statistical properties required by Slice 1.1 spec
    assert res.assumptions.levene is not None
    assert res.assumptions.levene.center == "mean"
    assert res.assumptions.levene.p_value < 0.05
    assert res.assumptions.levene.violated is True
    assert res.diagnostics.equal_variance_violated is True
    assert res.diagnostics.recommended_test == "welch"

    rows_by_key = {row.test_key: row for row in res.ttest_rows}
    assert "student" in rows_by_key
    assert "welch" in rows_by_key

    student = rows_by_key["student"]
    welch = rows_by_key["welch"]
    assert student.df == pytest.approx(46.0)
    assert student.p_value < 0.05
    assert welch.df < 46.0
    assert welch.p_value < 0.05
    assert student.cohens_d is not None
    assert abs(student.cohens_d) > 0.5

    assert res.assumptions.shapiro_wilk is not None
    assert res.assumptions.shapiro_wilk.residuals_p_value > 0.05
    for grp in res.assumptions.shapiro_wilk.groups:
        assert grp.p_value > 0.05
        assert grp.violated is False
    assert res.diagnostics.normality_violated is False
    assert res.compute_ms < 150.0


def test_analytical_math_verification_on_known_fixture() -> None:
    # Group A: [10, 12, 14, 16, 18] -> n1=5, mean1=14, var1=10
    # Group B: [20, 24, 28, 32, 36, 40] -> n2=6, mean2=30, var2=56
    csv_text = (
        "grp,score\n"
        "A,10\nA,12\nA,14\nA,16\nA,18\n"
        "B,20\nB,24\nB,28\nB,32\nB,36\nB,40\n"
    )
    dataset = parse_csv_bytes(csv_text.encode("utf-8"), dataset_id="known", name="known.csv")
    engine = SciPyStatsEngine()
    res = engine.run_independent_ttest(
        dataset,
        IndependentTTestRequest(
            dataset_id="known",
            dependent_var="score",
            grouping_var="grp",
        ),
    )

    g1 = np.array([10.0, 12.0, 14.0, 16.0, 18.0])
    g2 = np.array([20.0, 24.0, 28.0, 32.0, 36.0, 40.0])
    n1, n2 = 5, 6
    var1, var2 = 10.0, 56.0
    mean_diff = 14.0 - 30.0  # -16.0
    df_pooled = n1 + n2 - 2  # 9
    s_pooled = math.sqrt(((n1 - 1) * var1 + (n2 - 1) * var2) / df_pooled)
    se_student = s_pooled * math.sqrt(1.0 / n1 + 1.0 / n2)
    t_student_expected = mean_diff / se_student
    p_student_expected = float(2.0 * scipy_stats.t.sf(abs(t_student_expected), df_pooled))
    cohens_d_expected = mean_diff / s_pooled
    t_crit_student = float(scipy_stats.t.ppf(0.975, df_pooled))

    v1, v2 = var1 / n1, var2 / n2  # 2.0, 56/6
    se_welch = math.sqrt(v1 + v2)
    t_welch_expected = mean_diff / se_welch
    df_welch_expected = ((v1 + v2) ** 2) / ((v1**2) / (n1 - 1) + (v2**2) / (n2 - 1))
    p_welch_expected = float(2.0 * scipy_stats.t.sf(abs(t_welch_expected), df_welch_expected))
    t_crit_welch = float(scipy_stats.t.ppf(0.975, df_welch_expected))

    lev_expected = scipy_stats.levene(g1, g2, center="mean")
    sh_a = scipy_stats.shapiro(g1)
    sh_b = scipy_stats.shapiro(g2)
    sh_res = scipy_stats.shapiro(np.concatenate([g1 - 14.0, g2 - 30.0]))

    rows_by_key = {row.test_key: row for row in res.ttest_rows}
    student = rows_by_key["student"]
    welch = rows_by_key["welch"]

    assert student.statistic == pytest.approx(t_student_expected, rel=1e-9)
    assert student.df == pytest.approx(9.0)
    assert student.p_value == pytest.approx(p_student_expected, rel=1e-9)
    assert student.mean_diff == pytest.approx(-16.0)
    assert student.se_diff == pytest.approx(se_student, rel=1e-9)
    assert student.ci_low == pytest.approx(mean_diff - t_crit_student * se_student, rel=1e-9)
    assert student.ci_high == pytest.approx(mean_diff + t_crit_student * se_student, rel=1e-9)
    assert student.cohens_d == pytest.approx(cohens_d_expected, rel=1e-9)

    assert welch.statistic == pytest.approx(t_welch_expected, rel=1e-9)
    assert welch.df == pytest.approx(df_welch_expected, rel=1e-9)
    assert welch.p_value == pytest.approx(p_welch_expected, rel=1e-9)
    assert welch.se_diff == pytest.approx(se_welch, rel=1e-9)
    assert welch.ci_low == pytest.approx(mean_diff - t_crit_welch * se_welch, rel=1e-9)
    assert welch.ci_high == pytest.approx(mean_diff + t_crit_welch * se_welch, rel=1e-9)

    assert res.assumptions.levene is not None
    assert res.assumptions.levene.statistic == pytest.approx(
        float(lev_expected.statistic), rel=1e-9
    )
    assert res.assumptions.levene.p_value == pytest.approx(float(lev_expected.pvalue), rel=1e-9)
    assert res.assumptions.levene.df1 == 1
    assert res.assumptions.levene.df2 == 9

    assert res.assumptions.shapiro_wilk is not None
    assert res.assumptions.shapiro_wilk.residuals_statistic == pytest.approx(
        float(sh_res.statistic), rel=1e-9
    )
    assert res.assumptions.shapiro_wilk.groups[0].statistic == pytest.approx(
        float(sh_a.statistic), rel=1e-9
    )
    assert res.assumptions.shapiro_wilk.groups[1].statistic == pytest.approx(
        float(sh_b.statistic), rel=1e-9
    )

    desc_by_name = {d.name: d for d in res.descriptives}
    assert desc_by_name["A"].mean == pytest.approx(14.0)
    assert desc_by_name["A"].sd == pytest.approx(math.sqrt(10.0), rel=1e-9)
    assert desc_by_name["A"].median == pytest.approx(14.0)
    assert desc_by_name["B"].mean == pytest.approx(30.0)
    assert desc_by_name["B"].sd == pytest.approx(math.sqrt(56.0), rel=1e-9)


def test_options_disable_sections_truthfully() -> None:
    registry = DatasetRegistry()
    dataset = registry.get("study_scores")
    assert dataset is not None

    engine = SciPyStatsEngine()
    res = engine.run_independent_ttest(
        dataset,
        IndependentTTestRequest(
            dataset_id="study_scores",
            dependent_var="exam_score",
            grouping_var="study_method",
            options=IndependentTTestOptions(
                student_t=False,
                welch_t=True,
                levene=False,
                shapiro_wilk=False,
                cohens_d=False,
                boxplot=True,
            ),
        ),
    )

    assert [row.test_key for row in res.ttest_rows] == ["welch"]
    assert res.ttest_rows[0].cohens_d is None
    assert res.assumptions.levene is None
    assert res.assumptions.shapiro_wilk is None
    assert res.diagnostics.levene_p is None
    assert res.diagnostics.equal_variance_violated is None
    assert res.diagnostics.shapiro_p_min is None
    assert res.diagnostics.normality_violated is None
    assert res.diagnostics.recommended_test is None


def test_missing_values_listwise_and_validation_errors() -> None:
    csv_text = (
        "grp,score\n"
        "G1,10\nG1,11\nG1,12\nG1,NaN\nG1,\n"
        "G2,20\nG2,22\nG2,24\n,25\n"
    )
    dataset = parse_csv_bytes(csv_text.encode("utf-8"), dataset_id="missing", name="missing.csv")
    engine = SciPyStatsEngine()
    res = engine.run_independent_ttest(
        dataset,
        IndependentTTestRequest(
            dataset_id="missing",
            dependent_var="score",
            grouping_var="grp",
        ),
    )
    assert res.analysis.n_total == 9
    assert res.analysis.n_used == 6
    assert res.analysis.n_missing == 3

    # 3-level grouping variable should raise ValueError
    three_groups = parse_csv_bytes(
        b"grp,score\nA,1\nA,2\nA,3\nB,4\nB,5\nB,6\nC,7\nC,8\nC,9\n",
        dataset_id="three",
        name="three.csv",
    )
    with pytest.raises(ValueError, match="exactly 2"):
        engine.run_independent_ttest(
            three_groups,
            IndependentTTestRequest(
                dataset_id="three",
                dependent_var="score",
                grouping_var="grp",
            ),
        )

    # Fewer than 3 valid values per group should raise ValueError
    too_small = parse_csv_bytes(
        b"grp,score\nA,1\nA,2\nB,4\nB,5\nB,6\n",
        dataset_id="small",
        name="small.csv",
    )
    with pytest.raises(ValueError, match="at least 3"):
        engine.run_independent_ttest(
            too_small,
            IndependentTTestRequest(
                dataset_id="small",
                dependent_var="score",
                grouping_var="grp",
            ),
        )
