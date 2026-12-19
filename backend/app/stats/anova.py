from __future__ import annotations

import math
import time
from itertools import combinations

import numpy as np
from scipy import stats as scipy_stats

from app.schemas.anova import (
    MAX_ANOVA_LEVELS,
    AnovaAnalysisMetadata,
    AnovaDiagnostics,
    AnovaTestRow,
    OneWayAnovaRequest,
    OneWayAnovaResponse,
    PostHocRow,
)
from app.schemas.stats import (
    AssumptionsResult,
    LeveneResult,
    ShapiroGroupResult,
    ShapiroResult,
)
from app.stats.datasets import DatasetRecord
from app.stats.primitives import (
    canonical_group_key,
    compute_boxplot_group,
    compute_group_descriptives,
    compute_sample_moments,
    to_finite_float,
)
from app.stats.syntax import build_syntax_metadata, generate_one_way_anova_syntax

SHAPIRO_MIN_N = 3
SHAPIRO_MAX_N = 5000
MIN_GROUP_N = 2
ALPHA = 0.05


def _collect_groups(
    dataset: DatasetRecord,
    request: OneWayAnovaRequest,
) -> tuple[list[str], list[np.ndarray], int, bool]:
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
            f"Nominal variable '{request.dependent_var}' cannot be analyzed as a numeric outcome."
        )

    grouped: dict[str, list[float]] = {}
    n_used = 0
    for row in dataset.rows:
        label = canonical_group_key(row.get(request.grouping_var))
        value = to_finite_float(row.get(request.dependent_var))
        if not label or value is None:
            continue
        grouped.setdefault(label, []).append(value)
        n_used += 1

    names = sorted(grouped)
    if len(names) < 2:
        raise ValueError(
            f"Grouping variable '{request.grouping_var}' needs at least 2 non-empty groups "
            f"(found {len(names)})."
        )
    if len(names) > MAX_ANOVA_LEVELS:
        raise ValueError(
            f"Grouping variable '{request.grouping_var}' has {len(names)} levels; "
            f"at most {MAX_ANOVA_LEVELS} are supported."
        )
    small = [
        f"{name}: n={len(grouped[name])}"
        for name in names
        if len(grouped[name]) < MIN_GROUP_N
    ]
    if small:
        raise ValueError(
            f"Each group requires at least {MIN_GROUP_N} valid numeric observations "
            f"(got {', '.join(small)})."
        )

    arrays = [np.asarray(grouped[name], dtype=np.float64) for name in names]
    return names, arrays, n_used, grouping_col.kind == "numeric"


def _fisher_row(
    arrays: list[np.ndarray],
    *,
    with_effect_size: bool,
) -> tuple[AnovaTestRow, float, float]:
    k = len(arrays)
    n_total = sum(int(arr.size) for arr in arrays)
    all_values = np.concatenate(arrays)
    grand_mean, _, _ = compute_sample_moments(all_values)
    group_moments = [compute_sample_moments(arr) for arr in arrays]
    ss_between = float(
        sum(
            arr.size * (mean - grand_mean) ** 2
            for arr, (mean, _, _) in zip(arrays, group_moments, strict=True)
        )
    )
    ss_within = float(
        sum(
            0.0 if sd == 0.0 else float(np.sum((arr - mean) ** 2))
            for arr, (mean, sd, _) in zip(arrays, group_moments, strict=True)
        )
    )
    df1 = k - 1
    df2 = n_total - k
    ms_within = ss_within / df2

    if ss_within == 0.0:
        if ss_between > 0.0:
            raise ValueError(
                "Every group has zero variance with different means; the ANOVA F is undefined."
            )
        f_stat, p_val = 0.0, 1.0
    else:
        f_stat = (ss_between / df1) / ms_within
        p_val = float(scipy_stats.f.sf(f_stat, df1, df2))

    eta_sq: float | None = None
    omega_sq: float | None = None
    if with_effect_size:
        ss_total = ss_between + ss_within
        eta_sq = ss_between / ss_total if ss_total > 0.0 else 0.0
        omega_sq = (ss_between - df1 * ms_within) / (ss_total + ms_within) if ss_total > 0 else 0.0

    row = AnovaTestRow(
        test_key="fisher",
        test_name="Fisher's",
        f=float(f_stat),
        df1=float(df1),
        df2=float(df2),
        p_value=p_val,
        eta_sq=eta_sq,
        omega_sq=omega_sq,
    )
    return row, ms_within, float(df2)


