from __future__ import annotations

import numpy as np
from scipy import stats as scipy_stats

from app.schemas.regression import CollinearityTerm, RegressionDiagnostics

DW_BOOTSTRAP_REPS = 1000
DW_BOOTSTRAP_SEED = 20260
DW_BOOTSTRAP_BATCH_SIZE = 8
SHAPIRO_MAX_N = 5000
ALPHA = 0.05
VIF_ALERT = 10.0


def durbin_watson(residuals: np.ndarray) -> np.ndarray:
    return np.sum(np.diff(residuals, axis=0) ** 2, axis=0) / np.sum(residuals**2, axis=0)


def compute_regression_diagnostics(
    x: np.ndarray,
    residuals: np.ndarray,
    term_columns: dict[str, list[int]],
) -> RegressionDiagnostics:
    n, p = x.shape
    notes: list[str] = []
    fitted_exactly = not bool(np.any(residuals))
    shapiro_w = shapiro_p = None
    if not fitted_exactly and 3 <= n <= SHAPIRO_MAX_N:
        shapiro = scipy_stats.shapiro(residuals)
        shapiro_w, shapiro_p = float(shapiro.statistic), float(shapiro.pvalue)
        if shapiro_p < ALPHA:
            notes.append(
                "Residuals depart from normality (Shapiro-Wilk p < .05); "
                "inference may be unreliable in small samples."
            )

    bp_statistic = bp_p = None
    squared = residuals**2
    if not fitted_exactly and float(np.ptp(squared)) > 0.0:
        aux_fit = x @ np.linalg.lstsq(x, squared, rcond=None)[0]
        centered = squared - float(np.mean(squared))
        aux_rss = float(np.sum((squared - aux_fit) ** 2))
        aux_r2 = min(1.0, max(0.0, 1.0 - aux_rss / float(centered @ centered)))
        bp_statistic = n * aux_r2
        bp_p = float(scipy_stats.chi2.sf(bp_statistic, p - 1))
        if bp_p < ALPHA:
            notes.append(
                "Residual variance changes with the predictors (Breusch-Pagan p < .05); "
                "standard errors may be biased."
            )

    dw_statistic = autocorrelation = dw_p = None
    if not fitted_exactly:
        dw_statistic = float(durbin_watson(residuals))
        autocorrelation = float(
            (residuals[1:] @ residuals[:-1]) / (residuals @ residuals)
        )
        q = np.linalg.qr(x)[0]
        rng = np.random.default_rng(DW_BOOTSTRAP_SEED)
        lower_tail = upper_tail = valid_count = 0
        for start in range(0, DW_BOOTSTRAP_REPS, DW_BOOTSTRAP_BATCH_SIZE):
            batch_size = min(DW_BOOTSTRAP_BATCH_SIZE, DW_BOOTSTRAP_REPS - start)
            draws = residuals[rng.integers(0, n, size=(n, batch_size))]
            boot = draws - q @ (q.T @ draws)
            valid = np.sum(boot**2, axis=0) > 0.0
            valid_boot = boot[:, valid]
            boot_dw = durbin_watson(valid_boot)
            valid_count += int(boot_dw.size)
            lower_tail += int(np.sum(dw_statistic >= boot_dw))
            upper_tail += int(np.sum(dw_statistic <= boot_dw))
        if valid_count:
            dw_p = min(
                1.0,
                2.0 * (min(lower_tail, upper_tail) + 1) / (valid_count + 1),
            )
            if dw_p < ALPHA:
                notes.append(
                    "Residuals are autocorrelated (Durbin-Watson p < .05); "
                    "observations may not be independent."
                )

    collinearity = _generalized_vif(x[:, 1:], term_columns)
    flagged = [term.predictor for term in collinearity if term.gvif_adjusted**2 > VIF_ALERT]
    if flagged:
        notes.append(f"High collinearity (VIF > {VIF_ALERT:g}) for: {', '.join(flagged)}.")
    return RegressionDiagnostics(
        shapiro_w=shapiro_w,
        shapiro_p=shapiro_p,
        breusch_pagan=bp_statistic,
        breusch_pagan_df=p - 1,
        breusch_pagan_p=bp_p,
        durbin_watson=dw_statistic,
        autocorrelation=autocorrelation,
        durbin_watson_p=dw_p,
        durbin_watson_reps=DW_BOOTSTRAP_REPS,
        durbin_watson_seed=DW_BOOTSTRAP_SEED,
        collinearity=collinearity,
        notes=notes,
    )


def _generalized_vif(
    features: np.ndarray,
    term_columns: dict[str, list[int]],
) -> list[CollinearityTerm]:
    terms = []
    correlation = np.atleast_2d(np.corrcoef(features, rowvar=False))
    full_logdet = np.linalg.slogdet(correlation)[1]
    for predictor, columns in term_columns.items():
        others = [i for i in range(features.shape[1]) if i not in columns]
        gvif = 1.0
        if others:
            own_logdet = np.linalg.slogdet(correlation[np.ix_(columns, columns)])[1]
            other_logdet = np.linalg.slogdet(correlation[np.ix_(others, others)])[1]
            gvif = max(1.0, float(np.exp(own_logdet + other_logdet - full_logdet)))
        terms.append(
            CollinearityTerm(
                predictor=predictor,
                df=len(columns),
                gvif=gvif,
                tolerance=1.0 / gvif,
                gvif_adjusted=gvif ** (1.0 / (2 * len(columns))),
            )
        )
    return terms
