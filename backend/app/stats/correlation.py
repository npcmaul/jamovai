from __future__ import annotations

import math
import time
from collections.abc import Callable
from typing import Any

import numpy as np
from scipy import stats as scipy_stats

from app.schemas.correlation import (
    CorrelationAnalysisMetadata,
    CorrelationDiagnostics,
    CorrelationMatrixOptions,
    CorrelationMatrixRequest,
    CorrelationMatrixResponse,
    CorrelationMethod,
    CorrelationMetric,
    CorrelationPair,
    SignificanceStars,
)
from app.stats.datasets import DatasetRecord
from app.stats.primitives import to_finite_float
from app.stats.syntax import build_syntax_metadata, generate_correlation_syntax

MIN_PAIR_OBSERVATIONS = 3
MIN_CI_OBSERVATIONS = 4
ALPHA = 0.05

_CORR_FN: dict[CorrelationMethod, Callable[[np.ndarray, np.ndarray], Any]] = {
    "pearson": scipy_stats.pearsonr,
    "spearman": scipy_stats.spearmanr,
    "kendall": lambda x, y: scipy_stats.kendalltau(x, y, variant="b"),
}


def _validate_request(dataset: DatasetRecord, request: CorrelationMatrixRequest) -> None:
    if len(set(request.variables)) != len(request.variables):
        raise ValueError("Each variable can be selected only once.")
    columns = {col.name: col for col in dataset.summary.columns}
    for name in request.variables:
        column = columns.get(name)
        if column is None:
            raise ValueError(f"Variable '{name}' not found in dataset.")
        if column.kind != "numeric":
            raise ValueError(f"Variable '{name}' is not numeric.")
        if column.measure_type == "nominal":
            raise ValueError(
                f"Nominal variable '{name}' cannot be analyzed as a numeric correlation variable."
            )


def _collect_pair(dataset: DatasetRecord, var_x: str, var_y: str) -> tuple[np.ndarray, np.ndarray]:
    pts = [
        (vx, vy)
        for row in dataset.rows
        if (vx := to_finite_float(row.get(var_x))) is not None
        and (vy := to_finite_float(row.get(var_y))) is not None
    ]
    if not pts:
        empty = np.asarray([], dtype=np.float64)
        return empty, empty
    arr = np.asarray(pts, dtype=np.float64)
    return arr[:, 0], arr[:, 1]


def _finite(value: float) -> float | None:
    return value if math.isfinite(value) else None


def _stars(p_value: float | None, *, enabled: bool) -> SignificanceStars:
    if not enabled or p_value is None:
        return ""
    return "***" if p_value < 0.001 else "**" if p_value < 0.01 else "*" if p_value < 0.05 else ""


def _compute_metric(
    method: CorrelationMethod,
    x: np.ndarray,
    y: np.ndarray,
    n: int,
    options: CorrelationMatrixOptions,
) -> tuple[CorrelationMetric, float | None, bool]:
    res = _CORR_FN[method](x, y)
    raw_stat = _finite(float(res.statistic))
    est = max(-1.0, min(1.0, raw_stat)) if raw_stat is not None else None
    raw_p = _finite(float(res.pvalue))
    ci_low: float | None = None
    ci_high: float | None = None
    short_ci = method == "pearson" and options.ci and n < MIN_CI_OBSERVATIONS

    if method == "pearson" and options.ci and not short_ci:
        if est is not None and abs(est) >= 1.0:
            ci_low = ci_high = est
        else:
            ci_obj = res.confidence_interval(confidence_level=0.95)
            ci_low, ci_high = _finite(float(ci_obj.low)), _finite(float(ci_obj.high))

    metric = CorrelationMetric(
        estimate=est,
        p_value=raw_p if options.report_significance else None,
        stars=_stars(raw_p, enabled=options.flag_significant),
        ci_low=ci_low,
        ci_high=ci_high,
    )
    return metric, raw_p, short_ci