def _welch_row(arrays: list[np.ndarray]) -> AnovaTestRow:
    k = len(arrays)
    ns = np.asarray([arr.size for arr in arrays], dtype=np.float64)
    moments = [compute_sample_moments(arr) for arr in arrays]
    means = np.asarray([mean for mean, _, _ in moments], dtype=np.float64)
    variances = np.asarray(
        [
            0.0 if sd == 0.0 else float(np.var(arr, ddof=1))
            for arr, (_, sd, _) in zip(arrays, moments, strict=True)
        ],
        dtype=np.float64,
    )
    weights = ns / variances
    weight_sum = float(np.sum(weights))
    weighted_mean = float(np.sum(weights * means) / weight_sum)
    between = float(np.sum(weights * (means - weighted_mean) ** 2)) / (k - 1)
    lam = float(np.sum((1.0 - weights / weight_sum) ** 2 / (ns - 1.0)))
    f_stat = between / (1.0 + 2.0 * (k - 2) * lam / (k**2 - 1))
    df2 = (k**2 - 1) / (3.0 * lam)
    return AnovaTestRow(
        test_key="welch",
        test_name="Welch's",
        f=float(f_stat),
        df1=float(k - 1),
        df2=float(df2),
        p_value=float(scipy_stats.f.sf(f_stat, k - 1, df2)),
    )


def _tukey_rows(
    names: list[str],
    arrays: list[np.ndarray],
    ms_within: float,
    df_within: float,
) -> list[PostHocRow]:
    k = len(arrays)
    means = [compute_sample_moments(arr)[0] for arr in arrays]
    rows: list[PostHocRow] = []
    for i, j in combinations(range(k), 2):
        diff = means[i] - means[j]
        se = math.sqrt(ms_within * (1.0 / arrays[i].size + 1.0 / arrays[j].size))
        if se == 0.0:
            t_stat, p_val = 0.0, 1.0
        else:
            t_stat = diff / se
            p_val = float(
                scipy_stats.studentized_range.sf(abs(t_stat) * math.sqrt(2.0), k, df_within)
            )
        rows.append(
            PostHocRow(
                method="tukey",
                group_a=names[i],
                group_b=names[j],
                mean_diff=diff,
                se=se,
                df=df_within,
                t=t_stat,
                p_value=min(1.0, p_val),
            )
        )
    return rows


def _games_howell_rows(names: list[str], arrays: list[np.ndarray]) -> list[PostHocRow]:
    k = len(arrays)
    means = [compute_sample_moments(arr)[0] for arr in arrays]
    rows: list[PostHocRow] = []
    for i, j in combinations(range(k), 2):
        a, b = arrays[i], arrays[j]
        diff = means[i] - means[j]
        va = (0.0 if float(np.ptp(a)) == 0.0 else float(np.var(a, ddof=1))) / a.size
        vb = (0.0 if float(np.ptp(b)) == 0.0 else float(np.var(b, ddof=1))) / b.size
        se = math.sqrt(va + vb)
        df = (va + vb) ** 2 / (va**2 / (a.size - 1) + vb**2 / (b.size - 1))
        t_stat = diff / se
        p_val = float(scipy_stats.studentized_range.sf(abs(t_stat) * math.sqrt(2.0), k, df))
        rows.append(
            PostHocRow(
                method="games_howell",
                group_a=names[i],
                group_b=names[j],
                mean_diff=diff,
                se=se,
                df=float(df),
                t=t_stat,
                p_value=min(1.0, p_val),
            )
        )
    return rows


def _kruskal_row(
    arrays: list[np.ndarray],
    *,
    with_effect_size: bool,
) -> AnovaTestRow:
    k = len(arrays)
    n_total = sum(int(arr.size) for arr in arrays)
    all_values = np.concatenate(arrays)
    if float(np.ptp(all_values)) == 0.0:
        h_stat, p_val = 0.0, 1.0
    else:
        result = scipy_stats.kruskal(*arrays)
        h_stat = float(result.statistic)
        p_val = float(result.pvalue)
    epsilon_sq: float | None = None
    if with_effect_size:
        epsilon_sq = max(0.0, (h_stat - (k - 1)) / (n_total - k))
    return AnovaTestRow(
        test_key="kruskal",
        test_name="Kruskal-Wallis",
        h=h_stat,
        df=float(k - 1),
        p_value=p_val,
        epsilon_sq=epsilon_sq,
    )


