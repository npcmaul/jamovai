from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path
from typing import Any, get_args

import numpy as np
import pytest

from app.explain import (
    anova_fallback,
    chi_square_fallback,
    correlation_fallback,
    descriptives_fallback,
    one_sample_fallback,
    paired_fallback,
)
from app.explain.fallback import _explain_generic_ui_text, build_context_aware_fallback
from app.schemas.anova import OneWayAnovaOptions, OneWayAnovaRequest
from app.schemas.descriptives import DescriptivesOptions, DescriptivesRequest
from app.schemas.explain import (
    ExplainAnalysisSummary,
    ExplainContextPayload,
    ExplainDiagnosticsSummary,
    ExplainGroupSummary,
    ExplainResultsSummary,
    ExplainTarget,
)
from app.schemas.one_sample_ttest import OneSampleTTestOptions, OneSampleTTestRequest
from app.schemas.paired_ttest import PairedTTestOptions, PairedTTestRequest
from app.schemas.stats import IndependentTTestOptions, IndependentTTestRequest
from app.stats import anova
from app.stats.datasets import parse_csv_bytes
from app.stats.engine import SciPyStatsEngine

REPO_ROOT = Path(__file__).resolve().parents[2]
BACKEND_ROOT = REPO_ROOT / "backend"
FRONTEND_SRC = REPO_ROOT / "frontend" / "src"

SUPPRESSION_RE = re.compile(r"#\s*(?:type:\s*" + r"ignore|no" + r"qa\b)")
EXPLAIN_PREFIXES = (
    "ttest",
    "descriptives",
    "anova",
    "paired",
    "one_sample",
    "correlation",
    "chi_square",
    "syntax",
    "workspace",
)
PREFIXED_LITERAL_RE = re.compile(
    r'["\']((?:' + "|".join(EXPLAIN_PREFIXES) + r')\.[a-zA-Z0-9_.-]+)["\']'
)
QUOTED_LITERAL_RE = re.compile(r'^(?:"([^"]+)"|\'([^\']+)\')$')
OBJECT_EXPLAIN_ID_RE = re.compile(r"""['"]data-explain-id['"]\s*:""")
KNOWN_SPREAD_HELPERS: dict[str, tuple[str, ...]] = {
    "AnovaPane.tsx": ("explainCellProps",),
    "ChiSquareOptionsPanel.tsx": ("optEx",),
    "ChiSquarePane.tsx": ("ex",),
}
KNOWN_DYNAMIC_PATTERNS = {
    "AnalysisChrome.tsx": {"explainId"},
    "AnovaPane.tsx": {
        "`${prefix}.f`",
        "`${prefix}.df1`",
        'row.test_key === "welch" ? "anova.results.welch.df2" : `${prefix}.df2`',
        "`${prefix}.p`",
        "statId",
        "df1Id",
        "df2Id",
        "pId",
        "explainId",
    },
    "BoxplotSVG.tsx": {"spreadId", "medianId"},
    "ChiSquareOptionsPanel.tsx": {"explainId"},
    "ChiSquarePane.tsx": {
        "`chi_square.results.${metric}`",
        "`chi_square.tests.${row.test_key}`",
        "`chi_square.tests.${row.test_key}.p`",
        "`chi_square.nominal.${row.key}`",
    },
    "CorrelationMatrixPane.tsx": {"ex.id"},
    "DescriptivesPane.tsx": {"id"},
    "OptionCheckboxGroup.tsx": {"item.explainId"},
    "OneSampleTTestPane.tsx": {"statId", "dfId", "pId", "locId", "ciId", "effectId"},
    "PairedTTestPane.tsx": {"statId", "dfId", "pId", "diffId", "ciId", "effectId"},
    "ResultsPane.tsx": {"statId", "dfId", "pId", "diffId", "ciId", "effectId", "explainId"},
}
EXPANDED_DYNAMIC_IDS = {
    *(
        f"anova.results.{test_key}.{stat}"
        for test_key in ("fisher", "welch")
        for stat in ("f", "df1", "df2", "p")
    ),
    *(
        f"anova.results.kruskal.{stat}"
        for stat in ("h", "df", "p", "epsilon_sq")
    ),
    "anova.posthoc.tukey.p",
    "anova.posthoc.games_howell.p",
    "anova.posthoc.dscf.p",
    *(
        f"{prefix}.plot.boxplot{suffix}"
        for prefix in ("ttest", "descriptives", "anova", "paired", "one_sample")
        for suffix in ("", ".median")
    ),
    "correlation.results.n",
    "correlation.results.ci",
    *(
        f"correlation.results.{method}{suffix}"
        for method in ("pearson", "spearman", "kendall")
        for suffix in ("", ".p")
    ),
    *(
        f"descriptives.stat.{key}"
        for key in ("n", "missing", "mean", "median", "sd", "se", "min", "max", "q1", "q3", "iqr")
    ),
    *(
        f"one_sample.results.{stat}"
        for stat in ("t", "df", "p", "mean", "sd", "se", "ci", "cohens_d")
    ),
    *(
        f"one_sample.results.wilcoxon.{stat}"
        for stat in ("w", "p", "hl_diff", "ci", "rank_biserial_r")
    ),
    "one_sample.assumptions.shapiro.badge",
    "one_sample.option.wilcoxon",
    *(f"paired.results.student.{stat}" for stat in ("t", "df", "p")),
    "paired.results.mean_diff",
    "paired.results.ci",
    "paired.results.cohens_d",
    *(
        f"paired.results.wilcoxon.{stat}"
        for stat in ("w", "p", "hl_diff", "ci", "rank_biserial_r")
    ),
    *(
        f"ttest.results.{test_key}.{stat}"
        for test_key in ("student", "welch")
        for stat in ("t", "df", "p", "cohens_d")
    ),
    *(
        f"ttest.results.mann_whitney.{stat}"
        for stat in ("u", "p", "hl_diff", "ci", "rank_biserial_r")
    ),
    *(
        f"chi_square.results.{metric}"
        for metric in ("observed", "expected", "row_percent", "col_percent", "total_percent")
    ),
    *(
        f"chi_square.tests.{test_key}{suffix}"
        for test_key in ("pearson", "continuity_correction", "likelihood_ratio", "fisher_exact")
        for suffix in ("", ".p")
    ),
    *(
        f"chi_square.nominal.{key}"
        for key in ("phi", "cramers_v", "contingency_coefficient")
    ),
}
NON_ANALYSIS_UI_IDS = {"workspace.controls.collapse"}
ALL_TEST_IDS: tuple[str, ...] = get_args(ExplainAnalysisSummary.model_fields["test_id"].annotation)


