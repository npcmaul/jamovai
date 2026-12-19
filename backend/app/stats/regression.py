from __future__ import annotations

import time

import numpy as np
from scipy import stats as scipy_stats

from app.schemas.regression import (
    LinearRegressionAnalysis,
    LinearRegressionRequest,
    LinearRegressionResponse,
    RegressionCoefficient,
)
from app.stats.datasets import DatasetRecord
from app.stats.primitives import canonical_group_key, to_finite_float
from app.stats.regression_diagnostics import (
    DW_BOOTSTRAP_REPS,
    DW_BOOTSTRAP_SEED,
    compute_regression_diagnostics,
)
from app.stats.syntax import build_syntax_metadata, generate_linear_regression_syntax

MAX_FACTOR_LEVELS = 20


def _unscale(value: float, scale: float) -> float | None:
    value, scale = float(value), float(scale)
    unscaled = value * scale
    if not np.isfinite(unscaled) or (unscaled == 0.0 and value != 0.0):
        return None
    return unscaled


def compute_linear_regression(
    dataset: DatasetRecord,
    request: LinearRegressionRequest,
) -> LinearRegressionResponse:
    start = time.perf_counter()
    covariates, factors = request.covariates, request.factors
    predictors = [*covariates, *factors]
    if not predictors:
        raise ValueError("Select at least one predictor.")
    if len(set(predictors)) != len(predictors) or request.dependent_var in predictors:
        raise ValueError("Outcome and predictor variables must be distinct.")
    if set(request.reference_levels) - set(factors):
        raise ValueError("Reference levels can only be set for selected factors.")
    columns = {column.name: column for column in dataset.summary.columns}
    outcome = columns.get(request.dependent_var)
    if outcome is None:
        raise ValueError(f"Outcome variable '{request.dependent_var}' not found in dataset.")
    if outcome.kind != "numeric" or outcome.measure_type != "continuous":
        raise ValueError(f"Outcome variable '{request.dependent_var}' must be continuous.")
    for name in covariates:
        column = columns.get(name)
        if column is None:
            raise ValueError(f"Covariate '{name}' not found in dataset.")
        if column.kind != "numeric" or column.measure_type != "continuous":
            raise ValueError(f"Covariate '{name}' must be continuous.")
    for name in factors:
        column = columns.get(name)
        if column is None:
            raise ValueError(f"Factor '{name}' not found in dataset.")
        if column.kind != "categorical" and column.measure_type == "continuous":
            raise ValueError(f"Factor '{name}' must be categorical or marked nominal/ordinal.")

    complete: list[tuple[float, list[float], list[str]]] = []
    for row in dataset.rows:
        y = to_finite_float(row.get(request.dependent_var))
        xs = [to_finite_float(row.get(name)) for name in covariates]
        levels = [canonical_group_key(row.get(name)) for name in factors]
        if y is not None and all(x is not None for x in xs) and all(levels):
            complete.append((y, [float(x) for x in xs if x is not None], levels))
    n_total, n_used = len(dataset.rows), len(complete)
    if n_used < 3:
        raise ValueError("Linear regression requires at least 3 complete observations.")
    y = np.asarray([item[0] for item in complete], dtype=np.float64)
    if float(np.ptp(y)) == 0.0:
        raise ValueError("Outcome must vary to fit a linear regression model.")

    levels_by_factor: dict[str, list[str]] = {}
    references: dict[str, str] = {}
    for index, name in enumerate(factors):
        levels = sorted({item[2][index] for item in complete})
        if len(levels) < 2:
            raise ValueError(f"Factor '{name}' must have at least 2 complete-case levels.")
        if len(levels) > MAX_FACTOR_LEVELS:
            raise ValueError(
                f"Factor '{name}' has more than {MAX_FACTOR_LEVELS} complete-case levels."
            )
        reference = request.reference_levels.get(name, levels[0])
        if columns[name].kind == "numeric":
            reference_value = to_finite_float(reference)
            if reference_value is not None:
                reference = canonical_group_key(reference_value)
        if reference not in levels:
            raise ValueError(
                f"Reference level '{reference}' for factor '{name}' is not present "
                "in the complete-case data."
            )
        levels_by_factor[name] = levels
        references[name] = reference
    feature_names = list(covariates)
    feature_predictors = list(covariates)
    feature_levels: list[str | None] = [None] * len(covariates)
    feature_values = [np.asarray([item[1][i] for item in complete]) for i in range(len(covariates))]
    for index, name in enumerate(factors):
        reference = references[name]
        for level in levels_by_factor[name]:
            if level != reference:
                feature_names.append(
                    f"{columns[name].label or name}[{columns[name].value_labels.get(level, level)}]"
                )
                feature_predictors.append(name)
                feature_levels.append(level)
                feature_values.append(
                    np.asarray([float(item[2][index] == level) for item in complete])
                )
    x = np.column_stack([np.ones(n_used), *feature_values])
    rank = int(np.linalg.matrix_rank(x))
    if rank != x.shape[1]:
        raise ValueError(
            "The selected predictors are perfectly collinear; remove a redundant term."
        )
    df_model, df_resid = rank - 1, n_used - rank
    if df_resid < 1:
        raise ValueError("The model needs more complete observations than estimated parameters.")
    y_scale = float(np.max(np.abs(y)))
    scaled_y = y / y_scale
    beta = np.linalg.lstsq(x, scaled_y, rcond=None)[0]
    residuals = scaled_y - x @ beta
    rss = float(residuals @ residuals)
    tss = float(np.sum((scaled_y - float(np.mean(scaled_y))) ** 2))
    if rss <= np.finfo(float).eps * tss * n_used:
        residuals, rss = np.zeros_like(residuals), 0.0
    r_squared = min(1.0, max(0.0, 1.0 - rss / tss))
    adjusted = 1.0 - (1.0 - r_squared) * (n_used - 1) / df_resid
    mse = rss / df_resid
    rmse = float(np.sqrt(rss / n_used) * y_scale)
    if mse > 0.0:
        inverse_x = np.linalg.pinv(x)
        covariance = (inverse_x @ inverse_x.T) * mse
        standard_errors = np.sqrt(np.maximum(np.diag(covariance), 0.0))
        statistics = beta / standard_errors
        p_values = 2.0 * scipy_stats.t.sf(np.abs(statistics), df_resid)
        critical = float(scipy_stats.t.ppf(0.975, df_resid))
    else:
        standard_errors = np.zeros(rank)
        statistics = p_values = np.full(rank, np.nan)
        critical = 0.0
    sd_y = float(np.std(scaled_y, ddof=1))
    coefficients = []
    for i, estimate in enumerate(beta):
        predictor = "Intercept" if i == 0 else feature_predictors[i - 1]
        level = None if i == 0 else feature_levels[i - 1]
        sd_x = float(np.std(x[:, i], ddof=1)) if i else 0.0
        p_value = float(p_values[i]) if np.isfinite(p_values[i]) else None
        se = float(standard_errors[i]) if mse > 0.0 else None
        coefficients.append(
            RegressionCoefficient(
                term="Intercept" if i == 0 else feature_names[i - 1],
                predictor=predictor,
                level=level,
                level_label=(
                    columns[predictor].value_labels.get(level, level)
                    if level is not None
                    else None
                ),
                estimate=float(float(estimate) * y_scale) + 0.0,
                standard_error=_unscale(se, y_scale) if se is not None else None,
                statistic=float(statistics[i]) if p_value is not None else None,
                p_value=p_value,
                ci_low=_unscale(estimate - critical * standard_errors[i], y_scale)
                if se is not None
                else None,
                ci_high=_unscale(estimate + critical * standard_errors[i], y_scale)
                if se is not None
                else None,
                standardized_beta=(
                    float(estimate * sd_x / sd_y)
                    if request.options.standardized_beta and i > 0 and predictor in covariates
                    else None
                ),
            )
        )

    term_columns: dict[str, list[int]] = {}
    for index, predictor in enumerate(feature_predictors):
        term_columns.setdefault(predictor, []).append(index)
    diagnostics = compute_regression_diagnostics(x, residuals, term_columns)
    meta = build_syntax_metadata(dataset, [request.dependent_var, *predictors])
    python_syntax = generate_linear_regression_syntax(
        dataset_name=dataset.summary.name,
        dependent_var=request.dependent_var,
        covariates=list(covariates),
        factors=list(factors),
        numeric_factors=[name for name in factors if columns[name].kind == "numeric"],
        reference_levels=references,
        standardized_beta=request.options.standardized_beta,
        dw_reps=DW_BOOTSTRAP_REPS,
        dw_seed=DW_BOOTSTRAP_SEED,
        column_renames=meta.column_renames,
        variable_labels=meta.variable_labels,
        value_labels=meta.value_labels,
        measure_types=meta.measure_types,
    )
    notes = []
    if n_used < n_total:
        notes.append(f"{n_total - n_used} rows excluded by listwise deletion.")
    return LinearRegressionResponse(
        analysis=LinearRegressionAnalysis(
            dataset_id=dataset.summary.id,
            dataset_name=dataset.summary.name,
            dependent_var=request.dependent_var,
            covariates=list(covariates),
            factors=list(factors),
            reference_levels=references,
            n_total=n_total,
            n_used=n_used,
            n_excluded=n_total - n_used,
            options=request.options,
        ),
        coefficients=coefficients,
        r_squared=r_squared,
        adjusted_r_squared=adjusted,
        f_statistic=(
            float((max(0.0, tss - rss) / df_model) / mse) if mse > 0.0 else None
        ),
        f_p_value=(
            float(scipy_stats.f.sf((max(0.0, tss - rss) / df_model) / mse, df_model, df_resid))
            if mse > 0.0
            else None
        ),
        df_model=df_model,
        df_residual=df_resid,
        rmse=rmse,
        diagnostics=diagnostics,
        python_syntax=python_syntax,
        notes=notes,
        compute_ms=round((time.perf_counter() - start) * 1000.0, 3),
    )
