from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

import numpy as np
import pytest
from pydantic import ValidationError
from scipy import stats as scipy_stats

from app.explain.cache import SEED_STATIC_CONCEPTS
from app.explain.fallback import build_context_aware_fallback, resolve_explanation_depth
from app.explain.prompts import build_explain_prompts
from app.schemas.explain import (
    ExplainAnalysisSummary,
    ExplainContextPayload,
    ExplainDiagnosticsSummary,
    ExplainGroupSummary,
    ExplainResultsSummary,
    ExplainTarget,
    ExplanationDepth,
)
from app.schemas.one_sample_ttest import (
    OneSampleTTestOptions,
    OneSampleTTestRequest,
    OneSampleTTestRow,
)
from app.stats.datasets import DatasetRegistry, parse_csv_bytes
from app.stats.engine import SciPyStatsEngine
from tests.test_one_sample_ttest import FORBIDDEN_ELI5
from tests.test_slice17_progressive_explain import FORBIDDEN_SIMPLE_PATTERNS

SKEWED_CSV = (
    "score\n"
    "11\n"
    "12\n"
    "13\n"
    "14\n"
    "15\n"
    "16\n"
    "17\n"
    "40\n"
    "63\n"
    "85\n"
)

WILCOXON_TARGET_IDS = [
    ("one_sample.option.wilcoxon", "option_control", "Wilcoxon rank", True),
    ("one_sample.option.cohens_d", "option_control", "Effect size", True),
    ("one_sample.assumptions.shapiro.badge", "diagnostic_badge", "Normality violation", 0.004),
    ("one_sample.results.wilcoxon.w", "table_cell", "Wilcoxon W+ statistic", 55.0),
    ("one_sample.results.wilcoxon.p", "table_cell", "Wilcoxon signed-rank p", 0.002),
    ("one_sample.results.wilcoxon.hl_diff", "table_cell", "Hodges-Lehmann gap", 9.25),
    ("one_sample.results.wilcoxon.ci", "table_cell", "Wilcoxon 95% CI", "[3.00, 41.50]"),
    ("one_sample.results.wilcoxon.rank_biserial_r", "table_cell", "Rank-Biserial r", 1.0),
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

DEPTH_CONFIGS = [
    (tier, direction, step)
    for tier in ("initial", "understand", "partial", "confused")
    for direction in ("none", "simpler", "technical")
    for step in (0, 1, 2)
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
        request_id="req_wx_s43b",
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
            parent_component="One-Sample T-Test",
        ),
        analysis=ExplainAnalysisSummary(
            test_id="one_sample_ttest",
            dependent_var="score",
            grouping_var="",
            group_order=[],
            n_used=10,
            groups=[
                ExplainGroupSummary(name="score", n=10, mean=28.6, sd=25.6, median=15.5),
            ],
            options_enabled=opts,
        ),
        diagnostics=ExplainDiagnosticsSummary(
            shapiro_p_min=0.004 if normality_violated else 0.42,
            normality_violated=normality_violated,
            recommended_test="wilcoxon" if normality_violated else "student",
        ),
        results_summary=ExplainResultsSummary(
            one_sample_t=2.30 if "student_t" in opts else None,
            one_sample_df=9.0 if "student_t" in opts else None,
            one_sample_p=0.047 if "student_t" in opts else None,
            one_sample_mean=28.6 if "student_t" in opts else None,
            one_sample_sd=25.6 if "student_t" in opts else None,
            one_sample_se=8.1 if "student_t" in opts else None,
            one_sample_ci_low=10.3 if "student_t" in opts else None,
            one_sample_ci_high=46.9 if "student_t" in opts else None,
            one_sample_d=0.727 if "student_t" in opts else None,
            one_sample_test_value=10.0,
            wilcoxon_w=55.0 if "wilcoxon" in opts else None,
            wilcoxon_p=0.00195 if "wilcoxon" in opts else None,
            wilcoxon_hl=9.25 if "wilcoxon" in opts else None,
            wilcoxon_ci_low=ci_low if "wilcoxon" in opts else None,
            wilcoxon_ci_high=ci_high if "wilcoxon" in opts else None,
            rank_biserial_r=1.0 if "wilcoxon" in opts else None,
        ),
    )