def _make_payload(test_id: str, target_id: str) -> ExplainContextPayload:
    extra: dict[str, Any] = {}
    if test_id == "independent_ttest":
        extra["results_summary"] = ExplainResultsSummary(
            student_t=-2.26,
            student_df=46.0,
            student_p=0.029,
            welch_t=-2.26,
            welch_df=33.83,
            welch_p=0.031,
            cohens_d=-0.65,
            mann_whitney_u=195.5,
            mann_whitney_p=0.058,
            mann_whitney_hl_diff=-6.1,
            mann_whitney_ci_low=-12.6,
            mann_whitney_ci_high=0.2,
            rank_biserial_r=-0.321,
        )
        extra["diagnostics"] = ExplainDiagnosticsSummary(
            levene_p=0.008,
            equal_variance_violated=True,
            shapiro_p_min=0.41,
            normality_violated=False,
            recommended_test="welch",
        )
    return ExplainContextPayload(
        request_id="req_s40_contract",
        mode="spoken_concise",
        user_level="beginner",
        audio_enabled=False,
        comprehension_tier="initial",
        refinement_direction="none",
        revision_step=3,
        dataset_loaded=True,
        target=ExplainTarget(
            id=target_id,
            kind="table_cell",
            label="plain ui cell",
            value=0.031,
            parent_component="Contract Check",
        ),
        analysis=ExplainAnalysisSummary(
            test_id=test_id,
            dependent_var="exam_score",
            grouping_var="study_method",
            group_order=["Crammed", "Spaced"],
            n_used=48,
            n_missing=0,
            groups=[
                ExplainGroupSummary(name="Crammed", n=24, mean=75.8, sd=14.0, median=76.0),
                ExplainGroupSummary(name="Spaced", n=24, mean=83.01, sd=7.01, median=81.7),
            ],
            options_enabled=["student_t", "welch_t", "levene", "shapiro_wilk", "cohens_d"],
        ),
        **extra,
    )


