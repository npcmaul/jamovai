"""S4.1 tests: Mann-Whitney U, Hodges-Lehmann shift & CI, Rank-Biserial r, syntax & explain."""

from __future__ import annotations

import subprocess
import sys
import time
from pathlib import Path

import numpy as np
import pytest
from pydantic import ValidationError

from app.config import DATA_DIR
from app.explain.fallback import build_context_aware_fallback, resolve_explanation_depth
from app.schemas.explain import (
    ExplainAnalysisSummary,
    ExplainContextPayload,
    ExplainDiagnosticsSummary,
    ExplainGroupSummary,
    ExplainResultsSummary,
    ExplainTarget,
)
from app.schemas.stats import IndependentTTestOptions, IndependentTTestRequest
from app.stats.datasets import DatasetRegistry, parse_csv_bytes
from app.stats.engine import SciPyStatsEngine
from app.stats.primitives import compute_hodges_lehmann_ci
from tests.test_slice17_progressive_explain import FORBIDDEN_SIMPLE_PATTERNS


def _mw_payload(
    target_id: str,
    depth_cfg: tuple[str, str, int],
    *,
    ci_low: float | None = -12.6,
    ci_high: float | None = 0.2,
    normality_violated: bool = True,
) -> ExplainContextPayload:
    tier, direction, step = depth_cfg
    return ExplainContextPayload(
        request_id="req_mw_s41",
        mode="spoken_concise",
        user_level="beginner",
        audio_enabled=False,
        comprehension_tier=tier,
        refinement_direction=direction,
        revision_step=step,
        dataset_loaded=True,
        target=ExplainTarget(
            id=target_id,
            kind="option_control" if ".option." in target_id else (
                "diagnostic_badge" if ".badge" in target_id else "table_cell"
            ),
            label=target_id,
            parent_component="Independent Samples T-Test",
        ),
        analysis=ExplainAnalysisSummary(
            test_id="independent_ttest",
            dependent_var="exam_score",
            grouping_var="study_method",
            group_order=["Crammed", "Spaced"],
            n_used=48,
            groups=[
                ExplainGroupSummary(name="Crammed", n=24, mean=75.8, sd=14.0, median=76.2),
                ExplainGroupSummary(name="Spaced", n=24, mean=83.01, sd=7.01, median=82.8),
            ],
            options_enabled=["student_t", "welch_t", "mann_whitney", "shapiro_wilk", "cohens_d"],
        ),
        diagnostics=ExplainDiagnosticsSummary(
            levene_p=0.00821,
            equal_variance_violated=True,
            shapiro_p_min=0.012 if normality_violated else 0.3672,
            normality_violated=normality_violated,
            recommended_test="mann_whitney" if normality_violated else "welch",
        ),
        results_summary=ExplainResultsSummary(
            student_t=-2.2565,
            student_df=46.0,
            student_p=0.02883,
            welch_t=-2.2565,
            welch_df=33.833,
            welch_p=0.03061,
            cohens_d=-0.6514,
            mann_whitney_u=195.5,
            mann_whitney_p=0.05781,
            mann_whitney_hl_diff=-6.1,
            mann_whitney_ci_low=ci_low,
            mann_whitney_ci_high=ci_high,
            rank_biserial_r=-0.3212,
        ),
    )


def test_mann_whitney_study_scores_and_known_fixture() -> None:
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
            options=IndependentTTestOptions(mann_whitney=True),
        ),
    )
    assert [r.test_key for r in res.ttest_rows] == ["student", "welch", "mann_whitney"]
    mw = res.ttest_rows[2]
    assert mw.statistic == pytest.approx(195.5)
    assert mw.df is None
    assert mw.se_diff is None
    assert mw.cohens_d is None
    assert mw.p_value == pytest.approx(0.057813, abs=1e-4)
    assert mw.mean_diff == pytest.approx(-6.1)
    assert mw.ci_low == pytest.approx(-12.6)
    assert mw.ci_high == pytest.approx(0.2)
    assert mw.rank_biserial_r == pytest.approx(-0.32118, abs=1e-4)
    assert res.compute_ms < 150.0

    known_csv = (
        "grp,score\n"
        "A,10\nA,12\nA,14\nA,16\nA,18\n"
        "B,20\nB,24\nB,28\nB,32\nB,36\nB,40\n"
    )
    ds_known = parse_csv_bytes(known_csv.encode("utf-8"), "mw_known", "mw_known.csv")
    res_known = engine.run_independent_ttest(
        ds_known,
        IndependentTTestRequest(
            dataset_id="mw_known",
            dependent_var="score",
            grouping_var="grp",
            options=IndependentTTestOptions(mann_whitney=True),
        ),
    )
    mw_k = res_known.ttest_rows[2]
    assert mw_k.statistic == pytest.approx(0.0)
    assert mw_k.p_value == pytest.approx(2.0 / 462.0, rel=1e-9)
    assert mw_k.mean_diff == pytest.approx(-16.0)
    assert mw_k.ci_low == pytest.approx(-26.0)
    assert mw_k.ci_high == pytest.approx(-6.0)
    assert mw_k.rank_biserial_r == pytest.approx(-1.0)

    res_swapped = engine.run_independent_ttest(
        ds_known,
        IndependentTTestRequest(
            dataset_id="mw_known",
            dependent_var="score",
            grouping_var="grp",
            group_order=["B", "A"],
            options=IndependentTTestOptions(mann_whitney=True),
        ),
    )
    mw_s = res_swapped.ttest_rows[2]
    assert mw_s.statistic == pytest.approx(mw_k.statistic)
    assert mw_s.p_value == pytest.approx(mw_k.p_value)
    assert mw_s.mean_diff == pytest.approx(-mw_k.mean_diff)
    assert mw_s.ci_low == pytest.approx(-mw_k.ci_high)
    assert mw_s.ci_high == pytest.approx(-mw_k.ci_low)
    assert mw_s.rank_biserial_r == pytest.approx(-mw_k.rank_biserial_r)


