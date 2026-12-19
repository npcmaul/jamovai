"""Pluggable StatsEngine protocol and SciPy-backed analysis engine."""

from __future__ import annotations

import math
import time
from typing import Literal, Protocol

import numpy as np
from scipy import stats as scipy_stats

from app.schemas.anova import OneWayAnovaRequest, OneWayAnovaResponse
from app.schemas.chi_square import ChiSquareRequest, ChiSquareResponse
from app.schemas.correlation import CorrelationMatrixRequest, CorrelationMatrixResponse
from app.schemas.descriptives import DescriptivesRequest, DescriptivesResponse
from app.schemas.one_sample_ttest import OneSampleTTestRequest, OneSampleTTestResponse
from app.schemas.paired_ttest import PairedTTestRequest, PairedTTestResponse
from app.schemas.regression import LinearRegressionRequest, LinearRegressionResponse
from app.schemas.stats import (
    AnalysisMetadata,
    AssumptionsResult,
    BoxplotGroupData,
    DiagnosticsResult,
    IndependentTTestRequest,
    IndependentTTestResponse,
    LeveneResult,
    ShapiroGroupResult,
    ShapiroResult,
    TTestRow,
)
from app.stats.anova import compute_one_way_anova
from app.stats.chi_square import compute_chi_square
from app.stats.correlation import compute_correlation_matrix
from app.stats.datasets import DatasetRecord
from app.stats.descriptives import compute_descriptives
from app.stats.one_sample_ttest import compute_one_sample_ttest
from app.stats.paired_ttest import compute_paired_ttest
from app.stats.primitives import (
    canonical_group_key,
    compute_boxplot_group,
    compute_group_descriptives,
    compute_hodges_lehmann_ci,
    compute_sample_moments,
    to_finite_float,
)
from app.stats.regression import compute_linear_regression
from app.stats.syntax import build_syntax_metadata, generate_independent_ttest_syntax


class StatsEngine(Protocol):
    """Protocol isolating statistical compute backends (SciPy now, optional R jmv later)."""

    def run_independent_ttest(
        self,
        dataset: DatasetRecord,
        request: IndependentTTestRequest,
    ) -> IndependentTTestResponse: ...

    def run_descriptives(
        self,
        dataset: DatasetRecord,
        request: DescriptivesRequest,
    ) -> DescriptivesResponse: ...

    def run_one_way_anova(
        self,
        dataset: DatasetRecord,
        request: OneWayAnovaRequest,
    ) -> OneWayAnovaResponse: ...

    def run_paired_ttest(
        self,
        dataset: DatasetRecord,
        request: PairedTTestRequest,
    ) -> PairedTTestResponse: ...

    def run_one_sample_ttest(
        self,
        dataset: DatasetRecord,
        request: OneSampleTTestRequest,
    ) -> OneSampleTTestResponse: ...

    def run_correlation_matrix(
        self,
        dataset: DatasetRecord,
        request: CorrelationMatrixRequest,
    ) -> CorrelationMatrixResponse: ...

    def run_chi_square(
        self,
        dataset: DatasetRecord,
        request: ChiSquareRequest,
    ) -> ChiSquareResponse: ...

    def run_linear_regression(
        self,
        dataset: DatasetRecord,
        request: LinearRegressionRequest,
    ) -> LinearRegressionResponse: ...