def _extract_brace_exprs(text: str, attr: str) -> list[str]:
    exprs: list[str] = []
    marker = f"{attr}={{"
    start = 0
    while True:
        idx = text.find(marker, start)
        if idx == -1:
            return exprs
        pos = idx + len(marker)
        depth = 1
        while pos < len(text) and depth > 0:
            if text[pos] == "{":
                depth += 1
            elif text[pos] == "}":
                depth -= 1
            pos += 1
        exprs.append(" ".join(text[idx + len(marker) : pos - 1].split()))
        start = pos


def _extract_call_first_args(text: str, helper_name: str) -> list[str]:
    args: list[str] = []
    pattern = re.compile(rf"(?<![.\w]){re.escape(helper_name)}\s*\(")
    for match in pattern.finditer(text):
        if text[: match.start()].rstrip().endswith("function"):
            continue
        pos = match.end()
        depth = 0
        quote: str | None = None
        escaped = False
        while pos < len(text):
            ch = text[pos]
            if quote is not None:
                if escaped:
                    escaped = False
                elif ch == "\\":
                    escaped = True
                elif ch == quote:
                    quote = None
            elif ch in ("'", '"', "`"):
                quote = ch
            elif ch in "([{":
                depth += 1
            elif ch in ")]}":
                if depth == 0:
                    break
                depth -= 1
            elif ch == "," and depth == 0:
                break
            pos += 1
        args.append(" ".join(text[match.end() : pos].split()))
    return args


def _collect_frontend_explain_ids() -> set[str]:
    emitted: set[str] = set()
    for path in sorted(FRONTEND_SRC.rglob("*.ts")) + sorted(FRONTEND_SRC.rglob("*.tsx")):
        text = path.read_text(encoding="utf-8")
        for match in re.finditer(r'data-explain-id="([^"]+)"', text):
            emitted.add(match.group(1))
        for match in re.finditer(r'explainId\s*[:=]\s*"([^"]+)"', text):
            emitted.add(match.group(1))
        for match in PREFIXED_LITERAL_RE.finditer(text):
            emitted.add(match.group(1))
        if OBJECT_EXPLAIN_ID_RE.search(text):
            assert (
                path.name in KNOWN_SPREAD_HELPERS
            ), f"Unregistered data-explain-id spread helper in {path.name}"
        for helper_name in KNOWN_SPREAD_HELPERS.get(path.name, ()):
            for arg in _extract_call_first_args(text, helper_name):
                literal = QUOTED_LITERAL_RE.match(arg)
                if literal is not None:
                    emitted.add(literal.group(1) or literal.group(2))
                else:
                    allowed = KNOWN_DYNAMIC_PATTERNS.get(path.name, set())
                    assert arg in allowed, (
                        f"Unexpected dynamic {helper_name}(...) explain id in {path.name}: {arg}"
                    )
        for expr in _extract_brace_exprs(text, "data-explain-id"):
            allowed = KNOWN_DYNAMIC_PATTERNS.get(path.name, set())
            assert expr in allowed, f"Unexpected dynamic data-explain-id in {path.name}: {expr}"
    emitted.update(EXPANDED_DYNAMIC_IDS)
    return emitted


def _run_syntax(code: str, csv_path: Path) -> str:
    proc = subprocess.run(
        [sys.executable, "-c", code, str(csv_path)],
        capture_output=True,
        text=True,
        check=True,
        timeout=20,
    )
    return proc.stdout