def test_one_sample_wilcoxon_matches_scipy_walsh_difference_scale() -> None:
    ds = parse_csv_bytes(SKEWED_CSV.encode("utf-8"), "skewed", "skewed.csv")
    res = SciPyStatsEngine().run_one_sample_ttest(
        ds,
        OneSampleTTestRequest(
            dataset_id="skewed",
            variable="score",
            test_value=10.0,
            options=OneSampleTTestOptions(wilcoxon=True),
        ),
    )
    assert [r.test_key for r in res.ttest_rows] == ["student", "wilcoxon"]
    assert res.diagnostics.normality_violated is True
    assert res.diagnostics.recommended_test == "wilcoxon"

    wx = res.ttest_rows[1]
    assert wx.test_name == "Wilcoxon W"
    assert wx.df is None
    assert wx.mean is None
    assert wx.sd is None
    assert wx.se is None
    assert wx.cohens_d is None
    assert wx.statistic == pytest.approx(55.0)
    diffs = np.array([1, 2, 3, 4, 5, 6, 7, 30, 53, 75], dtype=np.float64)
    ref = scipy_stats.wilcoxon(
        diffs, zero_method="wilcox", alternative="two-sided", method="auto"
    )
    assert wx.p_value == pytest.approx(float(ref.pvalue))
    assert wx.rank_biserial_r == pytest.approx(1.0)
    walsh = sorted((diffs[i] + diffs[j]) * 0.5 for i in range(10) for j in range(i, 10))
    expected_hl = float(np.median(walsh))
    assert wx.hl_diff == pytest.approx(expected_hl)
    assert wx.ci_low is not None and wx.ci_high is not None
    assert wx.ci_low <= wx.hl_diff <= wx.ci_high
    assert any(
        "difference scale" in note
        and f"implied pseudomedian = {10.0 + expected_hl:.3f}" in note
        for note in res.notes
    )
    assert res.compute_ms < 150.0


def test_one_sample_wilcoxon_zero_exclusions_small_n_and_all_zero_guard() -> None:
    plural_ds = parse_csv_bytes(
        b"score\n10\n12\n15\n10\n14\n9\n18\n25\n", "plural_z", "plural_z.csv"
    )
    plural_res = SciPyStatsEngine().run_one_sample_ttest(
        plural_ds,
        OneSampleTTestRequest(
            dataset_id="plural_z",
            variable="score",
            test_value=10.0,
            options=OneSampleTTestOptions(student_t=False, wilcoxon=True),
        ),
    )
    wx = plural_res.ttest_rows[0]
    assert wx.statistic == pytest.approx(20.0)
    assert wx.rank_biserial_r == pytest.approx((2.0 * 20.0) / 21.0 - 1.0)
    assert any(
        "2 values equal to the test value excluded" in n and "n_nonzero = 6" in n
        for n in plural_res.notes
    )

    singular_ds = parse_csv_bytes(
        b"score\n10\n12\n15\n14\n9\n18\n", "single_z", "single_z.csv"
    )
    singular_res = SciPyStatsEngine().run_one_sample_ttest(
        singular_ds,
        OneSampleTTestRequest(
            dataset_id="single_z",
            variable="score",
            test_value=10.0,
            options=OneSampleTTestOptions(student_t=False, wilcoxon=True),
        ),
    )
    assert any(
        "1 value equal to the test value excluded" in n and "n_nonzero = 5" in n
        for n in singular_res.notes
    )
    assert singular_res.ttest_rows[0].ci_low is None
    assert singular_res.ttest_rows[0].ci_high is None

    all_zero_ds = parse_csv_bytes(b"score\n10\n10\n10\n", "all_z", "all_z.csv")
    all_zero_res = SciPyStatsEngine().run_one_sample_ttest(
        all_zero_ds,
        OneSampleTTestRequest(
            dataset_id="all_z",
            variable="score",
            test_value=10.0,
            options=OneSampleTTestOptions(student_t=False, wilcoxon=True),
        ),
    )
    az = all_zero_res.ttest_rows[0]
    assert (az.statistic, az.p_value, az.hl_diff, az.rank_biserial_r) == (0.0, 1.0, 0.0, 0.0)
    assert az.ci_low is None and az.ci_high is None
    assert any("All 3 values equal the test value" in n for n in all_zero_res.notes)
    assert not any("Cohen's d is undefined" in n for n in all_zero_res.notes)


