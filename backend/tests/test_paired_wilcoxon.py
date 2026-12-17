"""S4.3.a tests: Paired Wilcoxon signed-rank, Walsh HL/CI, Rank-Biserial r, syntax & explain."""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

import numpy as np
import pytest
from pydantic import ValidationError
from scipy import stats as scipy_stats

from app.explain.cache import SEED_STATIC_CONCEPTS
from app.explain.fallback import build_context_aware_fallback
from app.explain.prompts import build_explain_prompts
from app.schemas.explain import (
    ExplainAnalysisSummary,
    ExplainContextPayload,
    ExplainDiagnosticsSummary,
    ExplainGroupSummary,
    ExplainResultsSummary,
    ExplainTarget,
)
from app.schemas.paired_ttest import PairedTTestOptions, PairedTTestRequest
from app.stats.datasets import DatasetRegistry, parse_csv_bytes
from app.stats.engine import SciPyStatsEngine
from app.stats.primitives import _kth_walsh_average, compute_wilcoxon_signed_rank
from tests.test_paired_ttest import FORBIDDEN_ELI5
from tests.test_slice17_progressive_explain import FORBIDDEN_SIMPLE_PATTERNS

SKEWED_CSV = (
    "before,after\n"
    "10,9\n"
    "12,10\n"
    "15,12\n"
    "18,14\n"
    "20,15\n"
    "22,16\n"
    "25,18\n"
    "40,10\n"
    "65,12\n"
    "90,15\n"
)

WILCOXON_TARGET_IDS = [
    ("paired.option.wilcoxon", "option_control", "Wilcoxon rank", True),
    ("paired.option.cohens_d", "option_control", "Effect size", True),
    ("paired.assumptions.shapiro.badge", "diagnostic_badge", "Normality violation", 0.012),
    ("paired.results.wilcoxon.w", "table_cell", "Wilcoxon W+ statistic", 55.0),
    ("paired.results.wilcoxon.p", "table_cell", "Wilcoxon signed-rank p", 0.002),
    ("paired.results.wilcoxon.hl_diff", "table_cell", "Hodges-Lehmann shift", 9.25),
    ("paired.results.wilcoxon.ci", "table_cell", "Wilcoxon 95% CI", "[3.00, 41.50]"),
    ("paired.results.wilcoxon.rank_biserial_r", "table_cell", "Rank-Biserial r", 1.0),
]

WILCOXON_JARGON_RE = [
    *FORBIDDEN_ELI5,
    *FORBIDDEN_SIMPLE_PATTERNS,
    r"wilcoxon",
    r"hodges-lehmann",
    r"rank-biserial",
    r"pseudomedian",
    r"non-parametric",
]


def _wx_payload(
    target_id: str,
    depth_cfg: tuple[str, str, int],
    *,
    options_enabled: list[str] | None = None,
    ci_low: float | None = 3.0,
    ci_high: float | None = 41.5,
    normality_violated: bool = True,
    language: str = "en",
) -> ExplainContextPayload:
    tier, direction, step = depth_cfg
    opts = options_enabled or ["student_t", "wilcoxon", "cohens_d", "shapiro_wilk"]
    return ExplainContextPayload(
        request_id="req_wx_s43a",
        mode="spoken_concise",
        user_level="beginner",
        language=language,
        audio_enabled=False,
        comprehension_tier=tier,
        refinement_direction=direction,
        revision_step=step,
        dataset_loaded=True,
        target=ExplainTarget(
            id=target_id,
            kind="option_control"
            if ".option." in target_id
            else ("diagnostic_badge" if ".badge" in target_id else "table_cell"),
            label=target_id,
            parent_component="Paired Samples T-Test",
        ),
        analysis=ExplainAnalysisSummary(
            test_id="paired_ttest",
            dependent_var="before",
            grouping_var="after",
            group_order=[],
            n_used=10,
            groups=[
                ExplainGroupSummary(name="before", n=10, mean=31.7, sd=25.6, median=21.0),
                ExplainGroupSummary(name="after", n=10, mean=13.1, sd=2.9, median=13.0),
                ExplainGroupSummary(name="Difference", n=10, mean=18.6, sd=24.3, median=6.5),
            ],
            options_enabled=opts,
        ),
        diagnostics=ExplainDiagnosticsSummary(
            shapiro_p_min=0.004 if normality_violated else 0.42,
            normality_violated=normality_violated,
            recommended_test="wilcoxon" if normality_violated else "student",
        ),
        results_summary=ExplainResultsSummary(
            paired_t=2.42 if "student_t" in opts else None,
            paired_df=9.0 if "student_t" in opts else None,
            paired_p=0.038 if "student_t" in opts else None,
            paired_mean_diff=18.6 if "student_t" in opts else None,
            paired_sd_diff=24.3 if "student_t" in opts else None,
            paired_ci_low=1.2 if "student_t" in opts else None,
            paired_ci_high=36.0 if "student_t" in opts else None,
            cohens_d=0.765 if "student_t" in opts else None,
            wilcoxon_w=55.0 if "wilcoxon" in opts else None,
            wilcoxon_p=0.00195 if "wilcoxon" in opts else None,
            wilcoxon_hl=9.25 if "wilcoxon" in opts else None,
            wilcoxon_ci_low=ci_low if "wilcoxon" in opts else None,
            wilcoxon_ci_high=ci_high if "wilcoxon" in opts else None,
            rank_biserial_r=1.0 if "wilcoxon" in opts else None,
        ),
    )