def test_no_python_lint_or_type_suppressions_in_backend() -> None:
    hits: list[str] = []
    for folder in (BACKEND_ROOT / "app", BACKEND_ROOT / "tests"):
        for path in sorted(folder.rglob("*.py")):
            for lineno, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
                if SUPPRESSION_RE.search(line):
                    hits.append(f"{path.relative_to(REPO_ROOT)}:{lineno}: {line.strip()}")
    assert hits == []


def test_all_frontend_explain_ids_resolve_to_dedicated_fallbacks() -> None:
    emitted = _collect_frontend_explain_ids()
    assert "anova.results.welch.df1" in emitted
    assert "anova.results.kruskal.h" in emitted
    assert "anova.results.kruskal.df" in emitted
    assert "anova.results.kruskal.p" in emitted
    assert "anova.results.kruskal.epsilon_sq" in emitted
    assert "anova.posthoc.dscf.p" in emitted
    assert "anova.assumptions.shapiro.badge" in emitted
    assert "anova.option.kruskal" in emitted
    assert "anova.option.dscf" in emitted
    assert "anova.assumptions.shapiro.group" in emitted
    assert "ttest.option.mann_whitney" in emitted
    assert "ttest.assumptions.shapiro.badge" in emitted
    assert "ttest.results.mann_whitney.rank_biserial_r" in emitted
    assert "paired.option.wilcoxon" in emitted
    assert "paired.assumptions.shapiro.badge" in emitted
    assert "paired.results.wilcoxon.rank_biserial_r" in emitted
    assert "one_sample.option.wilcoxon" in emitted
    assert "one_sample.assumptions.shapiro.badge" in emitted
    assert "one_sample.results.wilcoxon.hl_diff" in emitted
    assert "one_sample.results.wilcoxon.rank_biserial_r" in emitted
    assert "chi_square.control.rows" in emitted
    assert "chi_square.control.columns" in emitted

    resolvers = {
        "descriptives.": descriptives_fallback._resolve_concept_key,
        "anova.": anova_fallback._resolve_key,
        "paired.": paired_fallback._resolve_key,
        "one_sample.": one_sample_fallback._resolve_key,
        "correlation.": correlation_fallback._resolve_key,
        "chi_square.": chi_square_fallback._resolve_key,
    }

    unresolved: list[str] = []
    for target_id in sorted(emitted):
        if target_id in NON_ANALYSIS_UI_IDS:
            continue
        if target_id.startswith("syntax."):
            for test_id in ALL_TEST_IDS:
                text = build_context_aware_fallback(_make_payload(test_id, target_id))
                assert "by  using" not in text
                assert text.strip()
            continue
        if target_id.startswith("ttest."):
            payload = _make_payload("independent_ttest", target_id)
            dedicated = build_context_aware_fallback(payload)
            generic = _explain_generic_ui_text(payload, 3)
            if dedicated == generic:
                unresolved.append(target_id)
            continue
        matched_prefix = next((p for p in resolvers if target_id.startswith(p)), None)
        if matched_prefix is None or resolvers[matched_prefix](target_id) is None:
            unresolved.append(target_id)

    assert unresolved == []