def test_hodges_lehmann_large_n_bisection_and_small_n_ci_bounds() -> None:
    rng = np.random.default_rng(7)
    g1 = np.round(rng.normal(12.0, 4.0, size=600), 1)
    g2 = np.round(rng.normal(10.0, 3.0, size=600), 1)
    t0 = time.perf_counter()
    hl, ci_lo, ci_hi = compute_hodges_lehmann_ci(g1, g2)
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    assert elapsed_ms < 150.0
    diffs = np.sort(np.subtract.outer(g1, g2).ravel())
    assert hl == pytest.approx(float(np.median(diffs)), abs=1e-12)
    assert ci_lo is not None and ci_hi is not None
    assert ci_lo <= hl <= ci_hi

    for n1, n2, has_ci in [(3, 3, False), (3, 4, False), (3, 5, True), (4, 4, True)]:
        a = np.arange(1.0, n1 + 1.0)
        b = np.arange(10.0, 10.0 + n2)
        hl_s, lo_s, hi_s = compute_hodges_lehmann_ci(a, b)
        assert hl_s == pytest.approx(float(np.median(np.subtract.outer(a, b))))
        if has_ci:
            assert lo_s is not None and hi_s is not None and lo_s <= hl_s <= hi_s
        else:
            assert lo_s is None and hi_s is None


def test_normality_violation_recommends_mann_whitney_and_option_independence() -> None:
    skewed_csv = (
        "grp,val\n"
        "A,1\nA,1.1\nA,1.2\nA,1.3\nA,1.4\nA,50\nA,90\n"
        "B,20\nB,20.2\nB,20.4\nB,20.5\nB,20.6\nB,20.8\nB,21\n"
    )
    ds = parse_csv_bytes(skewed_csv.encode("utf-8"), "skewed", "skewed.csv")
    engine = SciPyStatsEngine()

    res_both = engine.run_independent_ttest(
        ds,
        IndependentTTestRequest(
            dataset_id="skewed",
            dependent_var="val",
            grouping_var="grp",
            options=IndependentTTestOptions(levene=True, shapiro_wilk=True, mann_whitney=True),
        ),
    )
    assert res_both.diagnostics.normality_violated is True
    assert res_both.diagnostics.recommended_test == "mann_whitney"

    # Skewed with equal-looking variances (Levene passes, Shapiro fails) -> still mann_whitney
    skew_eq_var = (
        "grp,val\n"
        "A,1\nA,1\nA,1\nA,1\nA,1\nA,100\n"
        "B,10\nB,10\nB,10\nB,10\nB,10\nB,109\n"
    )
    ds_eq = parse_csv_bytes(skew_eq_var.encode("utf-8"), "skew_eq", "skew_eq.csv")
    res_eq = engine.run_independent_ttest(
        ds_eq,
        IndependentTTestRequest(
            dataset_id="skew_eq",
            dependent_var="val",
            grouping_var="grp",
            options=IndependentTTestOptions(levene=True, shapiro_wilk=True, mann_whitney=False),
        ),
    )
    assert res_eq.diagnostics.equal_variance_violated is False
    assert res_eq.diagnostics.normality_violated is True
    assert res_eq.diagnostics.recommended_test == "mann_whitney"

    # Option independence: MW only + cohens_d=True computes rank_biserial_r; False omits it
    res_mw_only = engine.run_independent_ttest(
        ds,
        IndependentTTestRequest(
            dataset_id="skewed",
            dependent_var="val",
            grouping_var="grp",
            options=IndependentTTestOptions(
                student_t=False, welch_t=False, cohens_d=True, mann_whitney=True
            ),
        ),
    )
    assert [r.test_key for r in res_mw_only.ttest_rows] == ["mann_whitney"]
    assert res_mw_only.ttest_rows[0].rank_biserial_r is not None
    assert "Cohen's d" not in res_mw_only.python_syntax
    assert "Rank-Biserial r" in res_mw_only.python_syntax

    res_no_effect = engine.run_independent_ttest(
        ds,
        IndependentTTestRequest(
            dataset_id="skewed",
            dependent_var="val",
            grouping_var="grp",
            options=IndependentTTestOptions(
                student_t=False, welch_t=False, cohens_d=False, mann_whitney=True
            ),
        ),
    )
    assert res_no_effect.ttest_rows[0].rank_biserial_r is None
    assert "Rank-Biserial r" not in res_no_effect.python_syntax


