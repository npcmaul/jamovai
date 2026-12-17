from __future__ import annotations

import time

import numpy as np
from scipy import stats as scipy_stats

from app.schemas.paired_ttest import (
    PairedTTestAnalysisMetadata,
    PairedTTestDiagnostics,
    PairedTTestRequest,
    PairedTTestResponse,
    PairedTTestRow,
)
from app.schemas.stats import AssumptionsResult, ShapiroGroupResult, ShapiroResult
from app.stats.datasets import DatasetRecord
from app.stats.primitives import (
    compute_boxplot_group,
    compute_group_descriptives,
    compute_sample_moments,
    compute_wilcoxon_signed_rank,
    to_finite_float,
)
from app.stats.syntax import build_syntax_metadata, generate_paired_ttest_syntax

SHAPIRO_MIN_N = 3
SHAPIRO_MAX_N = 5000
MIN_PAIRS = 2
ALPHA = 0.05


def _validate_columns(
    dataset: DatasetRecord,
    request: PairedTTestRequest,
) -> None:
    columns = {col.name: col for col in dataset.summary.columns}
    first = columns.get(request.variable_1)
    second = columns.get(request.variable_2)
    if first is None:
        raise ValueError(f"Variable '{request.variable_1}' not found in dataset.")
    if second is None:
        raise ValueError(f"Variable '{request.variable_2}' not found in dataset.")
    if request.variable_1 == request.variable_2:
        raise ValueError("Paired variables must be two different columns.")
    for col in (first, second):
        if col.kind != "numeric":
            raise ValueError(f"Variable '{col.name}' is not numeric.")
        if col.measure_type == "nominal":
            raise ValueError(
                f"Nominal variable '{col.name}' cannot be analyzed as a numeric outcome."
            )


def _collect_pairs(
    dataset: DatasetRecord,
    request: PairedTTestRequest,
) -> tuple[np.ndarray, np.ndarray]:
    _validate_columns(dataset, request)
    first: list[float] = []
    second: list[float] = []
    for row in dataset.rows:
        left = to_finite_float(row.get(request.variable_1))
        right = to_finite_float(row.get(request.variable_2))
        if left is None or right is None:
            continue
        first.append(left)
        second.append(right)
    if len(first) < MIN_PAIRS:
        raise ValueError(
            f"Paired t-test needs at least {MIN_PAIRS} complete pairs "
            f"(found {len(first)})."
        )
    return np.asarray(first, dtype=np.float64), np.asarray(second, dtype=np.float64)


def _shapiro(values: np.ndarray) -> tuple[float, float]:
    if float(np.ptp(values)) == 0.0:
        return 1.0, 1.0
    result = scipy_stats.shapiro(values)
    return float(result.statistic), float(result.pvalue)


