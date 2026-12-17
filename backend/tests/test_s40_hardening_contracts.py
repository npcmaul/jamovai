from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path
from typing import Any, get_args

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
from app.stats.datasets import parse_csv_bytes
from app.stats.engine import SciPyStatsEngine

REPO_ROOT = Path(__file__).resolve().parents[2]
BACKEND_ROOT = REPO_ROOT / "backend"
FRONTEND_SRC = REPO_ROOT / "frontend" / "src"

SUPPRESSION_RE = re.compile(r"#\s*(?:type:\s*" + r"ignore|no" + r"qa\b)")
KNOWN_DYNAMIC_PATTERNS = {
    "AnalysisChrome.tsx": {"explainId"},
    "AnovaPane.tsx": {
        "`${prefix}.f`",
        "`${prefix}.df1`",
        'row.test_key === "welch" ? "anova.results.welch.df2" : `${prefix}.df2`',
        "`${prefix}.p`",
        "explainId",
    },
    "BoxplotSVG.tsx": {"spreadId", "medianId"},
    "CorrelationMatrixPane.tsx": {"ex.id"},
    "DescriptivesPane.tsx": {"id"},
    "OneSampleTTestPane.tsx": {"id"},
    "OptionCheckboxGroup.tsx": {"item.explainId"},
    "ResultsPane.tsx": {"tId", "dfId", "pId", "dId"},
}
EXPANDED_DYNAMIC_IDS = {
    *(
        f"anova.results.{test_key}.{stat}"
        for test_key in ("fisher", "welch")
        for stat in ("f", "df1", "df2", "p")
    ),
    "anova.posthoc.tukey.p",
    "anova.posthoc.games_howell.p",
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
    *(f"one_sample.results.{stat}" for stat in ("t", "df", "p", "mean", "sd", "se")),
    *(
        f"ttest.results.{test_key}.{stat}"
        for test_key in ("student", "welch")
        for stat in ("t", "df", "p", "cohens_d")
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


def _collect_frontend_explain_ids() -> set[str]:
    emitted: set[str] = set()
    for path in sorted(FRONTEND_SRC.rglob("*.ts")) + sorted(FRONTEND_SRC.rglob("*.tsx")):
        text = path.read_text(encoding="utf-8")
        for match in re.finditer(r'data-explain-id="([^"]+)"', text):
            emitted.add(match.group(1))
        for match in re.finditer(r'explainId\s*[:=]\s*"([^"]+)"', text):
            emitted.add(match.group(1))
        for match in re.finditer(r'\bex\(\s*"(chi_square\.[^"]+)"', text):
            emitted.add(match.group(1))
        for match in re.finditer(r'optEx\(\s*"(chi_square\.[^"]+)"', text):
            emitted.add(match.group(1))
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
    assert "anova.assumptions.shapiro.group" in emitted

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
            ),
        ),
    )
    assert [row.statistic for row in equal_ind_res.ttest_rows] == [0.0, 0.0]
    assert [row.p_value for row in equal_ind_res.ttest_rows] == [1.0, 1.0]
    assert [row.se_diff for row in equal_ind_res.ttest_rows] == [0.0, 0.0]
    assert [row.cohens_d for row in equal_ind_res.ttest_rows] == [0.0, 0.0]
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

    unequal_ind_csv = (
        "score,grp\n"
        "0.1,A\n0.1,A\n0.1,A\n"
        "0.2,B\n0.2,B\n0.2,B\n"
    )
    unequal_ind_ds = parse_csv_bytes(unequal_ind_csv.encode("utf-8"), "ind_neq", "ind_neq.csv")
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
    equal_paired_path = tmp_path / "pair_eq.csv"
    equal_paired_path.write_text(equal_paired_csv, encoding="utf-8")
    paired_out = _run_syntax(equal_paired_res.python_syntax, equal_paired_path)
    assert "Difference: mean=0.000, sd=0.000, se=0.000" in paired_out
    assert "Student's t: t=0.000, df=2, p=1.00000" in paired_out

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