def test_paired_wilcoxon_matches_scipy_walsh_ci_and_recommends_on_skew() -> None:
    ds = parse_csv_bytes(SKEWED_CSV.encode("utf-8"), "skewed", "skewed.csv")
    engine = SciPyStatsEngine()
    res = engine.run_paired_ttest(
        ds,
        PairedTTestRequest(
            dataset_id="skewed",
            variable_1="before",
            variable_2="after",
            options=PairedTTestOptions(wilcoxon=True),
        ),
    )
    assert [r.test_key for r in res.ttest_rows] == ["student", "wilcoxon"]
    assert res.diagnostics.normality_violated is True
    assert res.diagnostics.recommended_test == "wilcoxon"

    wx = res.ttest_rows[1]
    assert wx.test_name == "Wilcoxon W"
    assert wx.df is None
    assert wx.sd_diff is None
    assert wx.se_diff is None
    assert wx.cohens_d is None
    assert wx.statistic == pytest.approx(55.0)
    ref = scipy_stats.wilcoxon(
        np.array([1, 2, 3, 4, 5, 6, 7, 30, 53, 75], dtype=np.float64),
        zero_method="wilcox",
        alternative="two-sided",
        method="auto",
    )
    assert wx.p_value == pytest.approx(float(ref.pvalue))
    assert wx.rank_biserial_r == pytest.approx(1.0)
    assert wx.ci_low is not None and wx.ci_high is not None
    assert wx.ci_low <= wx.mean_diff <= wx.ci_high

    diffs = np.array([1, 2, 3, 4, 5, 6, 7, 30, 53, 75], dtype=np.float64)
    walsh = sorted((diffs[i] + diffs[j]) * 0.5 for i in range(10) for j in range(i, 10))
    assert wx.mean_diff == pytest.approx(float(np.median(walsh)))
    assert res.compute_ms < 150.0


