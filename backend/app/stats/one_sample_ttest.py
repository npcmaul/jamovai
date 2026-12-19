from __future__ import annotations

import math
import time

import numpy as np
from scipy import stats as scipy_stats

from app.schemas.one_sample_ttest import (
    OneSampleTTestAnalysisMetadata,
    OneSampleTTestDiagnostics,
    OneSampleTTestRequest,
    OneSampleTTestResponse,
    OneSampleTTestRow,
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
from app.stats.syntax import build_syntax_metadata, generate_one_sample_ttest_syntax

SHAPIRO_MIN_N = 3
SHAPIRO_MAX_N = 5000
MIN_OBSERVATIONS = 2
ALPHA = 0.05


def _validate_column(
    dataset: DatasetRecord,
    request: OneSampleTTestRequest,
) -> None:
    columns = {col.name: col for col in dataset.summary.columns}
    column = columns.get(request.variable)
    if column is None:
        raise ValueError(f"Variable '{request.variable}' not found in dataset.")
    if column.kind != "numeric":
        raise ValueError(f"Variable '{column.name}' is not numeric.")
    if column.measure_type == "nominal":
        raise ValueError(
            f"Nominal variable '{column.name}' cannot be analyzed as a numeric outcome."
        )
    if not math.isfinite(request.test_value):
        raise ValueError("Test value must be a finite number.")


def _collect_values(
    dataset: DatasetRecord,
    request: OneSampleTTestRequest,
) -> np.ndarray:
    _validate_column(dataset, request)
    values: list[float] = []
    for row in dataset.rows:
        value = to_finite_float(row.get(request.variable))
        if value is None:
            continue
        values.append(value)
    if len(values) < MIN_OBSERVATIONS:
        raise ValueError(
            f"One-sample t-test needs at least {MIN_OBSERVATIONS} numeric observations "
            f"(found {len(values)})."
        )
    return np.asarray(values, dtype=np.float64)


def _shapiro(values: np.ndarray) -> tuple[float, float]:
    if float(np.ptp(values)) == 0.0:
        return 1.0, 1.0
    result = scipy_stats.shapiro(values)
    return float(result.statistic), float(result.pvalue)


def compute_one_sample_ttest(
    dataset: DatasetRecord,
    request: OneSampleTTestRequest,
) -> OneSampleTTestResponse:
    start = time.perf_counter()
    options = request.options
    values = _collect_values(dataset, request)
    n = int(values.size)
    df = float(n - 1)
    mean, sd, se = compute_sample_moments(values)
    test_value = float(request.test_value)
    notes: list[str] = []

    want_cohens_d = options.cohens_d and (options.student_t or not options.wilcoxon)
    cohens_d = (mean - test_value) / sd if sd > 0.0 else None
    cohens_d_out = cohens_d if want_cohens_d else None
    if want_cohens_d and sd == 0.0:
        notes.append("Cohen's d is undefined because the sample standard deviation is zero.")

    rows: list[OneSampleTTestRow] = []
    if options.student_t:
        if se == 0.0:
            if mean != test_value:
                raise ValueError(
                    "Every observation is identical and differs from the test value; the "
                    "one-sample t statistic is undefined."
                )
            statistic, p_value = 0.0, 1.0
            ci_low = ci_high = mean
        else:
            statistic = (mean - test_value) / se
            p_value = float(2.0 * scipy_stats.t.sf(abs(statistic), df))
            margin = float(scipy_stats.t.ppf(0.975, df)) * se
            ci_low, ci_high = mean - margin, mean + margin
        rows.append(
            OneSampleTTestRow(
                test_key="student",
                test_name="Student's",
                statistic=float(statistic),
                df=df,
                p_value=p_value,
                mean=mean,
                sd=sd,
                se=se,
                ci_low=float(ci_low),
                ci_high=float(ci_high),
                cohens_d=cohens_d_out,
            )
        )

    if options.wilcoxon:
        wx = compute_wilcoxon_signed_rank(values - test_value)
        rows.append(
            OneSampleTTestRow(
                test_key="wilcoxon",
                test_name="Wilcoxon W",
                statistic=wx.w_plus,
                df=None,
                p_value=wx.p_value,
                mean=None,
                sd=None,
                se=None,
                ci_low=wx.ci_low,
                ci_high=wx.ci_high,
                cohens_d=None,
                hl_diff=wx.hodges_lehmann,
                rank_biserial_r=wx.rank_biserial_r if options.cohens_d else None,
            )
        )
        if wx.n_zeros > 0:
            if wx.n_nonzero == 0:
                notes.append(
                    f"All {wx.n_zeros} values equal the test value; Wilcoxon signed-rank "
                    "returns W = 0, p = 1.000, r = 0.000."
                )
            else:
                notes.append(
                    f"{wx.n_zeros} value{'s' if wx.n_zeros != 1 else ''} equal to the test value "
                    f"excluded from Wilcoxon signed-rank calculation (n_nonzero = {wx.n_nonzero})."
                )
        implied = test_value + wx.hodges_lehmann
        implied = 0.0 if implied == 0.0 else implied
        notes.append(
            "Wilcoxon Hodges-Lehmann and its 95% CI are on the difference scale "
            f"(value minus test value); implied pseudomedian = {implied:.3f}."
        )

    shapiro_result: ShapiroResult | None = None
    if options.shapiro_wilk and SHAPIRO_MIN_N <= n <= SHAPIRO_MAX_N:
        w_stat, w_p = _shapiro(values)
        shapiro_result = ShapiroResult(
            residuals_statistic=w_stat,
            residuals_p_value=w_p,
            residuals_violated=bool(w_p < ALPHA),
            groups=[
                ShapiroGroupResult(
                    group=request.variable,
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
            f"Shapiro-Wilk needs between {SHAPIRO_MIN_N} and {SHAPIRO_MAX_N} observations."
        )

    descriptives = []
    variable_desc = compute_group_descriptives(request.variable, values)
    if options.descriptives:
        descriptives = [variable_desc]

    boxplot_groups = (
        [compute_boxplot_group(variable_desc, values)] if options.boxplot else None
    )

    syntax_meta = build_syntax_metadata(dataset, [request.variable])
    python_syntax = generate_one_sample_ttest_syntax(
        dataset_name=dataset.summary.name,
        variable=request.variable,
        test_value=test_value,
        options=options,
        column_renames=syntax_meta.column_renames,
        variable_labels=syntax_meta.variable_labels,
        value_labels=syntax_meta.value_labels,
        measure_types=syntax_meta.measure_types,
    )

    n_total = len(dataset.rows)
    diagnostics = OneSampleTTestDiagnostics(
        shapiro_p=shapiro_result.p_min if shapiro_result is not None else None,
        normality_violated=shapiro_result.violated if shapiro_result is not None else None,
        recommended_test=(
            "wilcoxon" if (shapiro_result is not None and shapiro_result.violated) else "student"
        ),
    )

    return OneSampleTTestResponse(
        analysis=OneSampleTTestAnalysisMetadata(
            dataset_id=dataset.summary.id,
            dataset_name=dataset.summary.name,
            variable=request.variable,
            test_value=test_value,
            n_total=n_total,
            n_used=n,
            n_missing=n_total - n,
            options=options,
        ),
        ttest_rows=rows,
        cohens_d=cohens_d_out,
        assumptions=AssumptionsResult(levene=None, shapiro_wilk=shapiro_result),
        descriptives=descriptives,
        variable_sd=sd,
        diagnostics=diagnostics,
        boxplot_groups=boxplot_groups,
        notes=notes,
        python_syntax=python_syntax,
        compute_ms=round((time.perf_counter() - start) * 1000.0, 3),
    )
