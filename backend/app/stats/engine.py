"""Pluggable StatsEngine protocol and SciPy-backed Independent t-test engine."""

from __future__ import annotations

import math
import time
from typing import Protocol

import numpy as np
from scipy import stats as scipy_stats

from app.schemas.stats import (
    AnalysisMetadata,
    AssumptionsResult,
    BoxplotGroupData,
    DiagnosticsResult,
    GroupDescriptives,
    IndependentTTestRequest,
    IndependentTTestResponse,
    LeveneResult,
    ShapiroGroupResult,
    ShapiroResult,
    TTestRow,
)
from app.stats.datasets import DatasetRecord
from app.stats.syntax import generate_independent_ttest_syntax


class StatsEngine(Protocol):
    """Protocol isolating statistical compute backends (SciPy now, optional R jmv later)."""

    def run_independent_ttest(
        self,
        dataset: DatasetRecord,
        request: IndependentTTestRequest,
    ) -> IndependentTTestResponse: ...


def _to_finite_float(value: str | float | int | None) -> float | None:
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        fval = float(value)
        return fval if math.isfinite(fval) else None
    try:
        fval = float(str(value).strip())
    except ValueError:
        return None
    return fval if math.isfinite(fval) else None


def _compute_group_descriptives(name: str, values: np.ndarray) -> GroupDescriptives:
    n = int(values.size)
    mean = float(np.mean(values))
    sd = float(np.std(values, ddof=1))
    se = float(sd / math.sqrt(n))
    q1, median, q3 = (float(x) for x in np.percentile(values, [25.0, 50.0, 75.0]))
    vmin = float(np.min(values))
    vmax = float(np.max(values))
    iqr = float(q3 - q1)

    low_fence = q1 - 1.5 * iqr
    high_fence = q3 + 1.5 * iqr
    in_bounds = values[(values >= low_fence) & (values <= high_fence)]
    whisker_low = float(np.min(in_bounds)) if in_bounds.size > 0 else vmin
    whisker_high = float(np.max(in_bounds)) if in_bounds.size > 0 else vmax
    outlier_count = int(np.sum((values < low_fence) | (values > high_fence)))

    return GroupDescriptives(
        name=name,
        n=n,
        mean=mean,
        sd=sd,
        se=se,
        median=median,
        q1=q1,
        q3=q3,
        min=vmin,
        max=vmax,
        iqr=iqr,
        whisker_low=whisker_low,
        whisker_high=whisker_high,
        outlier_count=outlier_count,
    )


def _compute_boxplot_group(
    desc: GroupDescriptives,
    values: np.ndarray,
) -> BoxplotGroupData:
    low_fence = desc.q1 - 1.5 * desc.iqr
    high_fence = desc.q3 + 1.5 * desc.iqr
    outliers = sorted(float(x) for x in values[(values < low_fence) | (values > high_fence)])
    return BoxplotGroupData(
        name=desc.name,
        n=desc.n,
        q1=desc.q1,
        median=desc.median,
        q3=desc.q3,
        mean=desc.mean,
        whisker_low=desc.whisker_low,
        whisker_high=desc.whisker_high,
        outliers=outliers,
    )


class SciPyStatsEngine:
    """Fast local SciPy/NumPy implementation of StatsEngine."""

    def run_independent_ttest(
        self,
        dataset: DatasetRecord,
        request: IndependentTTestRequest,
    ) -> IndependentTTestResponse:
        start = time.perf_counter()

        col_names = {col.name for col in dataset.summary.columns}
        if request.dependent_var not in col_names:
            raise ValueError(f"Dependent variable '{request.dependent_var}' not found in dataset.")
        if request.grouping_var not in col_names:
            raise ValueError(f"Grouping variable '{request.grouping_var}' not found in dataset.")
        if request.dependent_var == request.grouping_var:
            raise ValueError("Dependent variable and grouping variable must be different columns.")

        grouped: dict[str, list[float]] = {}
        n_total = len(dataset.rows)
        n_used = 0

        for row in dataset.rows:
            raw_group = row.get(request.grouping_var)
            dep_val = _to_finite_float(row.get(request.dependent_var))
            if raw_group is None or dep_val is None:
                continue
            group_label = str(raw_group).strip()
            if not group_label:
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
        mean1, mean2 = float(np.mean(g1)), float(np.mean(g2))
        s1, s2 = float(np.std(g1, ddof=1)), float(np.std(g2, ddof=1))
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
            _compute_group_descriptives(ordered_names[0], g1),
            _compute_group_descriptives(ordered_names[1], g2),
        ]

        boxplot_groups: list[BoxplotGroupData] | None = None
        if request.options.boxplot:
            boxplot_groups = [
                _compute_boxplot_group(descriptives[0], g1),
                _compute_boxplot_group(descriptives[1], g2),
            ]

        python_syntax = generate_independent_ttest_syntax(
            dataset_name=dataset.summary.name,
            dependent_var=request.dependent_var,
            grouping_var=request.grouping_var,
            group_order=ordered_names,
            options=request.options,
        )

        equal_variance_violated = levene_result.violated if levene_result is not None else None
        recommended_test: str | None = None
        if equal_variance_violated is not None:
            recommended_test = "welch" if equal_variance_violated else "student"

        diagnostics = DiagnosticsResult(
            levene_p=levene_result.p_value if levene_result is not None else None,
            equal_variance_violated=equal_variance_violated,
            shapiro_p_min=shapiro_result.p_min if shapiro_result is not None else None,
            normality_violated=shapiro_result.violated if shapiro_result is not None else None,
            recommended_test=recommended_test,  # type: ignore[arg-type]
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