def test_paired_wilcoxon_zero_exclusions_small_n_ci_and_large_n_bisection() -> None:
    zero_csv = (
        "a,b\n"
        "10,10\n"
        "12,10\n"
        "15,12\n"
        "11,11\n"
        "14,10\n"
        "20,21\n"
        "18,13\n"
        "25,19\n"
    )
    ds = parse_csv_bytes(zero_csv.encode("utf-8"), "zeros", "zeros.csv")
    res = SciPyStatsEngine().run_paired_ttest(
        ds,
        PairedTTestRequest(
            dataset_id="zeros",
            variable_1="a",
            variable_2="b",
            options=PairedTTestOptions(student_t=False, wilcoxon=True),
        ),
    )
    assert len(res.ttest_rows) == 1
    wx = res.ttest_rows[0]
    assert wx.test_key == "wilcoxon"
    assert any(
        "2 zero differences excluded" in note and "n_nonzero = 6" in note
        for note in res.notes
    )
    assert wx.ci_low is not None and wx.ci_high is not None
    assert wx.statistic == pytest.approx(20.0)
    assert wx.rank_biserial_r == pytest.approx((2.0 * 20.0) / 21.0 - 1.0)

    small_res = compute_wilcoxon_signed_rank(np.array([1.0, 2.0, -0.5, 3.0, 4.0]))
    assert (small_res.n_nonzero, small_res.n_zeros) == (5, 0)
    assert small_res.ci_low is None and small_res.ci_high is None

    small_sorted = np.sort(np.array([-1.2, 0.4, 0.4, 1.5, 3.1, 4.8]))
    exact_walsh = sorted(
        0.5 * (small_sorted[i] + small_sorted[j])
        for i in range(small_sorted.size)
        for j in range(i, small_sorted.size)
    )
    for k in (1, 5, len(exact_walsh) // 2, len(exact_walsh)):
        assert _kth_walsh_average(small_sorted, k) == pytest.approx(exact_walsh[k - 1])

    rng = np.random.default_rng(123)
    large_diffs = np.round(rng.normal(1.2, 2.5, size=700), 3)
    large_diffs = large_diffs[large_diffs != 0.0]
    large_res = compute_wilcoxon_signed_rank(large_diffs)
    assert large_res.ci_low is not None and large_res.ci_high is not None
    assert large_res.ci_low < large_res.hodges_lehmann < large_res.ci_high
    assert abs(large_res.hodges_lehmann - float(np.median(large_diffs))) < 0.3


def test_paired_standalone_cohens_d_and_strict_schema() -> None:
    ds = parse_csv_bytes(SKEWED_CSV.encode("utf-8"), "skewed", "skewed.csv")
    res = SciPyStatsEngine().run_paired_ttest(
        ds,
        PairedTTestRequest(
            dataset_id="skewed",
            variable_1="before",
            variable_2="after",
            options=PairedTTestOptions(student_t=False, wilcoxon=False, cohens_d=True),
        ),
    )
    assert res.ttest_rows == []
    expected_d = 18.6 / float(np.std([1, 2, 3, 4, 5, 6, 7, 30, 53, 75], ddof=1))
    assert res.cohens_d == pytest.approx(expected_d)
    assert "Cohen's d_z:" in res.python_syntax

    with pytest.raises(ValidationError):
        PairedTTestOptions.model_validate({"wilcoxon": True, "unknown": 1})


def test_generated_paired_wilcoxon_syntax_executes_across_modes(tmp_path: Path) -> None:
    csv_path = tmp_path / "skewed.csv"
    csv_path.write_text(SKEWED_CSV, encoding="utf-8")
    ds = parse_csv_bytes(SKEWED_CSV.encode("utf-8"), "skewed", "skewed.csv")
    engine = SciPyStatsEngine()

    both = engine.run_paired_ttest(
        ds,
        PairedTTestRequest(
            dataset_id="skewed",
            variable_1="before",
            variable_2="after",
            options=PairedTTestOptions(student_t=True, wilcoxon=True, cohens_d=True),
        ),
    )
    out_both = subprocess.run(
        [sys.executable, "-c", both.python_syntax, str(csv_path)],
        capture_output=True,
        text=True,
        check=True,
        timeout=20,
    ).stdout
    wx_row = both.ttest_rows[1]
    assert f"Wilcoxon W: W={wx_row.statistic:.1f}, p={wx_row.p_value:.5f}" in out_both
    assert f"HL={wx_row.mean_diff:.3f}" in out_both
    assert f"95% CI=[{wx_row.ci_low:.2f}, {wx_row.ci_high:.2f}]" in out_both
    assert f"Rank-Biserial r: {wx_row.rank_biserial_r:.3f}" in out_both
    assert "Cohen's d_z:" in out_both

    wx_only = engine.run_paired_ttest(
        ds,
        PairedTTestRequest(
            dataset_id="skewed",
            variable_1="before",
            variable_2="after",
            options=PairedTTestOptions(student_t=False, wilcoxon=True, cohens_d=True),
        ),
    )
    assert "Cohen's d_z:" not in wx_only.python_syntax
    assert "Rank-Biserial r:" in wx_only.python_syntax

    study = DatasetRegistry().get("study_habits")
    assert study is not None
    habits_res = engine.run_paired_ttest(
        study,
        PairedTTestRequest(
            dataset_id="study_habits",
            variable_1="exam_score",
            variable_2="practice_score",
            options=PairedTTestOptions(wilcoxon=True),
        ),
    )
    assert len(habits_res.ttest_rows) == 2


def test_paired_wilcoxon_explain_eli5_cache_and_id_prompts() -> None:
    import re

    for target_id, _, _, _ in WILCOXON_TARGET_IDS:
        if target_id != "paired.option.cohens_d":
            assert target_id in SEED_STATIC_CONCEPTS
        for step in (0, 1):
            text = build_context_aware_fallback(
                _wx_payload(target_id, ("confused", "simpler", step))
            )
            assert text
            assert len(text.split()) <= 45, (target_id, text)
            for pattern in WILCOXON_JARGON_RE:
                rx = re.compile(pattern, re.IGNORECASE) if isinstance(pattern, str) else pattern
                assert not rx.search(text), (target_id, pattern, text)

    wx_only_effect = build_context_aware_fallback(
        _wx_payload(
            "paired.option.cohens_d",
            ("understand", "none", 0),
            options_enabled=["wilcoxon", "cohens_d"],
        )
    )
    assert "Rank-Biserial r is 1.00" in wx_only_effect
    assert "not computed" not in wx_only_effect

    small_ci_text = build_context_aware_fallback(
        _wx_payload(
            "paired.results.wilcoxon.ci",
            ("understand", "none", 0),
            ci_low=None,
            ci_high=None,
        )
    )
    assert "needs m >= 6" in small_ci_text

    sys_prompt, user_prompt = build_explain_prompts(
        _wx_payload("paired.results.wilcoxon.w", ("initial", "none", 0), language="id")
    )
    assert "wilcoxon_w" in sys_prompt
    assert "W," in sys_prompt
    assert "Bahasa Indonesia" in user_prompt
    assert "Bahasa Indonesia" in sys_prompt

    eli5_prompt, _ = build_explain_prompts(
        _wx_payload("paired.results.wilcoxon.w", ("confused", "simpler", 2))
    )
    assert "never say Wilcoxon" in eli5_prompt