def compute_paired_ttest(
    dataset: DatasetRecord,
    request: PairedTTestRequest,
) -> PairedTTestResponse:
    start = time.perf_counter()
    options = request.options
    first, second = _collect_pairs(dataset, request)
    differences = first - second
    n = int(differences.size)
    df = float(n - 1)
    mean_diff, sd_diff, se_diff = compute_sample_moments(differences)
    notes: list[str] = []

    cohens_d_out = (mean_diff / sd_diff if sd_diff > 0.0 else None) if options.cohens_d else None
    rows: list[PairedTTestRow] = []
    if options.student_t:
        if se_diff == 0.0:
            if mean_diff != 0.0:
                raise ValueError(
                    "Every paired difference is identical and non-zero; the paired t statistic "
                    "is undefined."
                )
            statistic, p_value = 0.0, 1.0
            ci_low = ci_high = mean_diff
        else:
            statistic = mean_diff / se_diff
            p_value = float(2.0 * scipy_stats.t.sf(abs(statistic), df))
            margin = float(scipy_stats.t.ppf(0.975, df)) * se_diff
            ci_low, ci_high = mean_diff - margin, mean_diff + margin
        rows.append(
            PairedTTestRow(
                test_key="student",
                test_name="Student's",
                statistic=float(statistic),
                df=df,
                p_value=p_value,
                mean_diff=mean_diff,
                sd_diff=sd_diff,
                se_diff=se_diff,
                ci_low=float(ci_low),
                ci_high=float(ci_high),
                cohens_d=cohens_d_out,
            )
        )

    if options.wilcoxon:
        wx = compute_wilcoxon_signed_rank(differences)
        rows.append(
            PairedTTestRow(
                test_key="wilcoxon",
                test_name="Wilcoxon W",
                statistic=wx.w_plus,
                df=None,
                p_value=wx.p_value,
                mean_diff=wx.hodges_lehmann,
                sd_diff=None,
                se_diff=None,
                ci_low=wx.ci_low,
                ci_high=wx.ci_high,
                cohens_d=None,
                rank_biserial_r=wx.rank_biserial_r if options.cohens_d else None,
            )
        )
        if wx.n_zeros > 0:
            if wx.n_nonzero == 0:
                notes.append(
                    f"All {wx.n_zeros} paired differences are zero; Wilcoxon signed-rank "
                    "returns W = 0, p = 1.000, r = 0.000."
                )
            else:
                notes.append(
                    f"{wx.n_zeros} zero difference{'s' if wx.n_zeros != 1 else ''} excluded "
                    f"from Wilcoxon signed-rank calculation (n_nonzero = {wx.n_nonzero})."
                )

    shapiro_result: ShapiroResult | None = None
    if options.shapiro_wilk and SHAPIRO_MIN_N <= n <= SHAPIRO_MAX_N:
        w_stat, w_p = _shapiro(differences)
        shapiro_result = ShapiroResult(
            residuals_statistic=w_stat,
            residuals_p_value=w_p,
            residuals_violated=bool(w_p < ALPHA),
            groups=[
                ShapiroGroupResult(
                    group="Difference",
                    n=n,
                    statistic=w_stat,
                    p_value=w_p,
                    violated=bool(w_p < ALPHA),
                )
            ],
            p_min=w_p,
            violated=bool(w_p < ALPHA),
        )
    elif options.shapiro_wilk:
        notes.append(
            f"Shapiro-Wilk needs between {SHAPIRO_MIN_N} and {SHAPIRO_MAX_N} pairs."
        )

    descriptives = []
    difference_desc = compute_group_descriptives("Difference", differences)
    if options.descriptives:
        descriptives = [
            compute_group_descriptives(request.variable_1, first),
            compute_group_descriptives(request.variable_2, second),
            difference_desc,
        ]

    boxplot_groups = (
        [compute_boxplot_group(difference_desc, differences)] if options.boxplot else None
    )

    syntax_meta = build_syntax_metadata(dataset, [request.variable_1, request.variable_2])
    python_syntax = generate_paired_ttest_syntax(
        dataset_name=dataset.summary.name,
        variable_1=request.variable_1,
        variable_2=request.variable_2,
        options=options,
        column_renames=syntax_meta.column_renames,
        variable_labels=syntax_meta.variable_labels,
        value_labels=syntax_meta.value_labels,
        measure_types=syntax_meta.measure_types,
    )

    n_total = len(dataset.rows)
    diagnostics = PairedTTestDiagnostics(
        shapiro_p=shapiro_result.p_min if shapiro_result is not None else None,
        normality_violated=shapiro_result.violated if shapiro_result is not None else None,
        recommended_test=(
            "wilcoxon" if (shapiro_result is not None and shapiro_result.violated) else "student"
        ),
    )

    return PairedTTestResponse(
        analysis=PairedTTestAnalysisMetadata(
            dataset_id=dataset.summary.id,
            dataset_name=dataset.summary.name,
            variable_1=request.variable_1,
            variable_2=request.variable_2,
            n_total=n_total,
            n_used=n,
            n_missing=n_total - n,
            options=options,
        ),
        ttest_rows=rows,
        cohens_d=cohens_d_out,
        assumptions=AssumptionsResult(levene=None, shapiro_wilk=shapiro_result),
        descriptives=descriptives,
        difference_sd=sd_diff,
        diagnostics=diagnostics,
        boxplot_groups=boxplot_groups,
        notes=notes,
        python_syntax=python_syntax,
        compute_ms=round((time.perf_counter() - start) * 1000.0, 3),
    )