def _dscf_pair(left: np.ndarray, right: np.ndarray, k: int) -> tuple[float, float]:
    na, nb = int(left.size), int(right.size)
    combined = np.concatenate([left, right])
    ranks = scipy_stats.rankdata(combined, method="average")
    rank_a = float(np.sum(ranks[:na]))
    rank_b = float(np.sum(ranks[na:]))
    u_min = min(rank_a - na * (na + 1) / 2.0, rank_b - nb * (nb + 1) / 2.0)
    total = na + nb
    _, counts = np.unique(ranks, return_counts=True)
    ties = float(np.sum((counts.astype(np.float64) ** 3 - counts) / 12.0))
    variance = (na * nb / (total * (total - 1.0))) * ((total**3 - total) / 12.0 - ties)
    if variance <= 0.0:
        return rank_a, 1.0
    pstat = math.sqrt(2.0) * (u_min - na * nb / 2.0) / math.sqrt(variance)
    p_val = float(scipy_stats.studentized_range.sf(abs(pstat), k, np.inf))
    return rank_a, min(1.0, p_val)


def _dscf_rows(names: list[str], arrays: list[np.ndarray]) -> list[PostHocRow]:
    k = len(arrays)
    rows: list[PostHocRow] = []
    for i, j in combinations(range(k), 2):
        w_stat, p_val = _dscf_pair(arrays[i], arrays[j], k)
        rows.append(
            PostHocRow(
                method="dscf",
                group_a=names[i],
                group_b=names[j],
                w=w_stat,
                p_value=p_val,
            )
        )
    return rows


def _levene(arrays: list[np.ndarray]) -> LeveneResult:
    k = len(arrays)
    n_total = sum(int(arr.size) for arr in arrays)
    deviations = [
        np.zeros_like(arr)
        if float(np.ptp(arr)) == 0.0
        else np.abs(arr - compute_sample_moments(arr)[0])
        for arr in arrays
    ]
    if all(float(np.ptp(spread)) == 0.0 for spread in deviations):
        stat, p_val = 0.0, 1.0
    else:
        result = scipy_stats.levene(*arrays, center="mean")
        stat, p_val = float(result.statistic), float(result.pvalue)
    return LeveneResult(
        statistic=stat,
        df1=k - 1,
        df2=n_total - k,
        p_value=p_val,
        center="mean",
        violated=bool(p_val < ALPHA),
    )


def _shapiro_w_p(values: np.ndarray) -> tuple[float, float]:
    if float(np.ptp(values)) == 0.0:
        return 1.0, 1.0
    result = scipy_stats.shapiro(values)
    return float(result.statistic), float(result.pvalue)


def _shapiro(names: list[str], arrays: list[np.ndarray]) -> ShapiroResult | None:
    residuals = np.concatenate(
        [
            np.zeros_like(arr)
            if float(np.ptp(arr)) == 0.0
            else arr - compute_sample_moments(arr)[0]
            for arr in arrays
        ]
    )
    if not SHAPIRO_MIN_N <= residuals.size <= SHAPIRO_MAX_N:
        return None
    res_w, res_p = _shapiro_w_p(residuals)
    groups: list[ShapiroGroupResult] = []
    for name, arr in zip(names, arrays, strict=True):
        if not SHAPIRO_MIN_N <= arr.size <= SHAPIRO_MAX_N:
            continue
        w_stat, w_p = _shapiro_w_p(arr)
        groups.append(
            ShapiroGroupResult(
                group=name,
                n=int(arr.size),
                statistic=w_stat,
                p_value=w_p,
                violated=bool(w_p < ALPHA),
            )
        )
    p_min = min([res_p, *(item.p_value for item in groups)])
    return ShapiroResult(
        residuals_statistic=res_w,
        residuals_p_value=res_p,
        residuals_violated=bool(res_p < ALPHA),
        groups=groups,
        p_min=p_min,
        violated=bool(p_min < ALPHA),
    )