def test_one_sample_effect_coupling_matrix_and_strict_schema() -> None:
    ds = parse_csv_bytes(SKEWED_CSV.encode("utf-8"), "skewed", "skewed.csv")
    engine = SciPyStatsEngine()

    wx_only = engine.run_one_sample_ttest(
        ds,
        OneSampleTTestRequest(
            dataset_id="skewed",
            variable="score",
            test_value=10.0,
            options=OneSampleTTestOptions(student_t=False, wilcoxon=True, cohens_d=True),
        ),
    )
    assert wx_only.cohens_d is None
    assert wx_only.ttest_rows[0].rank_biserial_r == pytest.approx(1.0)
    assert "Cohen's d:" not in wx_only.python_syntax
    assert "Rank-Biserial r:" in wx_only.python_syntax

    const_wx_only = engine.run_one_sample_ttest(
        parse_csv_bytes(b"score\n5\n5\n5\n", "const", "const.csv"),
        OneSampleTTestRequest(
            dataset_id="const",
            variable="score",
            test_value=5.0,
            options=OneSampleTTestOptions(student_t=False, wilcoxon=True, cohens_d=True),
        ),
    )
    assert const_wx_only.cohens_d is None
    assert not any("Cohen's d is undefined" in n for n in const_wx_only.notes)

    d_only = engine.run_one_sample_ttest(
        ds,
        OneSampleTTestRequest(
            dataset_id="skewed",
            variable="score",
            test_value=10.0,
            options=OneSampleTTestOptions(student_t=False, wilcoxon=False, cohens_d=True),
        ),
    )
    assert d_only.ttest_rows == []
    expected_d = (28.6 - 10.0) / float(
        np.std([11, 12, 13, 14, 15, 16, 17, 40, 63, 85], ddof=1)
    )
    assert d_only.cohens_d == pytest.approx(expected_d)
    assert "Cohen's d:" in d_only.python_syntax

    with pytest.raises(ValidationError):
        OneSampleTTestOptions.model_validate({"wilcoxon": True, "extra_field": 1})
    with pytest.raises(ValidationError):
        OneSampleTTestRow.model_validate(
            {
                "test_key": "wilcoxon",
                "test_name": "Wilcoxon W",
                "statistic": 10.0,
                "p_value": 0.5,
                "unknown": 1,
            }
        )


def test_generated_one_sample_wilcoxon_syntax_executes_across_modes(tmp_path: Path) -> None:
    csv_path = tmp_path / "skewed.csv"
    csv_path.write_text(SKEWED_CSV, encoding="utf-8")
    ds = parse_csv_bytes(SKEWED_CSV.encode("utf-8"), "skewed", "skewed.csv")
    engine = SciPyStatsEngine()

    both = engine.run_one_sample_ttest(
        ds,
        OneSampleTTestRequest(
            dataset_id="skewed",
            variable="score",
            test_value=10.0,
            options=OneSampleTTestOptions(student_t=True, wilcoxon=True, cohens_d=True),
        ),
    )
    out_both = subprocess.run(
        [sys.executable, "-c", both.python_syntax, str(csv_path)],
        capture_output=True,
        text=True,
        check=True,
        timeout=20,
    ).stdout
    wx = both.ttest_rows[1]
    assert f"Wilcoxon W: W={wx.statistic:.1f}, p={wx.p_value:.5f}" in out_both
    assert f"HL={wx.hl_diff:.3f}" in out_both
    assert f"95% CI=[{wx.ci_low:.2f}, {wx.ci_high:.2f}]" in out_both
    assert f"Rank-Biserial r: {wx.rank_biserial_r:.3f}" in out_both
    assert f"Implied pseudomedian: {10.0 + wx.hl_diff:.3f}" in out_both
    assert "Cohen's d:" in out_both

    wx_only = engine.run_one_sample_ttest(
        ds,
        OneSampleTTestRequest(
            dataset_id="skewed",
            variable="score",
            test_value=10.0,
            options=OneSampleTTestOptions(student_t=False, wilcoxon=True, cohens_d=True),
        ),
    )
    out_wx = subprocess.run(
        [sys.executable, "-c", wx_only.python_syntax, str(csv_path)],
        capture_output=True,
        text=True,
        check=True,
        timeout=20,
    ).stdout
    assert "Cohen's d:" not in out_wx
    assert f"Wilcoxon W: W={wx.statistic:.1f}, p={wx.p_value:.5f}" in out_wx
    assert f"Implied pseudomedian: {10.0 + wx.hl_diff:.3f}" in out_wx

    study = DatasetRegistry().get("study_habits")
    assert study is not None
    habits_res = engine.run_one_sample_ttest(
        study,
        OneSampleTTestRequest(
            dataset_id="study_habits",
            variable="exam_score",
            test_value=75.0,
            options=OneSampleTTestOptions(wilcoxon=True),
        ),
    )
    assert [r.test_key for r in habits_res.ttest_rows] == ["student", "wilcoxon"]


