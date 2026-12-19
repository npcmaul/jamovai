from __future__ import annotations

import json
import math
import re
import subprocess
import sys
import warnings
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError
from scipy import stats as scipy_stats

from app.config import SettingsStore
from app.explain.cache import SEED_STATIC_CONCEPTS, StaticConceptCache
from app.explain.fallback import build_context_aware_fallback
from app.explain.prompts import build_explain_prompts
from app.main import create_app
from app.schemas.anova import (
    MAX_ANOVA_LEVELS,
    OneWayAnovaOptions,
    OneWayAnovaRequest,
)
from app.schemas.explain import ExplainContextPayload
from app.stats.datasets import parse_csv_bytes
from app.stats.engine import SciPyStatsEngine
from app.stats.syntax import generate_one_way_anova_syntax

CSV_TEXT = "grp,score\nA,10\nA,12\nA,14\nB,20\nB,26\nC,30\nC,33\nC,38\nC,41\n"

FORBIDDEN_ELI5 = [
    re.compile(pattern, re.IGNORECASE)
    for pattern in (
        r"\bsd\b",
        r"\bdf\b",
        r"n equals",
        r"p equals",
        r"p-value",
        r"anova",
        r"\bf-test",
        r"t-test",
        r"student's",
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

ANOVA_TARGET_IDS = [
    ("anova.results.fisher.f", "table_cell", "Fisher's F statistic", 28.966),
    ("anova.results.fisher.p", "table_cell", "Fisher's ANOVA p", 0.000826),
    ("anova.results.fisher.df1", "table_cell", "Between-groups degrees of freedom", 2.0),
    ("anova.results.fisher.df2", "table_cell", "Within-groups degrees of freedom", 6.0),
    ("anova.results.eta_sq", "table_cell", "Eta squared effect size", 0.906),
    ("anova.results.omega_sq", "table_cell", "Omega squared effect size", 0.861),
    ("anova.results.welch.f", "table_cell", "Welch's F statistic", 31.19),
    ("anova.results.welch.p", "table_cell", "Welch's ANOVA p", 0.017),
    ("anova.assumptions.levene", "table_cell", "Levene's equality of spreads", 0.116),
    ("anova.assumptions.shapiro", "table_cell", "Shapiro-Wilk normality", 0.808),
    ("anova.descriptives.mean", "table_cell", "Mean of score (A)", 12.0),
    ("anova.descriptives.sd", "table_cell", "SD of score (A)", 2.0),
    ("anova.descriptives.n", "table_cell", "N of score (A)", 3),
    ("anova.posthoc.tukey.p", "table_cell", "Tukey A - B p", 0.0567),
    ("anova.posthoc.games_howell.p", "table_cell", "Games-Howell A - B p", 0.211),
    ("anova.results.kruskal.h", "table_cell", "Kruskal-Wallis H statistic", 7.0),
    ("anova.results.kruskal.df", "table_cell", "Kruskal-Wallis degrees of freedom", 2.0),
    ("anova.results.kruskal.p", "table_cell", "Kruskal-Wallis p", 0.0302),
    ("anova.results.kruskal.epsilon_sq", "table_cell", "Epsilon squared effect size", 0.833),
    (
        "anova.assumptions.shapiro.badge",
        "diagnostic_badge",
        "Normality Violation Badge (Shapiro-Wilk)",
        0.004,
    ),
    ("anova.posthoc.dscf.p", "table_cell", "DSCF A - B p", 0.1932),
    ("anova.option.fisher", "option_control", "Fisher's F option", True),
    ("anova.option.welch", "option_control", "Welch's F option", True),
    ("anova.option.kruskal", "option_control", "Kruskal-Wallis option", True),
    ("anova.option.effect_size", "option_control", "Effect size option", True),
    ("anova.option.tukey", "option_control", "Tukey HSD option", True),
    ("anova.option.games_howell", "option_control", "Games-Howell option", True),
    ("anova.option.dscf", "option_control", "DSCF option", True),
    ("anova.option.levene", "option_control", "Levene option", True),
    ("anova.option.shapiro_wilk", "option_control", "Normality option", True),
    ("anova.option.boxplot", "option_control", "Boxplot option", True),
    ("anova.control.dependent", "option_control", "Dependent variable", None),
    ("anova.control.grouping", "option_control", "Grouping variable", None),
    ("anova.plot.boxplot", "plot_region", "Boxplot Spread (A)", 2.0),
    ("anova.plot.boxplot.median", "plot_region", "Boxplot Median (A)", 12.0),
]


def _record(csv_text: str = CSV_TEXT) -> Any:
    return parse_csv_bytes(csv_text.encode("utf-8"), dataset_id="synthetic", name="synthetic.csv")


def _run(**request_kwargs: Any) -> Any:
    request = OneWayAnovaRequest(dataset_id="synthetic", **request_kwargs)
    return SciPyStatsEngine().run_one_way_anova(_record(), request)


def _groups() -> dict[str, np.ndarray]:
    return {
        "A": np.asarray([10.0, 12.0, 14.0]),
        "B": np.asarray([20.0, 26.0]),
        "C": np.asarray([30.0, 33.0, 38.0, 41.0]),
    }


def _welch_reference(arrays: list[np.ndarray]) -> tuple[float, float, float]:
    k = len(arrays)
    ns = np.asarray([arr.size for arr in arrays], dtype=np.float64)
    means = np.asarray([arr.mean() for arr in arrays])
    variances = np.asarray([arr.var(ddof=1) for arr in arrays])
    weights = ns / variances
    weight_sum = weights.sum()
    weighted_mean = (weights * means).sum() / weight_sum
    lam = (((1.0 - weights / weight_sum) ** 2) / (ns - 1.0)).sum()
    f_stat = ((weights * (means - weighted_mean) ** 2).sum() / (k - 1)) / (
        1.0 + 2.0 * (k - 2) * lam / (k**2 - 1)
    )
    df2 = (k**2 - 1) / (3.0 * lam)
    return float(f_stat), float(df2), float(scipy_stats.f.sf(f_stat, k - 1, df2))


def _dscf_reference(
    left: np.ndarray, right: np.ndarray, k: int
) -> tuple[float, float]:
    ni, nj = int(left.size), int(right.size)
    ranks = scipy_stats.rankdata(np.concatenate([left, right]), method="average")
    u_values = np.array(
        [
            nj * ni + nj * (nj + 1) / 2.0 - float(ranks[ni:].sum()),
            nj * ni + ni * (ni + 1) / 2.0 - float(ranks[:ni].sum()),
        ]
    )
    u_min = float(np.min(u_values))
    rank_sum = float(ranks[:ni].sum())
    total = ni + nj
    counts = np.unique(ranks, return_counts=True)[1]
    ties = float(np.sum((counts**3 - counts) / 12.0))
    variance = (ni * nj / (total * (total - 1.0))) * (
        (total**3 - total) / 12.0 - ties
    )
    pstat = math.sqrt(2.0) * (u_min - ni * nj / 2.0) / math.sqrt(variance)
    p_val = float(
        scipy_stats.studentized_range.sf(abs(pstat), k, np.inf)
    )
    return rank_sum, min(1.0, p_val)


def test_one_way_anova_matches_scipy_and_reference_formulas() -> None:
    response = _run(
        dependent_var="score",
        grouping_var="grp",
        options=OneWayAnovaOptions(tukey=True, games_howell=True, boxplot=True),
    )
    arrays = list(_groups().values())
    k = len(arrays)
    n_total = sum(arr.size for arr in arrays)
    df1, df2 = k - 1, n_total - k
    grand_mean = float(np.concatenate(arrays).mean())
    ss_between = float(sum(arr.size * (arr.mean() - grand_mean) ** 2 for arr in arrays))
    ss_within = float(sum(((arr - arr.mean()) ** 2).sum() for arr in arrays))
    ss_total = ss_between + ss_within
    ms_within = ss_within / df2
    reference = scipy_stats.f_oneway(*arrays)

    assert response.analysis.test_id == "one_way_anova"
    assert response.analysis.group_order == ["A", "B", "C"]
    assert (response.analysis.n_total, response.analysis.n_used) == (9, 9)
    assert response.analysis.n_missing == 0

    fisher = next(row for row in response.anova_rows if row.test_key == "fisher")
    assert fisher.f == pytest.approx(float(reference.statistic))
    assert fisher.p_value == pytest.approx(float(reference.pvalue))
    assert (fisher.df1, fisher.df2) == (float(df1), float(df2))
    assert fisher.eta_sq == pytest.approx(ss_between / ss_total)
    assert fisher.omega_sq == pytest.approx(
        (ss_between - df1 * ms_within) / (ss_total + ms_within)
    )

    welch_f, welch_df2, welch_p = _welch_reference(arrays)
    welch = next(row for row in response.anova_rows if row.test_key == "welch")
    assert welch.f == pytest.approx(welch_f)
    assert welch.df2 == pytest.approx(welch_df2)
    assert welch.p_value == pytest.approx(welch_p)
    assert welch.eta_sq is None and welch.omega_sq is None

    levene = scipy_stats.levene(*arrays, center="mean")
    assert response.assumptions.levene is not None
    assert response.assumptions.levene.statistic == pytest.approx(float(levene.statistic))
    assert response.assumptions.levene.p_value == pytest.approx(float(levene.pvalue))
    assert response.assumptions.levene.violated is bool(levene.pvalue < 0.05)

    shapiro = scipy_stats.shapiro(np.concatenate([arr - arr.mean() for arr in arrays]))
    assert response.assumptions.shapiro_wilk is not None
    assert response.assumptions.shapiro_wilk.residuals_statistic == pytest.approx(
        float(shapiro.statistic)
    )
    assert response.assumptions.shapiro_wilk.residuals_p_value == pytest.approx(
        float(shapiro.pvalue)
    )

    by_name = {desc.name: desc for desc in response.descriptives}
    for name, arr in _groups().items():
        assert by_name[name].n == arr.size
        assert by_name[name].mean == pytest.approx(float(arr.mean()))
        assert by_name[name].sd == pytest.approx(float(arr.std(ddof=1)))
        assert by_name[name].median == pytest.approx(float(np.median(arr)))

    assert response.diagnostics.equal_variance_violated is False
    assert response.diagnostics.recommended_test == "fisher"
    assert response.diagnostics.normality_violated is False

    tukey_rows = [row for row in response.post_hoc if row.method == "tukey"]
    assert len(tukey_rows) == 3
    for row in tukey_rows:
        left = _groups()[row.group_a]
        right = _groups()[row.group_b]
        se = math.sqrt(ms_within * (1.0 / left.size + 1.0 / right.size))
        t_stat = float(left.mean() - right.mean()) / se
        assert row.se == pytest.approx(se)
        assert row.mean_diff == pytest.approx(float(left.mean() - right.mean()))
        assert row.t == pytest.approx(t_stat)
        assert row.p_value == pytest.approx(
            float(
                scipy_stats.studentized_range.sf(abs(t_stat) * math.sqrt(2.0), k, df2)
            )
        )

    games_howell_rows = [row for row in response.post_hoc if row.method == "games_howell"]
    assert len(games_howell_rows) == 3
    for row in games_howell_rows:
        left = _groups()[row.group_a]
        right = _groups()[row.group_b]
        va = float(left.var(ddof=1)) / left.size
        vb = float(right.var(ddof=1)) / right.size
        df = (va + vb) ** 2 / (va**2 / (left.size - 1) + vb**2 / (right.size - 1))
        assert row.df == pytest.approx(df)
        assert row.p_value == pytest.approx(
            float(scipy_stats.studentized_range.sf(abs(row.t) * math.sqrt(2.0), k, df))
        )

    assert response.boxplot_groups is not None
    assert [group.name for group in response.boxplot_groups] == ["A", "B", "C"]
    assert response.compute_ms < 150.0


def test_one_way_anova_kruskal_and_dscf_match_reference_formulas() -> None:
    response = _run(
        dependent_var="score",
        grouping_var="grp",
        options=OneWayAnovaOptions(kruskal=True, dscf=True),
    )
    arrays = list(_groups().values())
    k = len(arrays)
    n_total = sum(arr.size for arr in arrays)
    reference = scipy_stats.kruskal(*arrays)

    assert [row.test_key for row in response.anova_rows] == [
        "fisher",
        "welch",
        "kruskal",
    ]
    kruskal = next(row for row in response.anova_rows if row.test_key == "kruskal")
    assert kruskal.test_name == "Kruskal-Wallis"
    assert kruskal.h == pytest.approx(float(reference.statistic))
    assert kruskal.h == pytest.approx(7.0)
    assert kruskal.df == 2.0
    assert kruskal.p_value == pytest.approx(float(reference.pvalue))
    assert kruskal.p_value == pytest.approx(0.0301973834223185)
    assert kruskal.f is None and kruskal.df1 is None and kruskal.df2 is None
    assert kruskal.eta_sq is None and kruskal.omega_sq is None
    assert kruskal.epsilon_sq == pytest.approx((7.0 - (k - 1)) / (n_total - k))
    assert kruskal.epsilon_sq == pytest.approx(5.0 / 6.0)
    for row in response.anova_rows:
        if row.test_key != "kruskal":
            assert row.epsilon_sq is None and row.h is None and row.df is None

    dscf_rows = [row for row in response.post_hoc if row.method == "dscf"]
    assert [(row.group_a, row.group_b) for row in dscf_rows] == [
        ("A", "B"),
        ("A", "C"),
        ("B", "C"),
    ]
    for row in dscf_rows:
        w_ref, p_ref = _dscf_reference(
            _groups()[row.group_a], _groups()[row.group_b], k
        )
        assert row.w == pytest.approx(w_ref)
        assert row.p_value == pytest.approx(p_ref)
        assert (
            row.mean_diff is None
            and row.se is None
            and row.df is None
            and row.t is None
        )
    assert dscf_rows[0].w == pytest.approx(6.0)
    assert dscf_rows[0].p_value == pytest.approx(0.19322524421936293)
    assert dscf_rows[1].w == pytest.approx(6.0)
    assert dscf_rows[1].p_value == pytest.approx(0.08554257165495793)

    no_effect = _run(
        dependent_var="score",
        grouping_var="grp",
        options=OneWayAnovaOptions(
            kruskal=True, dscf=True, effect_size=False
        ),
    )
    kruskal_no_effect = next(
        row for row in no_effect.anova_rows if row.test_key == "kruskal"
    )
    assert kruskal_no_effect.epsilon_sq is None

    tied_csv = (
        "grp,score\n"
        "A,1\nA,1\nA,2\nA,3\n"
        "B,2\nB,2\nB,3\nB,4\n"
        "C,3\nC,4\nC,4\nC,5\n"
    )
    tied_record = parse_csv_bytes(tied_csv.encode(), dataset_id="tied", name="tied.csv")
    tied_kruskal = SciPyStatsEngine().run_one_way_anova(
        tied_record,
        OneWayAnovaRequest(
            dataset_id="tied",
            dependent_var="score",
            grouping_var="grp",
            options=OneWayAnovaOptions(
                fisher=False,
                welch=False,
                kruskal=True,
                dscf=True,
                levene=False,
                shapiro_wilk=False,
            ),
        ),
    )
    tied_arrays = {
        "A": np.array([1.0, 1.0, 2.0, 3.0]),
        "B": np.array([2.0, 2.0, 3.0, 4.0]),
        "C": np.array([3.0, 4.0, 4.0, 5.0]),
    }
    tied_ref = scipy_stats.kruskal(*tied_arrays.values())
    tied_row = next(
        row for row in tied_kruskal.anova_rows if row.test_key == "kruskal"
    )
    assert tied_row.h == pytest.approx(float(tied_ref.statistic))
    assert tied_row.p_value == pytest.approx(float(tied_ref.pvalue))
    assert tied_row.epsilon_sq == pytest.approx(
        max(0.0, (float(tied_ref.statistic) - 2.0) / (12 - 3))
    )
    assert len(tied_kruskal.post_hoc) == 3
    for row in tied_kruskal.post_hoc:
        w_ref, p_ref = _dscf_reference(
            tied_arrays[row.group_a], tied_arrays[row.group_b], 3
        )
        assert row.w == pytest.approx(w_ref)
        assert row.p_value == pytest.approx(p_ref)

    dscf_only = SciPyStatsEngine().run_one_way_anova(
        tied_record,
        OneWayAnovaRequest(
            dataset_id="tied",
            dependent_var="score",
            grouping_var="grp",
            options=OneWayAnovaOptions(
                fisher=False,
                welch=False,
                kruskal=False,
                dscf=True,
                effect_size=False,
                levene=False,
                shapiro_wilk=False,
            ),
        ),
    )
    assert dscf_only.anova_rows == []
    assert [row.method for row in dscf_only.post_hoc] == ["dscf"] * 3
    assert all(row.w is not None and row.w > 0.0 for row in dscf_only.post_hoc)


def test_one_way_anova_kruskal_dscf_flat_and_zero_variance_guards(
    tmp_path: Path,
) -> None:
    defaults = OneWayAnovaOptions()
    assert defaults.kruskal is False and defaults.dscf is False

    flat_csv = (
        "grp,score\n"
        "A,0.1\nA,0.1\nA,0.1\n"
        "B,0.1\nB,0.1\nB,0.1\n"
        "C,0.1\nC,0.1\nC,0.1\n"
    )
    flat_record = parse_csv_bytes(flat_csv.encode(), dataset_id="flat", name="flat.csv")
    with warnings.catch_warnings():
        warnings.simplefilter("error", RuntimeWarning)
        flat = SciPyStatsEngine().run_one_way_anova(
            flat_record,
            OneWayAnovaRequest(
                dataset_id="flat",
                dependent_var="score",
                grouping_var="grp",
                options=OneWayAnovaOptions(
                    kruskal=True, dscf=True, tukey=True, games_howell=True
                ),
            ),
        )
    flat_kruskal = next(
        row for row in flat.anova_rows if row.test_key == "kruskal"
    )
    assert flat_kruskal.h == 0.0
    assert flat_kruskal.df == 2.0
    assert flat_kruskal.p_value == 1.0
    assert flat_kruskal.epsilon_sq == 0.0
    flat_dscf = [row for row in flat.post_hoc if row.method == "dscf"]
    assert len(flat_dscf) == 3
    assert all(row.w == 10.5 and row.p_value == 1.0 for row in flat_dscf)

    flat_path = tmp_path / "flat.csv"
    flat_path.write_text(flat_csv, encoding="utf-8")
    flat_proc = subprocess.run(
        [sys.executable, "-W", "error", "-c", flat.python_syntax, str(flat_path)],
        capture_output=True,
        text=True,
        check=True,
        timeout=20,
    )
    assert "Kruskal-Wallis: H=0.000, df=2, p=1.00000" in flat_proc.stdout
    assert "epsilon squared: 0.000" in flat_proc.stdout
    assert flat_proc.stdout.count("DSCF ") == 3
    assert "DSCF A - B: W=10.500, p=1.00000" in flat_proc.stdout

    zero_csv = "g,v\nA,5\nA,5\nB,9\nB,12\nC,20\nC,24\n"
    zero_record = parse_csv_bytes(zero_csv.encode(), dataset_id="zv", name="zv.csv")
    with warnings.catch_warnings():
        warnings.simplefilter("error", RuntimeWarning)
        zero = SciPyStatsEngine().run_one_way_anova(
            zero_record,
            OneWayAnovaRequest(
                dataset_id="zv",
                dependent_var="v",
                grouping_var="g",
                options=OneWayAnovaOptions(kruskal=True, dscf=True),
            ),
        )
    assert [row.test_key for row in zero.anova_rows] == ["fisher", "kruskal"]
    zero_kruskal = zero.anova_rows[1]
    assert zero_kruskal.h is not None and math.isfinite(zero_kruskal.h)
    assert 0.0 <= zero_kruskal.p_value <= 1.0
    zero_dscf = [row for row in zero.post_hoc if row.method == "dscf"]
    assert len(zero_dscf) == 3
    assert all(row.w is not None and math.isfinite(row.w) for row in zero_dscf)

    zero_path = tmp_path / "zv.csv"
    zero_path.write_text(zero_csv, encoding="utf-8")
    zero_proc = subprocess.run(
        [sys.executable, "-W", "error", "-c", zero.python_syntax, str(zero_path)],
        capture_output=True,
        text=True,
        check=True,
        timeout=20,
    )
    assert "Kruskal-Wallis: H=" in zero_proc.stdout
    assert zero_proc.stdout.count("DSCF ") == 3


def test_one_way_anova_normality_violation_recommends_kruskal_over_welch() -> None:
    skewed_csv = (
        "g,v\n"
        "A,1\nA,2\nA,3\nA,4\nA,40\n"
        "B,10\nB,11\nB,11\nB,12\nB,13\n"
        "C,20\nC,21\nC,21\nC,22\nC,23\n"
    )
    record = parse_csv_bytes(skewed_csv.encode(), dataset_id="skew", name="skew.csv")

    def run(options: OneWayAnovaOptions) -> Any:
        return SciPyStatsEngine().run_one_way_anova(
            record,
            OneWayAnovaRequest(
                dataset_id="skew",
                dependent_var="v",
                grouping_var="g",
                options=options,
            ),
        )

    both_bad = run(OneWayAnovaOptions(kruskal=True, dscf=True))
    assert both_bad.diagnostics.equal_variance_violated is True
    assert both_bad.diagnostics.normality_violated is True
    assert both_bad.diagnostics.recommended_test == "kruskal"
    assert [row.test_key for row in both_bad.anova_rows] == [
        "fisher",
        "welch",
        "kruskal",
    ]
    assert [row.method for row in both_bad.post_hoc] == ["dscf"] * 3

    normality_only = run(OneWayAnovaOptions(kruskal=True, levene=False))
    assert normality_only.diagnostics.equal_variance_violated is None
    assert normality_only.diagnostics.normality_violated is True
    assert normality_only.diagnostics.recommended_test == "kruskal"

    spread_only = run(
        OneWayAnovaOptions(kruskal=True, shapiro_wilk=False)
    )
    assert spread_only.diagnostics.equal_variance_violated is True
    assert spread_only.diagnostics.normality_violated is None
    assert spread_only.diagnostics.recommended_test == "welch"

    no_checks = run(
        OneWayAnovaOptions(kruskal=True, levene=False, shapiro_wilk=False)
    )
    assert no_checks.diagnostics.recommended_test is None


def test_one_way_anova_omits_disabled_optional_outputs() -> None:
    response = _run(
        dependent_var="score",
        grouping_var="grp",
        options=OneWayAnovaOptions(
            fisher=False,
            welch=False,
            effect_size=False,
            levene=False,
            shapiro_wilk=False,
            tukey=False,
            games_howell=False,
            boxplot=False,
        ),
    )
    assert response.anova_rows == []
    assert response.post_hoc == []
    assert response.assumptions.levene is None
    assert response.assumptions.shapiro_wilk is None
    assert response.diagnostics.recommended_test is None
    assert response.boxplot_groups is None


def test_one_way_anova_handles_zero_variance_groups_with_notes() -> None:
    csv_text = "g,v\nA,5\nA,5\nB,9\nB,12\nC,20\nC,24\n"
    response = SciPyStatsEngine().run_one_way_anova(
        parse_csv_bytes(csv_text.encode(), dataset_id="flat", name="flat.csv"),
        OneWayAnovaRequest(
            dataset_id="flat",
            dependent_var="v",
            grouping_var="g",
            options=OneWayAnovaOptions(welch=True, games_howell=True),
        ),
    )
    assert [row.test_key for row in response.anova_rows] == ["fisher"]
    assert response.post_hoc == []
    assert any("zero-variance groups: A" in note for note in response.notes)
    assert math.isnan(response.anova_rows[0].p_value) is False

    same = "g,v\nA,7\nA,7\nB,7\nB,7\n"
    flat = SciPyStatsEngine().run_one_way_anova(
        parse_csv_bytes(same.encode(), dataset_id="same", name="same.csv"),
        OneWayAnovaRequest(dataset_id="same", dependent_var="v", grouping_var="g"),
    )
    assert flat.anova_rows[0].f == 0.0
    assert flat.anova_rows[0].p_value == 1.0

    with pytest.raises(ValueError, match="undefined"):
        SciPyStatsEngine().run_one_way_anova(
            parse_csv_bytes(
                b"g,v\nA,1\nA,1\nB,2\nB,2\n", dataset_id="diff", name="diff.csv"
            ),
            OneWayAnovaRequest(dataset_id="diff", dependent_var="v", grouping_var="g"),
        )


@pytest.mark.parametrize(
    ("csv_text", "kwargs", "message"),
    [
        (CSV_TEXT, {"dependent_var": "nope", "grouping_var": "grp"}, "not found"),
        (CSV_TEXT, {"dependent_var": "score", "grouping_var": "nope"}, "not found"),
        (CSV_TEXT, {"dependent_var": "grp", "grouping_var": "grp"}, "must be different"),
        (CSV_TEXT, {"dependent_var": "grp", "grouping_var": "score"}, "not numeric"),
        (
            "g,v\nA,1\nA,2\nA,3\n",
            {"dependent_var": "v", "grouping_var": "g"},
            "at least 2 non-empty groups",
        ),
        (
            "g,v\nA,1\nA,2\nB,3\n",
            {"dependent_var": "v", "grouping_var": "g", "options": {"tukey": True}},
            "at least 2 valid numeric observations",
        ),
        (
            "g,v\n" + "\n".join(f"L{i},{i}" for i in range(MAX_ANOVA_LEVELS + 1)),
            {"dependent_var": "v", "grouping_var": "g"},
            f"at most {MAX_ANOVA_LEVELS}",
        ),
    ],
)
def test_one_way_anova_validation_errors(
    csv_text: str, kwargs: dict[str, Any], message: str
) -> None:
    record = parse_csv_bytes(csv_text.encode(), dataset_id="bad", name="bad.csv")
    with pytest.raises(ValueError, match=message):
        SciPyStatsEngine().run_one_way_anova(
            record, OneWayAnovaRequest(dataset_id="bad", **kwargs)
        )


def test_one_way_anova_rejects_nominal_measure_type() -> None:
    record = _record()
    for col in record.summary.columns:
        if col.name == "score":
            col.measure_type = "nominal"
    with pytest.raises(ValueError, match="Nominal variable"):
        SciPyStatsEngine().run_one_way_anova(
            record,
            OneWayAnovaRequest(dataset_id="synthetic", dependent_var="score", grouping_var="grp"),
        )


def test_one_way_anova_request_schema_is_strict() -> None:
    with pytest.raises(ValidationError):
        OneWayAnovaRequest(dataset_id="", dependent_var="score", grouping_var="grp")
    with pytest.raises(ValidationError):
        OneWayAnovaRequest.model_validate(
            {
                "dataset_id": "synthetic",
                "dependent_var": "score",
                "grouping_var": "grp",
                "rows": [{"score": 1}],
            }
        )
    with pytest.raises(ValidationError):
        OneWayAnovaRequest.model_validate(
            {
                "dataset_id": "synthetic",
                "dependent_var": "score",
                "grouping_var": "grp",
                "options": {"fisher": True, "unknown": True},
            }
        )


def test_one_way_anova_rest_endpoint_builtin_and_upload(tmp_path: Path) -> None:
    app = create_app(
        settings_store=SettingsStore(path=tmp_path / "settings.json"),
        concept_cache=StaticConceptCache(path=tmp_path / "cache.db"),
    )
    client = TestClient(app)

    ok = client.post(
        "/api/analyze/one-way-anova",
        json={
            "dataset_id": "study_scores",
            "dependent_var": "exam_score",
            "grouping_var": "study_method",
            "options": {"tukey": True, "boxplot": True},
        },
    )
    assert ok.status_code == 200
    body = ok.json()
    assert body["analysis"]["test_id"] == "one_way_anova"
    assert [row["test_key"] for row in body["anova_rows"]] == ["fisher", "welch"]
    assert body["compute_ms"] < 150.0
    assert "scipy" in body["python_syntax"]

    upload = client.post(
        "/api/datasets/upload",
        files={
            "file": (
                "trial.csv",
                b"team,score\nA,1\nA,2\nA,4\nB,3\nB,9\nB,12\nC,2\nC,5\nC,8\n",
                "text/csv",
            )
        },
    )
    assert upload.status_code == 201
    dataset_id = upload.json()["dataset"]["id"]
    uploaded = client.post(
        "/api/analyze/one-way-anova",
        json={"dataset_id": dataset_id, "dependent_var": "score", "grouping_var": "team"},
    )
    assert uploaded.status_code == 200
    assert uploaded.json()["analysis"]["group_order"] == ["A", "B", "C"]
    assert len(uploaded.json()["descriptives"]) == 3

    assert (
        client.post(
            "/api/analyze/one-way-anova",
            json={"dataset_id": "ghost", "dependent_var": "a", "grouping_var": "b"},
        ).status_code
        == 404
    )
    assert (
        client.post(
            "/api/analyze/one-way-anova",
            json={
                "dataset_id": "study_scores",
                "dependent_var": "study_method",
                "grouping_var": "student_id",
            },
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/analyze/one-way-anova",
            json={
                "dataset_id": "study_scores",
                "dependent_var": "exam_score",
                "grouping_var": "study_method",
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


def test_generated_anova_syntax_executes_and_matches_api_numbers(tmp_path: Path) -> None:
    csv_path = tmp_path / "synth.csv"
    csv_path.write_text(CSV_TEXT, encoding="utf-8")
    response = _run(
        dependent_var="score",
        grouping_var="grp",
        options=OneWayAnovaOptions(
            kruskal=True, dscf=True, tukey=True, games_howell=True, boxplot=True
        ),
    )
    compile(response.python_syntax, "<generated_anova>", "exec")
    out = _run_syntax(response.python_syntax, csv_path)

    fisher = next(row for row in response.anova_rows if row.test_key == "fisher")
    welch = next(row for row in response.anova_rows if row.test_key == "welch")
    kruskal = next(row for row in response.anova_rows if row.test_key == "kruskal")
    assert f"Fisher's F: F={fisher.f:.3f}, df=({fisher.df1:.0f}, {fisher.df2:.0f})" in out
    assert f"p={fisher.p_value:.5f}" in out
    assert f"Welch's F: F={welch.f:.3f}" in out
    assert (
        f"Kruskal-Wallis: H={kruskal.h:.3f}, df={kruskal.df:.0f}, "
        f"p={kruskal.p_value:.5f}"
    ) in out
    assert f"epsilon squared: {kruskal.epsilon_sq:.3f}" in out
    dscf_rows = [row for row in response.post_hoc if row.method == "dscf"]
    assert len(dscf_rows) == 3
    for row in dscf_rows:
        assert (
            f"DSCF {row.group_a} - {row.group_b}: W={row.w:.3f}, "
            f"p={row.p_value:.5f}"
        ) in out
    assert f"eta squared: {fisher.eta_sq:.3f}, omega squared: {fisher.omega_sq:.3f}" in out
    assert "Group Descriptives (score by grp):" in out
    assert "A: n=3, mean=12.000, sd=2.000" in out
    assert out.count("Tukey ") == 3
    assert out.count("Games-Howell ") == 3
    assert out.count("DSCF ") == 3
    assert out.count("Boxplot ") == 3
    levene = response.assumptions.levene
    assert levene is not None
    assert f"Levene (mean): F={levene.statistic:.3f}" in out
    shapiro = response.assumptions.shapiro_wilk
    assert shapiro is not None
    assert f"Shapiro-Wilk residuals: W={shapiro.residuals_statistic:.3f}" in out


def test_generated_anova_syntax_handles_padded_headers_and_numeric_groups(
    tmp_path: Path,
) -> None:
    csv_text = "cohort, score\n01, 10\n1.0, 12\n01, 14\n2.0, 20\n2, 26\n02, 30\n"
    csv_path = tmp_path / "numeric.csv"
    csv_path.write_text(csv_text, encoding="utf-8")
    record = parse_csv_bytes(csv_text.encode(), dataset_id="num", name="num.csv")
    dep = next(col.name for col in record.summary.columns if col.name.strip() == "score")
    grp = next(col.name for col in record.summary.columns if col.name.strip() == "cohort")
    response = SciPyStatsEngine().run_one_way_anova(
        record, OneWayAnovaRequest(dataset_id="num", dependent_var=dep, grouping_var=grp)
    )
    assert response.analysis.group_order == ["1", "2"]
    out = _run_syntax(response.python_syntax, csv_path)
    assert "1: n=3, mean=12.000" in out
    assert "2: n=3, mean=25.333" in out


def test_generated_anova_syntax_applies_variable_and_value_labels() -> None:
    code = generate_one_way_anova_syntax(
        dataset_name="study_scores.csv",
        dependent_var="exam_score",
        grouping_var="study_method",
        group_order=["Crammed", "Spaced"],
        options=OneWayAnovaOptions(kruskal=True, dscf=True, tukey=True),
        grouping_is_numeric=False,
        variable_labels={"exam_score": "Exam score", "study_method": "Study method"},
        value_labels={"study_method": {"Crammed": "Cramming", "Spaced": "Spaced study"}},
    )
    compile(code, "<labelled_anova>", "exec")
    assert "DEP_LABEL = 'Exam score'" in code
    assert "'Crammed': 'Cramming'" in code
    assert "GROUP_LABELS" in code
    assert "Kruskal-Wallis" in code
    assert "DSCF" in code


def _anova_payload(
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
                "parent_component": "One-Way ANOVA Table",
            },
            "analysis": {
                "test_id": "one_way_anova",
                "dependent_var": "score",
                "grouping_var": "grp",
                "group_order": ["A", "B", "C"],
                "n_used": 9,
                "groups": [
                    {"name": "A", "n": 3, "mean": 12.0, "sd": 2.0, "median": 12.0},
                    {"name": "B", "n": 2, "mean": 23.0, "sd": 4.24, "median": 23.0},
                    {"name": "C", "n": 4, "mean": 35.5, "sd": 4.93, "median": 35.5},
                ],
                "options_enabled": [
                    "fisher",
                    "welch",
                    "kruskal",
                    "effect_size",
                    "levene",
                    "shapiro_wilk",
                    "tukey",
                    "games_howell",
                    "dscf",
                    "boxplot",
                ],
            },
            "diagnostics": {
                "levene_p": 0.116,
                "equal_variance_violated": False,
                "shapiro_p_min": 0.808,
                "normality_violated": False,
                "recommended_test": "fisher",
            },
            "results_summary": {
                "anova_f": 28.966,
                "anova_df1": 2.0,
                "anova_df2": 6.0,
                "anova_p": 0.000826,
                "welch_anova_f": 31.19,
                "welch_anova_df2": 2.5,
                "welch_anova_p": 0.017,
                "kruskal_h": 7.0,
                "kruskal_df": 2.0,
                "kruskal_p": 0.030197,
                "kruskal_epsilon_sq": 0.833333,
                "eta_sq": 0.906,
                "omega_sq": 0.861,
            },
        }
    )


@pytest.mark.parametrize(("target_id", "kind", "label", "value"), ANOVA_TARGET_IDS)
def test_anova_eli5_depth_zero_is_short_and_jargon_free(
    target_id: str, kind: str, label: str, value: Any
) -> None:
    for step in (2, 3):
        payload = _anova_payload(target_id, kind, label, value, revision_step=step)
        text = build_context_aware_fallback(payload)
        assert 0 < len(text.split()) <= 45, text
        for pattern in FORBIDDEN_ELI5:
            assert pattern.search(text) is None, (pattern.pattern, text)


@pytest.mark.parametrize(("target_id", "kind", "label", "value"), ANOVA_TARGET_IDS)
def test_anova_every_depth_is_distinct_and_never_mentions_ttest(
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
        payload = _anova_payload(
            target_id, kind, label, value, tier=tier, direction=direction, revision_step=step
        )
        texts[name] = build_context_aware_fallback(payload)
        assert texts[name].strip()
        assert "{" not in texts[name]
        lowered = texts[name].lower()
        assert "t-test" not in lowered
        assert "student's t" not in lowered
        assert "cohen's d" not in lowered
    assert len(set(texts.values())) == len(texts)


def test_anova_fallback_reads_live_value_and_recommends_welch_when_spreads_differ() -> None:
    payload = _anova_payload(
        "anova.results.fisher.f",
        "table_cell",
        "Fisher's F statistic",
        28.966,
        tier="initial",
        direction="none",
        revision_step=0,
    )
    text = build_context_aware_fallback(payload)
    assert "28.97" in text

    payload.diagnostics.equal_variance_violated = True
    payload.diagnostics.recommended_test = "welch"
    welch_text = build_context_aware_fallback(
        _anova_payload(
            "anova.assumptions.levene",
            "table_cell",
            "Levene's equality of spreads",
            0.004,
            tier="initial",
            direction="none",
            revision_step=0,
        ).model_copy(
            update={
                "diagnostics": payload.diagnostics,
            }
        )
    )
    assert "Welch" in welch_text


def test_anova_kruskal_dscf_fallback_cache_and_prompts() -> None:
    new_ids = [
        "anova.results.kruskal.h",
        "anova.results.kruskal.df",
        "anova.results.kruskal.p",
        "anova.results.kruskal.epsilon_sq",
        "anova.assumptions.shapiro.badge",
        "anova.posthoc.dscf.p",
        "anova.option.kruskal",
        "anova.option.dscf",
    ]
    for target_id in new_ids:
        assert target_id in SEED_STATIC_CONCEPTS
        assert SEED_STATIC_CONCEPTS[target_id].strip()

    h_payload = _anova_payload(
        "anova.results.kruskal.h",
        "table_cell",
        "Kruskal-Wallis H statistic",
        7.0,
        tier="initial",
        direction="none",
        revision_step=0,
    )
    h_text = build_context_aware_fallback(h_payload)
    assert "Kruskal-Wallis" in h_text
    assert "7.00" in h_text

    eps_payload = _anova_payload(
        "anova.results.kruskal.epsilon_sq",
        "table_cell",
        "Epsilon squared effect size",
        0.833,
        tier="understand",
        direction="technical",
        revision_step=1,
    )
    eps_text = build_context_aware_fallback(eps_payload)
    assert "epsilon squared" in eps_text.lower()
    assert "0.83" in eps_text
    assert "(H - k + 1)/(N - k)" in eps_text

    dscf_payload = _anova_payload(
        "anova.posthoc.dscf.p",
        "table_cell",
        "DSCF A - B p",
        0.1932,
        tier="initial",
        direction="none",
        revision_step=0,
    )
    dscf_text = build_context_aware_fallback(dscf_payload)
    assert "DSCF" in dscf_text
    assert "Dwass-Steel-Critchlow-Fligner" in dscf_text

    badge_payload = _anova_payload(
        "anova.assumptions.shapiro.badge",
        "diagnostic_badge",
        "Normality Violation Badge (Shapiro-Wilk)",
        0.004,
        tier="understand",
        direction="technical",
        revision_step=1,
    )
    assert badge_payload.diagnostics is not None
    badge_payload.diagnostics.normality_violated = True
    badge_payload.diagnostics.shapiro_p_min = 0.004
    badge_payload.diagnostics.recommended_test = "kruskal"
    badge_text = build_context_aware_fallback(badge_payload)
    assert "H = 7.00" in badge_text
    assert "p = 0.030" in badge_text

    both_bad = _anova_payload(
        "anova.results.fisher.f",
        "table_cell",
        "Fisher's F statistic",
        28.966,
        tier="initial",
        direction="none",
        revision_step=0,
    )
    assert both_bad.diagnostics is not None
    both_bad.diagnostics.normality_violated = True
    both_bad.diagnostics.shapiro_p_min = 0.004
    both_bad.diagnostics.equal_variance_violated = True
    both_bad.diagnostics.recommended_test = "kruskal"
    both_bad_text = build_context_aware_fallback(both_bad)
    assert "Kruskal-Wallis" in both_bad_text
    assert "Welch" not in both_bad_text

    system_prompt, _ = build_explain_prompts(h_payload)
    assert "Kruskal-Wallis" in system_prompt
    assert "kruskal_h" in system_prompt
    assert "kruskal_p" in system_prompt
    assert "kruskal_epsilon_sq" in system_prompt
    assert "DSCF" in system_prompt
    assert "Diagnostic gating rule" not in system_prompt
    assert "Mann-Whitney" not in system_prompt

    technical_sys, _ = build_explain_prompts(
        _anova_payload(
            "anova.results.kruskal.h",
            "table_cell",
            "Kruskal-Wallis H statistic",
            7.0,
            tier="understand",
            direction="technical",
            revision_step=1,
        )
    )
    assert "epsilon squared" in technical_sys
    assert "studentized range" in technical_sys

    normal_payload = _anova_payload(
        "anova.results.fisher.f",
        "table_cell",
        "Fisher's F statistic",
        28.966,
        tier="initial",
        direction="none",
        revision_step=0,
    )
    assert normal_payload.diagnostics is not None
    normal_payload.diagnostics.normality_violated = True
    normal_payload.diagnostics.shapiro_p_min = 0.004
    normal_sys, _ = build_explain_prompts(normal_payload)
    assert "Kruskal-Wallis H" in normal_sys
    assert "DSCF pairwise" in normal_sys

    eli5_sys, _ = build_explain_prompts(
        _anova_payload(
            "anova.results.kruskal.h",
            "table_cell",
            "Kruskal-Wallis H statistic",
            7.0,
            tier="confused",
            direction="simpler",
            revision_step=2,
        )
    )
    assert "ordering check" in eli5_sys


def test_anova_prompt_uses_anova_context_and_never_ttest_gating() -> None:
    payload = _anova_payload(
        "anova.results.fisher.p",
        "table_cell",
        "Fisher's ANOVA p",
        0.000826,
        tier="initial",
        direction="none",
        revision_step=0,
    )
    system_prompt, user_prompt = build_explain_prompts(payload)
    assert "ONE-WAY ANOVA CONTEXT" in system_prompt
    assert "Diagnostic gating rule" not in system_prompt
    assert "Mann-Whitney" not in system_prompt
    context = json.loads(user_prompt.split("context:\n", 1)[1])
    assert context["analysis"]["test_id"] == "one_way_anova"
    assert "rows" not in context
    assert "outliers" not in user_prompt


def test_anova_explain_schema_rejects_raw_rows_and_accepts_fisher_recommendation() -> None:
    base = _anova_payload(
        "anova.results.fisher.f", "table_cell", "Fisher's F", 28.966
    ).model_dump(mode="json")
    base["analysis"]["rows"] = [{"score": 10}]
    with pytest.raises(ValidationError):
        ExplainContextPayload.model_validate(base)

    accepted = _anova_payload(
        "anova.results.fisher.f", "table_cell", "Fisher's F", 28.966
    )
    assert accepted.diagnostics is not None
    assert accepted.diagnostics.recommended_test == "fisher"