def compute_correlation_matrix(
    dataset: DatasetRecord,
    request: CorrelationMatrixRequest,
) -> CorrelationMatrixResponse:
    start = time.perf_counter()
    _validate_request(dataset, request)
    options = request.options
    enabled_flags: tuple[tuple[CorrelationMethod, bool], ...] = (
        ("pearson", options.pearson),
        ("spearman", options.spearman),
        ("kendall", options.kendall),
    )
    primary = next((m for m, active in enabled_flags if active), None)

    pairs: list[CorrelationPair] = []
    has_usable_pair = sparse_note = short_ci_note = False
    constant_pairs: list[str] = []
    significant_pair_count = 0
    strongest_pair: str | None = None
    strongest_r: float | None = None

    for i in range(1, len(request.variables)):
        for j in range(i):
            var_x, var_y = request.variables[i], request.variables[j]
            x, y = _collect_pair(dataset, var_x, var_y)
            n = int(x.size)
            has_usable_pair = has_usable_pair or n >= MIN_PAIR_OBSERVATIONS
            is_const = n >= MIN_PAIR_OBSERVATIONS and (
                float(np.ptp(x)) == 0.0 or float(np.ptp(y)) == 0.0
            )
            if n < MIN_PAIR_OBSERVATIONS:
                sparse_note = True
            elif is_const:
                constant_pairs.append(f"{var_x} vs {var_y}")

            metrics: dict[CorrelationMethod, CorrelationMetric | None] = {}
            raw_ps: dict[CorrelationMethod, float | None] = {}
            for method, active in enabled_flags:
                if not active:
                    metrics[method] = None
                elif n < MIN_PAIR_OBSERVATIONS or is_const:
                    metrics[method] = CorrelationMetric()
                else:
                    metric, raw_p, short_ci = _compute_metric(method, x, y, n, options)
                    metrics[method], raw_ps[method] = metric, raw_p
                    short_ci_note = short_ci_note or short_ci

            if primary is not None:
                p_metric = metrics[primary]
                p_val = raw_ps.get(primary)
                if p_val is not None and p_val < ALPHA:
                    significant_pair_count += 1
                if p_metric is not None and p_metric.estimate is not None:
                    if strongest_r is None or abs(p_metric.estimate) > abs(strongest_r):
                        strongest_r, strongest_pair = p_metric.estimate, f"{var_x} vs {var_y}"

            pairs.append(CorrelationPair(var_x=var_x, var_y=var_y, n=n, **metrics))

    if not has_usable_pair:
        raise ValueError(
            "Correlation matrix needs at least 3 complete observations for at least one pair."
        )

    notes: list[str] = []
    if primary is None:
        notes.append("Enable at least one correlation coefficient (Pearson, Spearman, or Kendall).")
    if options.ci and not options.pearson:
        notes.append("95% confidence intervals apply only to Pearson's r.")
    if sparse_note:
        notes.append("One or more variable pairs have fewer than 3 complete observations.")
    if constant_pairs:
        joined = ", ".join(constant_pairs)
        notes.append(f"Correlation is undefined for constant variable pairs: {joined}.")
    if short_ci_note:
        notes.append("95% confidence intervals require at least 4 complete observations.")

    meta = build_syntax_metadata(dataset, request.variables)
    python_syntax = generate_correlation_syntax(
        dataset_name=dataset.summary.name, variables=request.variables, options=options,
        column_renames=meta.column_renames, variable_labels=meta.variable_labels,
        value_labels=meta.value_labels, measure_types=meta.measure_types,
    )
    return CorrelationMatrixResponse(
        analysis=CorrelationAnalysisMetadata(
            dataset_id=dataset.summary.id, dataset_name=dataset.summary.name,
            variables=list(request.variables), n_total=len(dataset.rows), options=options,
        ),
        pairs=pairs, heatmap_metric=primary if options.heatmap else None,
        diagnostics=CorrelationDiagnostics(
            pair_count=len(pairs), significant_pair_count=significant_pair_count,
            min_pair_n=min(p.n for p in pairs), max_pair_n=max(p.n for p in pairs),
            strongest_pair=strongest_pair, strongest_r=strongest_r,
        ),
        notes=notes, python_syntax=python_syntax,
        compute_ms=round((time.perf_counter() - start) * 1000.0, 3),
    )