class SciPyStatsEngine:
    """Fast local SciPy/NumPy implementation of StatsEngine."""

    def run_descriptives(
        self,
        dataset: DatasetRecord,
        request: DescriptivesRequest,
    ) -> DescriptivesResponse:
        return compute_descriptives(dataset, request)

    def run_one_way_anova(
        self,
        dataset: DatasetRecord,
        request: OneWayAnovaRequest,
    ) -> OneWayAnovaResponse:
        return compute_one_way_anova(dataset, request)

    def run_paired_ttest(
        self,
        dataset: DatasetRecord,
        request: PairedTTestRequest,
    ) -> PairedTTestResponse:
        return compute_paired_ttest(dataset, request)

    def run_one_sample_ttest(
        self,
        dataset: DatasetRecord,
        request: OneSampleTTestRequest,
    ) -> OneSampleTTestResponse:
        return compute_one_sample_ttest(dataset, request)

    def run_correlation_matrix(
        self,
        dataset: DatasetRecord,
        request: CorrelationMatrixRequest,
    ) -> CorrelationMatrixResponse:
        return compute_correlation_matrix(dataset, request)

    def run_chi_square(
        self,
        dataset: DatasetRecord,
        request: ChiSquareRequest,
    ) -> ChiSquareResponse:
        return compute_chi_square(dataset, request)

    def run_linear_regression(
        self,
        dataset: DatasetRecord,
        request: LinearRegressionRequest,
    ) -> LinearRegressionResponse:
        return compute_linear_regression(dataset, request)

    def run_independent_ttest(
        self,
        dataset: DatasetRecord,
        request: IndependentTTestRequest,
    ) -> IndependentTTestResponse:
        start = time.perf_counter()

        columns = {col.name: col for col in dataset.summary.columns}
        dep_col = columns.get(request.dependent_var)
        if dep_col is None:
            raise ValueError(f"Dependent variable '{request.dependent_var}' not found in dataset.")
        grouping_col = columns.get(request.grouping_var)
        if grouping_col is None:
            raise ValueError(f"Grouping variable '{request.grouping_var}' not found in dataset.")
        if request.dependent_var == request.grouping_var:
            raise ValueError("Dependent variable and grouping variable must be different columns.")
        if dep_col.kind != "numeric":
            raise ValueError(f"Dependent variable '{request.dependent_var}' is not numeric.")
        if dep_col.measure_type == "nominal":
            raise ValueError(
                f"Nominal variable '{request.dependent_var}' "
                "cannot be analyzed as a numeric outcome."
            )

        grouped: dict[str, list[float]] = {}
        n_total = len(dataset.rows)
        n_used = 0

        for row in dataset.rows:
            group_label = canonical_group_key(row.get(request.grouping_var))
            dep_val = to_finite_float(row.get(request.dependent_var))
            if not group_label or dep_val is None:
                continue
            grouped.setdefault(group_label, []).append(dep_val)
            n_used += 1

        n_missing = n_total - n_used
        distinct_groups = sorted(grouped.keys())
        if len(distinct_groups) != 2:
            preview = ", ".join(distinct_groups[:5])
            if len(distinct_groups) > 5:
                preview += ", ..."
            raise ValueError(
                f"Grouping variable '{request.grouping_var}' must have exactly 2 non-empty "
                f"groups (found {len(distinct_groups)}: {preview or 'none'})."
            )

        if request.group_order is not None:
            if len(request.group_order) != 2 or set(request.group_order) != set(distinct_groups):
                raise ValueError(
                    f"group_order must contain exactly the two groups {distinct_groups}."
                )
            ordered_names = list(request.group_order)
        else:
            ordered_names = distinct_groups

        g1 = np.asarray(grouped[ordered_names[0]], dtype=np.float64)
        g2 = np.asarray(grouped[ordered_names[1]], dtype=np.float64)

        if g1.size < 3 or g2.size < 3:
            raise ValueError(
                f"Each group requires at least 3 valid numeric observations "
                f"(got {ordered_names[0]}: n={g1.size}, {ordered_names[1]}: n={g2.size})."
            )

        n1, n2 = int(g1.size), int(g2.size)
        mean1, s1, _ = compute_sample_moments(g1)
        mean2, s2, _ = compute_sample_moments(g2)
        mean_diff = mean1 - mean2

        df_pooled = n1 + n2 - 2
        s_pooled_sq = (((n1 - 1) * (s1**2)) + ((n2 - 1) * (s2**2))) / df_pooled
        s_pooled = math.sqrt(s_pooled_sq)

        cohens_d: float | None = None
        if request.options.cohens_d:
            if s_pooled > 0.0:
                cohens_d = float(mean_diff / s_pooled)
            elif mean_diff == 0.0:
                cohens_d = 0.0

        ttest_rows: list[TTestRow] = []

        if request.options.student_t:
            if s_pooled == 0.0:
                if mean_diff != 0.0:
                    raise ValueError(
                        "Both groups have zero variance with different means; "
                        "Student's t is undefined."
                    )
                t_stat, p_val, se_diff = 0.0, 1.0, 0.0
            else:
                res_student = scipy_stats.ttest_ind(g1, g2, equal_var=True)
                t_stat = float(res_student.statistic)
                p_val = float(res_student.pvalue)
                se_diff = float(s_pooled * math.sqrt((1.0 / n1) + (1.0 / n2)))

            t_crit = float(scipy_stats.t.ppf(0.975, df_pooled))
            ci_low = mean_diff - t_crit * se_diff
            ci_high = mean_diff + t_crit * se_diff
            ttest_rows.append(
                TTestRow(
                    test_key="student",
                    test_name="Student's t",
                    statistic=t_stat,
                    df=float(df_pooled),
                    p_value=p_val,
                    mean_diff=mean_diff,
                    se_diff=se_diff,
                    ci_low=ci_low,
                    ci_high=ci_high,
                    cohens_d=cohens_d,
                )
            )

        if request.options.welch_t:
            v1 = (s1**2) / n1
            v2 = (s2**2) / n2
            v_sum = v1 + v2
            if v_sum == 0.0:
                if mean_diff != 0.0:
                    raise ValueError(
                        "Both groups have zero variance with different means; "
                        "Welch's t is undefined."
                    )
                t_stat, p_val, se_diff, welch_df = 0.0, 1.0, 0.0, float(df_pooled)
            else:
                res_welch = scipy_stats.ttest_ind(g1, g2, equal_var=False)
                t_stat = float(res_welch.statistic)
                p_val = float(res_welch.pvalue)
                se_diff = float(math.sqrt(v_sum))
                welch_df = float((v_sum**2) / (((v1**2) / (n1 - 1)) + ((v2**2) / (n2 - 1))))

            t_crit = float(scipy_stats.t.ppf(0.975, welch_df))
            ci_low = mean_diff - t_crit * se_diff
            ci_high = mean_diff + t_crit * se_diff
            ttest_rows.append(
                TTestRow(
                    test_key="welch",
                    test_name="Welch's t",
                    statistic=t_stat,
                    df=welch_df,
                    p_value=p_val,
                    mean_diff=mean_diff,
                    se_diff=se_diff,
                    ci_low=ci_low,
                    ci_high=ci_high,
                    cohens_d=cohens_d,
                )
            )

        if request.options.mann_whitney:
            n_pairs = n1 * n2
            if float(np.ptp(np.concatenate([g1, g2]))) == 0.0:
                u1 = n_pairs / 2.0
                u_stat = u1
                mw_p = 1.0
            else:
                res_mw = scipy_stats.mannwhitneyu(
                    g1, g2, alternative="two-sided", method="auto"
                )
                u1 = float(res_mw.statistic)
                u_stat = float(min(u1, n_pairs - u1))
                mw_p = float(res_mw.pvalue)
                if not math.isfinite(mw_p):
                    mw_p = 1.0
            hl_diff, hl_ci_low, hl_ci_high = compute_hodges_lehmann_ci(g1, g2)
            rank_biserial_r: float | None = None
            if request.options.cohens_d:
                r_val = (2.0 * u1) / n_pairs - 1.0
                rank_biserial_r = 0.0 if r_val == 0.0 else float(r_val)
            ttest_rows.append(
                TTestRow(
                    test_key="mann_whitney",
                    test_name="Mann-Whitney U",
                    statistic=u_stat,
                    df=None,
                    p_value=mw_p,
                    mean_diff=hl_diff,
                    se_diff=None,
                    ci_low=hl_ci_low,
                    ci_high=hl_ci_high,
                    cohens_d=None,
                    rank_biserial_r=rank_biserial_r,
                )
            )

        levene_result: LeveneResult | None = None
        if request.options.levene:
            if s1 == 0.0 and s2 == 0.0:
                lev_stat, lev_p = 0.0, 1.0
            else:
                lev = scipy_stats.levene(g1, g2, center="mean")
                lev_stat = float(lev.statistic)
                lev_p = float(lev.pvalue)
            levene_result = LeveneResult(
                statistic=lev_stat,
                df1=1,
                df2=df_pooled,
                p_value=lev_p,
                center="mean",
                violated=bool(lev_p < 0.05),
            )

        shapiro_result: ShapiroResult | None = None
        if request.options.shapiro_wilk:
            group_shapiros: list[ShapiroGroupResult] = []
            for label, arr in ((ordered_names[0], g1), (ordered_names[1], g2)):
                if float(np.ptp(arr)) == 0.0:
                    w_stat, w_p = 1.0, 1.0
                else:
                    sh = scipy_stats.shapiro(arr)
                    w_stat, w_p = float(sh.statistic), float(sh.pvalue)
                group_shapiros.append(
                    ShapiroGroupResult(
                        group=label,
                        n=int(arr.size),
                        statistic=w_stat,
                        p_value=w_p,
                        violated=bool(w_p < 0.05),
                    )
                )

            residuals = np.concatenate([g1 - mean1, g2 - mean2])
            if float(np.ptp(residuals)) == 0.0:
                res_w, res_p = 1.0, 1.0
            else:
                sh_res = scipy_stats.shapiro(residuals)
                res_w, res_p = float(sh_res.statistic), float(sh_res.pvalue)

            p_min = min([res_p, *(item.p_value for item in group_shapiros)])
            shapiro_result = ShapiroResult(
                residuals_statistic=res_w,
                residuals_p_value=res_p,
                residuals_violated=bool(res_p < 0.05),
                groups=group_shapiros,
                p_min=p_min,
                violated=bool(p_min < 0.05),
            )

        descriptives = [
            compute_group_descriptives(ordered_names[0], g1),
            compute_group_descriptives(ordered_names[1], g2),
        ]

        boxplot_groups: list[BoxplotGroupData] | None = None
        if request.options.boxplot:
            boxplot_groups = [
                compute_boxplot_group(descriptives[0], g1),
                compute_boxplot_group(descriptives[1], g2),
            ]

        syntax_meta = build_syntax_metadata(
            dataset,
            [request.dependent_var, request.grouping_var],
        )
        python_syntax = generate_independent_ttest_syntax(
            dataset_name=dataset.summary.name,
            dependent_var=request.dependent_var,
            grouping_var=request.grouping_var,
            grouping_is_numeric=grouping_col.kind == "numeric",
            group_order=ordered_names,
            options=request.options,
            column_renames=syntax_meta.column_renames,
            variable_labels=syntax_meta.variable_labels,
            value_labels=syntax_meta.value_labels,
            measure_types=syntax_meta.measure_types,
        )

        equal_variance_violated = levene_result.violated if levene_result is not None else None
        normality_violated = shapiro_result.violated if shapiro_result is not None else None
        recommended_test: Literal["student", "welch", "mann_whitney"] | None = None
        if normality_violated is True:
            recommended_test = "mann_whitney"
        elif equal_variance_violated is not None:
            recommended_test = "welch" if equal_variance_violated else "student"

        diagnostics = DiagnosticsResult(
            levene_p=levene_result.p_value if levene_result is not None else None,
            equal_variance_violated=equal_variance_violated,
            shapiro_p_min=shapiro_result.p_min if shapiro_result is not None else None,
            normality_violated=normality_violated,
            recommended_test=recommended_test,
        )

        compute_ms = round((time.perf_counter() - start) * 1000.0, 3)

        return IndependentTTestResponse(
            analysis=AnalysisMetadata(
                dataset_id=dataset.summary.id,
                dataset_name=dataset.summary.name,
                dependent_var=request.dependent_var,
                grouping_var=request.grouping_var,
                group_order=ordered_names,
                n_total=n_total,
                n_used=n_used,
                n_missing=n_missing,
                options=request.options,
            ),
            ttest_rows=ttest_rows,
            assumptions=AssumptionsResult(
                levene=levene_result,
                shapiro_wilk=shapiro_result,
            ),
            descriptives=descriptives,
            diagnostics=diagnostics,
            boxplot_groups=boxplot_groups,
            python_syntax=python_syntax,
            compute_ms=compute_ms,
        )