def test_constant_decimal_samples_prevent_float64_rounding_dust(tmp_path: Path) -> None:
    engine = SciPyStatsEngine()

    equal_ind_csv = (
        "score,grp\n"
        "0.1,A\n0.1,A\n0.1,A\n"
        "0.1,B\n0.1,B\n0.1,B\n"
    )
    equal_ind_ds = parse_csv_bytes(equal_ind_csv.encode("utf-8"), "ind_eq", "ind_eq.csv")
    equal_ind_res = engine.run_independent_ttest(
        equal_ind_ds,
        IndependentTTestRequest(
            dataset_id="ind_eq",
            dependent_var="score",
            grouping_var="grp",
            options=IndependentTTestOptions(
                student_t=True,
                welch_t=True,
                levene=True,
                shapiro_wilk=True,
                cohens_d=True,
                boxplot=True,
                mann_whitney=True,
            ),
        ),
    )
    assert [row.statistic for row in equal_ind_res.ttest_rows] == [0.0, 0.0, 4.5]
    assert [row.p_value for row in equal_ind_res.ttest_rows] == [1.0, 1.0, 1.0]
    assert [row.se_diff for row in equal_ind_res.ttest_rows] == [0.0, 0.0, None]
    assert [row.cohens_d for row in equal_ind_res.ttest_rows] == [0.0, 0.0, None]
    assert equal_ind_res.ttest_rows[2].mean_diff == 0.0
    assert equal_ind_res.ttest_rows[2].ci_low is None
    assert equal_ind_res.ttest_rows[2].ci_high is None
    assert equal_ind_res.ttest_rows[2].rank_biserial_r == 0.0
    assert [d.sd for d in equal_ind_res.descriptives] == [0.0, 0.0]
    assert equal_ind_res.assumptions.levene is not None
    assert equal_ind_res.assumptions.levene.p_value == 1.0
    assert equal_ind_res.assumptions.shapiro_wilk is not None
    assert equal_ind_res.assumptions.shapiro_wilk.p_min == 1.0

    equal_ind_path = tmp_path / "ind_eq.csv"
    equal_ind_path.write_text(equal_ind_csv, encoding="utf-8")
    ind_out = _run_syntax(equal_ind_res.python_syntax, equal_ind_path)
    assert "Student's t: t=0.000, df=4, p=1.00000" in ind_out
    assert "Welch's t: t=0.000, df=4.00, p=1.00000" in ind_out
    assert "Mann-Whitney U: U=4.5, p=1.00000, HL=0.000, 95% CI=NA" in ind_out
    assert "Rank-Biserial r: 0.000" in ind_out

    unequal_ind_csv = (
        "score,grp\n"
        "0.1,A\n0.1,A\n0.1,A\n"
        "0.2,B\n0.2,B\n0.2,B\n"
    )
    unequal_ind_ds = parse_csv_bytes(unequal_ind_csv.encode("utf-8"), "ind_neq", "ind_neq.csv")
    unequal_mw_res = engine.run_independent_ttest(
        unequal_ind_ds,
        IndependentTTestRequest(
            dataset_id="ind_neq",
            dependent_var="score",
            grouping_var="grp",
            options=IndependentTTestOptions(
                student_t=False,
                welch_t=False,
                cohens_d=True,
                mann_whitney=True,
            ),
        ),
    )
    mw_neq = unequal_mw_res.ttest_rows[0]
    assert mw_neq.test_key == "mann_whitney"
    assert mw_neq.statistic == 0.0
    assert np.isfinite(mw_neq.p_value)
    assert mw_neq.mean_diff == pytest.approx(-0.1)
    assert mw_neq.rank_biserial_r == -1.0
    with pytest.raises(ValueError, match="zero variance"):
        engine.run_independent_ttest(
            unequal_ind_ds,
            IndependentTTestRequest(
                dataset_id="ind_neq",
                dependent_var="score",
                grouping_var="grp",
                options=IndependentTTestOptions(student_t=True, welch_t=False),
            ),
        )
    with pytest.raises(ValueError, match="zero variance"):
        engine.run_independent_ttest(
            unequal_ind_ds,
            IndependentTTestRequest(
                dataset_id="ind_neq",
                dependent_var="score",
                grouping_var="grp",
                options=IndependentTTestOptions(student_t=False, welch_t=True),
            ),
        )

    unequal_paired_csv = "a,b\n0.2,0.1\n0.2,0.1\n0.2,0.1\n"
    unequal_paired_ds = parse_csv_bytes(
        unequal_paired_csv.encode("utf-8"),
        "pair_neq",
        "pair_neq.csv",
    )
    with pytest.raises(ValueError, match="paired difference is identical and non-zero"):
        engine.run_paired_ttest(
            unequal_paired_ds,
            PairedTTestRequest(dataset_id="pair_neq", variable_1="a", variable_2="b"),
        )
    unequal_wx_res = engine.run_paired_ttest(
        unequal_paired_ds,
        PairedTTestRequest(
            dataset_id="pair_neq",
            variable_1="a",
            variable_2="b",
            options=PairedTTestOptions(student_t=False, wilcoxon=True),
        ),
    )
    assert unequal_wx_res.ttest_rows[0].test_key == "wilcoxon"
    assert unequal_wx_res.ttest_rows[0].statistic == 6.0
    assert unequal_wx_res.ttest_rows[0].p_value == pytest.approx(0.25)
    assert unequal_wx_res.ttest_rows[0].mean_diff == pytest.approx(0.1)
    assert unequal_wx_res.ttest_rows[0].ci_low is None
    assert unequal_wx_res.ttest_rows[0].rank_biserial_r == 1.0
    unequal_paired_path = tmp_path / "pair_neq.csv"
    unequal_paired_path.write_text(unequal_paired_csv, encoding="utf-8")
    unequal_paired_out = _run_syntax(unequal_wx_res.python_syntax, unequal_paired_path)
    assert "Wilcoxon W: W=6.0, p=0.25000, HL=0.100, 95% CI=NA" in unequal_paired_out
    assert "Rank-Biserial r: 1.000" in unequal_paired_out

    equal_paired_csv = "a,b\n0.1,0.1\n0.1,0.1\n0.1,0.1\n"
    equal_paired_ds = parse_csv_bytes(equal_paired_csv.encode("utf-8"), "pair_eq", "pair_eq.csv")
    equal_paired_res = engine.run_paired_ttest(
        equal_paired_ds,
        PairedTTestRequest(
            dataset_id="pair_eq",
            variable_1="a",
            variable_2="b",
            options=PairedTTestOptions(
                student_t=True,
                wilcoxon=True,
                cohens_d=True,
                shapiro_wilk=True,
                descriptives=True,
                boxplot=True,
            ),
        ),
    )
    assert equal_paired_res.ttest_rows[0].statistic == 0.0
    assert equal_paired_res.ttest_rows[0].p_value == 1.0
    assert equal_paired_res.ttest_rows[0].sd_diff == 0.0
    assert equal_paired_res.ttest_rows[0].se_diff == 0.0
    assert equal_paired_res.ttest_rows[0].cohens_d is None
    assert equal_paired_res.ttest_rows[1].test_key == "wilcoxon"
    assert equal_paired_res.ttest_rows[1].statistic == 0.0
    assert equal_paired_res.ttest_rows[1].p_value == 1.0
    assert equal_paired_res.ttest_rows[1].mean_diff == 0.0
    assert equal_paired_res.ttest_rows[1].ci_low is None
    assert equal_paired_res.ttest_rows[1].ci_high is None
    assert equal_paired_res.ttest_rows[1].rank_biserial_r == 0.0
    equal_paired_path = tmp_path / "pair_eq.csv"
    equal_paired_path.write_text(equal_paired_csv, encoding="utf-8")
    paired_out = _run_syntax(equal_paired_res.python_syntax, equal_paired_path)
    assert "Difference: mean=0.000, sd=0.000, se=0.000" in paired_out
    assert "Student's t: t=0.000, df=2, p=1.00000" in paired_out
    assert "Wilcoxon W: W=0.0, p=1.00000, HL=0.000, 95% CI=NA" in paired_out
    assert "Rank-Biserial r: 0.000" in paired_out

    one_sample_csv = "score\n0.1\n0.1\n0.1\n"
    one_sample_ds = parse_csv_bytes(one_sample_csv.encode("utf-8"), "os_eq", "os_eq.csv")
    one_sample_res = engine.run_one_sample_ttest(
        one_sample_ds,
        OneSampleTTestRequest(
            dataset_id="os_eq",
            variable="score",
            test_value=0.1,
            options=OneSampleTTestOptions(
                student_t=True,
                cohens_d=True,
                shapiro_wilk=True,
                descriptives=True,
                boxplot=True,
            ),
        ),
    )
    assert one_sample_res.ttest_rows[0].statistic == 0.0
    assert one_sample_res.ttest_rows[0].p_value == 1.0
    assert one_sample_res.variable_sd == 0.0
    assert one_sample_res.ttest_rows[0].sd == 0.0
    assert one_sample_res.ttest_rows[0].se == 0.0
    assert one_sample_res.descriptives[0].sd == 0.0
    assert one_sample_res.descriptives[0].se == 0.0
    one_sample_path = tmp_path / "os_eq.csv"
    one_sample_path.write_text(one_sample_csv, encoding="utf-8")
    one_sample_out = _run_syntax(one_sample_res.python_syntax, one_sample_path)
    assert "Student's t: t=0.000, df=2, p=1.00000" in one_sample_out

    with pytest.raises(ValueError, match="differs from the test value"):
        engine.run_one_sample_ttest(
            one_sample_ds,
            OneSampleTTestRequest(dataset_id="os_eq", variable="score", test_value=0.2),
        )

    os_const_res = engine.run_one_sample_ttest(
        one_sample_ds,
        OneSampleTTestRequest(
            dataset_id="os_eq",
            variable="score",
            test_value=0.1,
            options=OneSampleTTestOptions(
                student_t=True, wilcoxon=True, cohens_d=True, shapiro_wilk=True
            ),
        ),
    )
    assert [r.test_key for r in os_const_res.ttest_rows] == ["student", "wilcoxon"]
    ox = os_const_res.ttest_rows[1]
    assert ox.statistic == 0.0
    assert ox.p_value == 1.0
    assert ox.hl_diff == 0.0
    assert ox.ci_low is None
    assert ox.ci_high is None
    assert ox.rank_biserial_r == 0.0
    assert os_const_res.diagnostics.recommended_test == "student"
    assert any("All 3 values equal the test value" in n for n in os_const_res.notes)
    os_const_out = _run_syntax(os_const_res.python_syntax, one_sample_path)
    assert "Student's t: t=0.000, df=2, p=1.00000" in os_const_out
    assert "Wilcoxon W: W=0.0, p=1.00000, HL=0.000, 95% CI=NA" in os_const_out
    assert "Rank-Biserial r: 0.000" in os_const_out
    assert "Implied pseudomedian: 0.100" in os_const_out
    assert "Cohen's d:" in os_const_out

    os_wx_only = engine.run_one_sample_ttest(
        one_sample_ds,
        OneSampleTTestRequest(
            dataset_id="os_eq",
            variable="score",
            test_value=0.2,
            options=OneSampleTTestOptions(
                student_t=False, wilcoxon=True, cohens_d=True, shapiro_wilk=False
            ),
        ),
    )
    assert [r.test_key for r in os_wx_only.ttest_rows] == ["wilcoxon"]
    assert os_wx_only.cohens_d is None
    assert os_wx_only.ttest_rows[0].statistic == 0.0
    assert os_wx_only.ttest_rows[0].p_value == pytest.approx(0.25)
    assert os_wx_only.ttest_rows[0].hl_diff == pytest.approx(-0.1)
    assert os_wx_only.ttest_rows[0].ci_low is None
    assert os_wx_only.ttest_rows[0].rank_biserial_r == pytest.approx(-1.0)
    os_wx_out = _run_syntax(os_wx_only.python_syntax, one_sample_path)
    assert "Cohen's d:" not in os_wx_out
    assert "Wilcoxon W: W=0.0, p=0.25000, HL=-0.100, 95% CI=NA" in os_wx_out
    assert "Rank-Biserial r: -1.000" in os_wx_out
    assert "Implied pseudomedian: 0.100" in os_wx_out
    assert not any("Cohen's d is undefined" in n for n in os_wx_only.notes)

    desc_res = engine.run_descriptives(
        one_sample_ds,
        DescriptivesRequest(
            dataset_id="os_eq",
            variables=["score"],
            options=DescriptivesOptions(sd=True, se=True, shapiro_wilk=True, boxplot=True),
        ),
    )
    assert desc_res.rows[0].sd == 0.0
    assert desc_res.rows[0].se == 0.0
    desc_out = _run_syntax(desc_res.python_syntax, one_sample_path)
    assert "sd=0.000" in desc_out
    assert "se=0.000" in desc_out

    equal_anova_csv = (
        "score,grp\n"
        "0.1,A\n0.1,A\n0.1,A\n"
        "0.1,B\n0.1,B\n0.1,B\n"
        "0.1,C\n0.1,C\n0.1,C\n"
    )
    equal_anova_ds = parse_csv_bytes(equal_anova_csv.encode("utf-8"), "anova_eq", "anova_eq.csv")
    equal_anova_res = engine.run_one_way_anova(
        equal_anova_ds,
        OneWayAnovaRequest(
            dataset_id="anova_eq",
            dependent_var="score",
            grouping_var="grp",
            options=OneWayAnovaOptions(
                fisher=True,
                welch=True,
                effect_size=True,
                levene=True,
                shapiro_wilk=True,
                tukey=True,
                games_howell=True,
                boxplot=True,
            ),
        ),
    )
    assert [row.test_key for row in equal_anova_res.anova_rows] == ["fisher"]
    fisher_row = equal_anova_res.anova_rows[0]
    assert fisher_row.f == 0.0
    assert fisher_row.p_value == 1.0
    assert fisher_row.eta_sq == 0.0
    assert fisher_row.omega_sq == 0.0
    assert equal_anova_res.assumptions.levene is not None
    assert equal_anova_res.assumptions.levene.statistic == 0.0
    assert equal_anova_res.assumptions.levene.p_value == 1.0
    assert equal_anova_res.assumptions.levene.violated is False
    assert equal_anova_res.assumptions.shapiro_wilk is not None
    assert equal_anova_res.assumptions.shapiro_wilk.residuals_statistic == 1.0
    assert equal_anova_res.assumptions.shapiro_wilk.residuals_p_value == 1.0
    assert equal_anova_res.assumptions.shapiro_wilk.residuals_violated is False
    assert equal_anova_res.assumptions.shapiro_wilk.p_min == 1.0
    assert equal_anova_res.assumptions.shapiro_wilk.violated is False
    assert [d.mean for d in equal_anova_res.descriptives] == [0.1, 0.1, 0.1]
    assert [d.sd for d in equal_anova_res.descriptives] == [0.0, 0.0, 0.0]
    assert len(equal_anova_res.post_hoc) == 3
    assert all(
        row.method == "tukey"
        and row.mean_diff == 0.0
        and row.se == 0.0
        and row.t == 0.0
        and row.p_value == 1.0
        for row in equal_anova_res.post_hoc
    )
    equal_anova_path = tmp_path / "anova_eq.csv"
    equal_anova_path.write_text(equal_anova_csv, encoding="utf-8")
    anova_out = _run_syntax(equal_anova_res.python_syntax, equal_anova_path)
    assert "Fisher's F: F=0.000, df=(2, 6), p=1.00000" in anova_out
    assert "eta squared: 0.000, omega squared: 0.000" in anova_out
    assert "Welch's F: NA (a group has zero variance)" in anova_out
    assert "Games-Howell: NA (a group has zero variance)" in anova_out
    assert "Levene (mean): F=0.000, df=(2, 6), p=1.00000" in anova_out
    assert "Shapiro-Wilk residuals: W=1.000, p=1.00000" in anova_out
    assert "Tukey A - B: diff=0.000, t=0.000, p=1.00000" in anova_out

    unequal_anova_csv = (
        "score,grp\n"
        "0.1,A\n0.1,A\n0.1,A\n"
        "0.2,B\n0.2,B\n0.2,B\n"
        "0.3,C\n0.3,C\n0.3,C\n"
    )
    unequal_anova_ds = parse_csv_bytes(
        unequal_anova_csv.encode("utf-8"),
        "anova_neq",
        "anova_neq.csv",
    )
    with pytest.raises(ValueError, match="Every group has zero variance with different means"):
        engine.run_one_way_anova(
            unequal_anova_ds,
            OneWayAnovaRequest(dataset_id="anova_neq", dependent_var="score", grouping_var="grp"),
        )
    shapiro_neq = anova._shapiro(
        ["A", "B", "C"],
        [np.array([0.1] * 3), np.array([0.2] * 3), np.array([0.3] * 3)],
    )
    assert shapiro_neq is not None
    assert shapiro_neq.residuals_statistic == 1.0
    assert shapiro_neq.residuals_p_value == 1.0
    assert shapiro_neq.residuals_violated is False
