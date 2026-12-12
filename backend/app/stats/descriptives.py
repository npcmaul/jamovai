from __future__ import annotations

import time

import numpy as np
from scipy import stats as scipy_stats

from app.schemas.descriptives import (
    MAX_SPLIT_LEVELS,
    DescriptivesAnalysisMetadata,
    DescriptivesBoxplot,
    DescriptivesRequest,
    DescriptivesResponse,
    DescriptivesRow,
)
from app.schemas.stats import BoxplotGroupData
from app.stats.datasets import DatasetRecord
from app.stats.primitives import (
    canonical_group_key,
    compute_boxplot_group,
    compute_group_descriptives,
    to_finite_float,
)
from app.stats.syntax import build_syntax_metadata, generate_descriptives_syntax

SHAPIRO_MIN_N = 3
SHAPIRO_MAX_N = 5000
UNGROUPED_LABEL = "All"


def _validate_request(dataset: DatasetRecord, request: DescriptivesRequest) -> None:
    columns = {col.name: col for col in dataset.summary.columns}
    if len(set(request.variables)) != len(request.variables):
        raise ValueError("Each variable can be selected only once.")
    for name in request.variables:
        column = columns.get(name)
        if column is None:
            raise ValueError(f"Variable '{name}' not found in dataset.")
        if column.kind != "numeric":
            raise ValueError(f"Variable '{name}' is not numeric.")
        if column.measure_type == "nominal":
            raise ValueError(f"Nominal variable '{name}' cannot be analyzed as a numeric outcome.")
    if request.split_by is not None:
        if request.split_by not in columns:
            raise ValueError(f"Split-by variable '{request.split_by}' not found in dataset.")
        if request.split_by in request.variables:
            raise ValueError("Split-by variable must differ from the analysed variables.")


def _bucket_rows(
    dataset: DatasetRecord,
    split_by: str | None,
) -> tuple[list[str | None], dict[str | None, list[dict[str, str | float | int | None]]], int]:
    if split_by is None:
        return [None], {None: dataset.rows}, 0

    buckets: dict[str | None, list[dict[str, str | float | int | None]]] = {}
    n_ungrouped = 0
    for row in dataset.rows:
        label = canonical_group_key(row.get(split_by))
        if not label:
            n_ungrouped += 1
            continue
        buckets.setdefault(label, []).append(row)

    if not buckets:
        raise ValueError(f"Split-by variable '{split_by}' has no non-empty groups.")
    if len(buckets) > MAX_SPLIT_LEVELS:
        raise ValueError(
            f"Split-by variable '{split_by}' has {len(buckets)} levels; "
            f"at most {MAX_SPLIT_LEVELS} are supported."
        )
    order: list[str | None] = sorted(buckets)
    return order, buckets, n_ungrouped


def _describe(
    variable: str,
    group: str | None,
    values: np.ndarray,
    missing: int,
    *,
    with_shapiro: bool,
) -> tuple[DescriptivesRow, BoxplotGroupData | None]:
    n = int(values.size)
    row = DescriptivesRow(variable=variable, group=group, n=n, missing=missing)
    if n == 0:
        return row, None

    boxplot: BoxplotGroupData | None = None
    if n == 1:
        only = float(values[0])
        row.mean = row.median = row.minimum = row.maximum = only
        row.q1 = row.q3 = only
        row.iqr = 0.0
    else:
        desc = compute_group_descriptives(group or UNGROUPED_LABEL, values)
        row.mean = desc.mean
        row.median = desc.median
        row.sd = desc.sd
        row.se = desc.se
        row.minimum = desc.min
        row.maximum = desc.max
        row.q1 = desc.q1
        row.q3 = desc.q3
        row.iqr = desc.iqr
        boxplot = compute_boxplot_group(desc, values)

    if with_shapiro and SHAPIRO_MIN_N <= n <= SHAPIRO_MAX_N:
        if float(np.ptp(values)) == 0.0:
            w_stat, w_p = 1.0, 1.0
        else:
            result = scipy_stats.shapiro(values)
            w_stat, w_p = float(result.statistic), float(result.pvalue)
        row.shapiro_w = w_stat
        row.shapiro_p = w_p
        row.shapiro_violated = bool(w_p < 0.05)

    return row, boxplot


def compute_descriptives(
    dataset: DatasetRecord,
    request: DescriptivesRequest,
) -> DescriptivesResponse:
    start = time.perf_counter()
    _validate_request(dataset, request)
    group_order, buckets, n_ungrouped = _bucket_rows(dataset, request.split_by)

    rows: list[DescriptivesRow] = []
    boxplots: list[DescriptivesBoxplot] = []
    for variable in request.variables:
        plot_groups: list[BoxplotGroupData] = []
        for group in group_order:
            bucket = buckets[group]
            parsed = [to_finite_float(item.get(variable)) for item in bucket]
            valid = np.asarray([val for val in parsed if val is not None], dtype=np.float64)
            row, plot = _describe(
                variable,
                group,
                valid,
                len(bucket) - int(valid.size),
                with_shapiro=request.options.shapiro_wilk,
            )
            rows.append(row)
            if plot is not None:
                plot_groups.append(plot)
        boxplots.append(DescriptivesBoxplot(variable=variable, groups=plot_groups))

    split_by_is_numeric = False
    if request.split_by is not None:
        split_col = next(
            (col for col in dataset.summary.columns if col.name == request.split_by),
            None,
        )
        split_by_is_numeric = split_col is not None and split_col.kind == "numeric"

    selected_cols = list(request.variables)
    if request.split_by is not None:
        selected_cols.append(request.split_by)
    syntax_meta = build_syntax_metadata(dataset, selected_cols)
    python_syntax = generate_descriptives_syntax(
        dataset_name=dataset.summary.name,
        variables=request.variables,
        split_by=request.split_by,
        split_by_is_numeric=split_by_is_numeric,
        group_order=[name for name in group_order if name is not None],
        options=request.options,
        column_renames=syntax_meta.column_renames,
        variable_labels=syntax_meta.variable_labels,
        value_labels=syntax_meta.value_labels,
        measure_types=syntax_meta.measure_types,
    )

    compute_ms = round((time.perf_counter() - start) * 1000.0, 3)
    return DescriptivesResponse(
        analysis=DescriptivesAnalysisMetadata(
            dataset_id=dataset.summary.id,
            dataset_name=dataset.summary.name,
            variables=list(request.variables),
            split_by=request.split_by,
            group_order=[name for name in group_order if name is not None],
            n_total=len(dataset.rows),
            n_ungrouped=n_ungrouped,
            options=request.options,
        ),
        rows=rows,
        boxplots=boxplots if request.options.boxplot else None,
        python_syntax=python_syntax,
        compute_ms=compute_ms,
    )