def test_mann_whitney_syntax_executes_with_parity(tmp_path: Path) -> None:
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
            options=IndependentTTestOptions(mann_whitney=True),
        ),
    )
    proc = subprocess.run(
        [sys.executable, "-c", res.python_syntax, str(DATA_DIR / "study_scores.csv")],
        capture_output=True,
        text=True,
        check=True,
        timeout=15,
    )
    assert "Mann-Whitney U: U=195.5, p=0.05781, HL=-6.100, 95% CI=[-12.60, 0.20]" in proc.stdout
    assert "Rank-Biserial r: -0.321" in proc.stdout

    # Mann-Whitney-only syntax on skewed CSV with small N where CI is NA
    small_csv = "grp,val\nA,1\nA,2\nA,10\nB,4\nB,5\nB,20\n"
    ds_small = parse_csv_bytes(small_csv.encode("utf-8"), "small_mw", "small_mw.csv")
    res_small = engine.run_independent_ttest(
        ds_small,
        IndependentTTestRequest(
            dataset_id="small_mw",
            dependent_var="val",
            grouping_var="grp",
            options=IndependentTTestOptions(
                student_t=False, welch_t=False, levene=False, shapiro_wilk=False, mann_whitney=True
            ),
        ),
    )
    csv_path = tmp_path / "small_mw.csv"
    csv_path.write_text(small_csv, encoding="utf-8")
    proc_small = subprocess.run(
        [sys.executable, "-c", res_small.python_syntax, str(csv_path)],
        capture_output=True,
        text=True,
        check=True,
        timeout=15,
    )
    assert "95% CI=NA" in proc_small.stdout
    assert "Cohen's d" not in proc_small.stdout
    assert "Rank-Biserial r:" in proc_small.stdout


@pytest.mark.parametrize(
    "target_id",
    [
        "ttest.option.mann_whitney",
        "ttest.results.mann_whitney.u",
        "ttest.results.mann_whitney.p",
        "ttest.results.mann_whitney.hl_diff",
        "ttest.results.mann_whitney.ci",
        "ttest.results.mann_whitney.rank_biserial_r",
        "ttest.assumptions.shapiro.badge",
    ],
)
def test_mann_whitney_progressive_fallback_and_privacy(target_id: str) -> None:
    d0 = _mw_payload(target_id, ("confused", "simpler", 2))
    d1 = _mw_payload(target_id, ("confused", "none", 1))
    d2 = _mw_payload(target_id, ("partial", "none", 1))
    d3 = _mw_payload(target_id, ("initial", "none", 0))
    d4 = _mw_payload(target_id, ("understand", "technical", 3))

    assert [resolve_explanation_depth(p) for p in (d0, d1, d2, d3, d4)] == [0, 1, 2, 3, 4]
    texts = [build_context_aware_fallback(p) for p in (d0, d1, d2, d3, d4)]
    assert len(set(texts)) >= 4
    assert len(texts[0].split()) <= 45
    for txt in (texts[0], texts[1]):
        for pat in FORBIDDEN_SIMPLE_PATTERNS:
            assert pat.search(txt) is None, (
                f"Forbidden jargon {pat.pattern!r} in {target_id}: {txt}"
            )

    # Depth 3/4 cite live values
    if target_id == "ttest.results.mann_whitney.rank_biserial_r":
        assert "-0.321" in texts[3]
        assert "medium" in texts[3]
    elif target_id == "ttest.assumptions.shapiro.badge":
        assert "0.058" in texts[3]

    # Small-N unavailable CI fallback stays clean
    ci_small = build_context_aware_fallback(
        _mw_payload(
            "ttest.results.mann_whitney.ci", ("initial", "none", 0), ci_low=None, ci_high=None
        )
    )
    assert "small" in ci_small.lower()

    # Strict extra='forbid' still rejects extra raw row fields
    with pytest.raises(ValidationError):
        ExplainResultsSummary.model_validate({"mann_whitney_u": 195.5, "raw_rows": [1, 2, 3]})