def compute_one_way_anova(
    dataset: DatasetRecord,
    request: OneWayAnovaRequest,
) -> OneWayAnovaResponse:
    start = time.perf_counter()
    options = request.options
    names, arrays, n_used, grouping_is_numeric = _collect_groups(dataset, request)
    notes: list[str] = []

    fisher_row, ms_within, df_within = _fisher_row(arrays, with_effect_size=options.effect_size)
    zero_variance = [
        name for name, arr in zip(names, arrays, strict=True) if float(np.ptp(arr)) == 0.0
    ]
    if zero_variance and (options.welch or options.games_howell):
        notes.append(
            "Welch's F and Games-Howell need spread inside every group; "
            f"zero-variance groups: {', '.join(zero_variance)}."
        )

    anova_rows: list[AnovaTestRow] = []
    if options.fisher:
        anova_rows.append(fisher_row)
    if options.welch and not zero_variance:
        anova_rows.append(_welch_row(arrays))
    if options.kruskal:
        anova_rows.append(_kruskal_row(arrays, with_effect_size=options.effect_size))

    post_hoc: list[PostHocRow] = []
    if options.tukey:
        post_hoc.extend(_tukey_rows(names, arrays, ms_within, df_within))
    if options.games_howell and not zero_variance:
        post_hoc.extend(_games_howell_rows(names, arrays))
    if options.dscf:
        post_hoc.extend(_dscf_rows(names, arrays))

    levene_result = _levene(arrays) if options.levene else None
    shapiro_result: ShapiroResult | None = None
    if options.shapiro_wilk:
        shapiro_result = _shapiro(names, arrays)
        if shapiro_result is None:
            notes.append(
                f"Shapiro-Wilk needs between {SHAPIRO_MIN_N} and {SHAPIRO_MAX_N} observations."
            )

    descriptives = [
        compute_group_descriptives(name, arr) for name, arr in zip(names, arrays, strict=True)
    ]
    boxplot_groups = (
        [compute_boxplot_group(desc, arr) for desc, arr in zip(descriptives, arrays, strict=True)]
        if options.boxplot
        else None
    )

    equal_variance_violated = levene_result.violated if levene_result is not None else None
    normality_violated = shapiro_result.violated if shapiro_result is not None else None
    if normality_violated is True:
        recommended_test: str | None = "kruskal"
    elif equal_variance_violated is None:
        recommended_test = None
    else:
        recommended_test = "welch" if equal_variance_violated else "fisher"
    diagnostics = AnovaDiagnostics(
        levene_p=levene_result.p_value if levene_result is not None else None,
        equal_variance_violated=equal_variance_violated,
        shapiro_p_min=shapiro_result.p_min if shapiro_result is not None else None,
        normality_violated=normality_violated,
        recommended_test=recommended_test,
    )

    syntax_meta = build_syntax_metadata(dataset, [request.dependent_var, request.grouping_var])
    python_syntax = generate_one_way_anova_syntax(
        dataset_name=dataset.summary.name,
        dependent_var=request.dependent_var,
        grouping_var=request.grouping_var,
        grouping_is_numeric=grouping_is_numeric,
        group_order=names,
        options=options,
        column_renames=syntax_meta.column_renames,
        variable_labels=syntax_meta.variable_labels,
        value_labels=syntax_meta.value_labels,
        measure_types=syntax_meta.measure_types,
    )

    n_total = len(dataset.rows)
    return OneWayAnovaResponse(
        analysis=AnovaAnalysisMetadata(
            dataset_id=dataset.summary.id,
            dataset_name=dataset.summary.name,
            dependent_var=request.dependent_var,
            grouping_var=request.grouping_var,
            group_order=names,
            n_total=n_total,
            n_used=n_used,
            n_missing=n_total - n_used,
            options=options,
        ),
        anova_rows=anova_rows,
        assumptions=AssumptionsResult(levene=levene_result, shapiro_wilk=shapiro_result),
        descriptives=descriptives,
        diagnostics=diagnostics,
        post_hoc=post_hoc,
        boxplot_groups=boxplot_groups,
        notes=notes,
        python_syntax=python_syntax,
        compute_ms=round((time.perf_counter() - start) * 1000.0, 3),
    )