def test_one_sample_wilcoxon_explain_matrix_cache_and_prompts() -> None:
    placeholder_re = re.compile(r"\{[a-zA-Z_][a-zA-Z0-9_]*\}")
    for target_id, _, _, _ in WILCOXON_TARGET_IDS:
        assert target_id in SEED_STATIC_CONCEPTS
        for normality_violated in (False, True):
            for cfg in DEPTH_CONFIGS:
                payload = _wx_payload(target_id, cfg, normality_violated=normality_violated)
                text = build_context_aware_fallback(payload)
                assert text
                assert not placeholder_re.search(text), (target_id, cfg, text)
                if resolve_explanation_depth(payload) == ExplanationDepth.ELI5:
                    assert len(text.split()) <= 45, (target_id, cfg, text)
                    for pattern in WILCOXON_JARGON_RE:
                        rx = (
                            re.compile(pattern, re.IGNORECASE)
                            if isinstance(pattern, str)
                            else pattern
                        )
                        assert not rx.search(text), (target_id, cfg, pattern, text)

    hl_std = build_context_aware_fallback(
        _wx_payload("one_sample.results.wilcoxon.hl_diff", ("initial", "none", 0))
    )
    assert "Hodges-Lehmann pseudomedian (Hodges-Lehmann pseudomedian)" not in hl_std
    assert "median Walsh gap from test value" in hl_std

    ci_eli5 = build_context_aware_fallback(
        _wx_payload("one_sample.results.wilcoxon.ci", ("confused", "simpler", 0))
    )
    ci_bridge = build_context_aware_fallback(
        _wx_payload("one_sample.results.wilcoxon.ci", ("partial", "none", 0))
    )
    assert "zero" in ci_eli5.lower() and "the target" not in ci_eli5.lower()
    assert "zero" in ci_bridge.lower() and "the target" not in ci_bridge.lower()

    badge_std = build_context_aware_fallback(
        _wx_payload(
            "one_sample.assumptions.shapiro.badge",
            ("initial", "none", 0),
            normality_violated=True,
        )
    )
    assert badge_std.count("Shapiro-Wilk") == 1

    wx_only_effect = build_context_aware_fallback(
        _wx_payload(
            "one_sample.option.cohens_d",
            ("understand", "none", 0),
            options_enabled=["wilcoxon", "cohens_d"],
        )
    )
    assert "Rank-Biserial r is 1.00" in wx_only_effect
    assert "not computed" not in wx_only_effect

    small_ci_text = build_context_aware_fallback(
        _wx_payload(
            "one_sample.results.wilcoxon.ci",
            ("understand", "none", 0),
            ci_low=None,
            ci_high=None,
        )
    )
    assert "needs m >= 6" in small_ci_text

    sys_prompt, user_prompt = build_explain_prompts(
        _wx_payload("one_sample.results.wilcoxon.w", ("initial", "none", 0), language="id")
    )
    assert "wilcoxon_w" in sys_prompt
    assert "W," in sys_prompt
    assert "difference scale" in sys_prompt
    assert "Bahasa Indonesia" in sys_prompt
    assert "Bahasa Indonesia" in user_prompt

    eli5_prompt, _ = build_explain_prompts(
        _wx_payload("one_sample.results.wilcoxon.w", ("confused", "simpler", 2))
    )
    assert "never say Wilcoxon" in eli5_prompt
