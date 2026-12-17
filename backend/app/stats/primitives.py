from __future__ import annotations

import math

import numpy as np
from scipy import stats as scipy_stats

from app.schemas.stats import BoxplotGroupData, GroupDescriptives


def canonical_group_key(raw: str | float | int | None) -> str:
    if raw is None or isinstance(raw, bool):
        return ""
    if isinstance(raw, int):
        return str(raw)
    if isinstance(raw, float):
        if not math.isfinite(raw):
            return ""
        if raw == 0.0:
            return "0"
        return str(int(raw)) if raw.is_integer() else repr(raw)
    return str(raw).strip()


def to_finite_float(value: str | float | int | None) -> float | None:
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


def compute_sample_moments(values: np.ndarray) -> tuple[float, float, float]:
    n = int(values.size)
    if n < 2:
        raise ValueError("At least 2 observations are required to compute sample moments.")
    if float(np.ptp(values)) == 0.0:
        constant = float(values[0])
        return (0.0 if constant == 0.0 else constant), 0.0, 0.0
    mean = float(np.mean(values))
    sd = float(np.std(values, ddof=1))
    se = float(sd / math.sqrt(n))
    return mean, sd, se


def compute_group_descriptives(name: str, values: np.ndarray) -> GroupDescriptives:
    n = int(values.size)
    mean, sd, se = compute_sample_moments(values)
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


def compute_boxplot_group(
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


def _clean_zero(value: float) -> float:
    return 0.0 if value == 0.0 else float(value)


def _kth_pairwise_diff(x_s: np.ndarray, y_s: np.ndarray, k: int) -> float:
    n1, n2 = int(x_s.size), int(y_s.size)
    lo, hi = float(x_s[0] - y_s[-1]), float(x_s[-1] - y_s[0])
    if lo == hi or k <= 1:
        return _clean_zero(lo)
    if k >= n1 * n2:
        return _clean_zero(hi)
    for _ in range(64):
        mid = lo * 0.5 + hi * 0.5
        if mid == lo or mid == hi:
            break
        cnt = int(
            np.sum(
                n2 - np.searchsorted(y_s, x_s - mid, side="left")
                if n1 <= n2
                else np.searchsorted(x_s, y_s + mid, side="right")
            )
        )
        if cnt >= k:
            hi = mid
        else:
            lo = mid
    return _clean_zero(hi)


def compute_hodges_lehmann_ci(
    g1: np.ndarray, g2: np.ndarray
) -> tuple[float, float | None, float | None]:
    """Compute Hodges-Lehmann median shift (g1 - g2) and distribution-free 95% CI."""
    n1, n2 = int(g1.size), int(g2.size)
    n_pairs = n1 * n2
    x_s, y_s = np.sort(g1), np.sort(g2)
    diffs = np.sort(np.subtract.outer(x_s, y_s).ravel()) if n_pairs <= 200_000 else None

    def kth(k: int) -> float:
        return (
            _clean_zero(float(diffs[k - 1]))
            if diffs is not None
            else _kth_pairwise_diff(x_s, y_s, k)
        )

    hl = (
        kth((n_pairs + 1) // 2)
        if n_pairs % 2 == 1
        else _clean_zero(0.5 * (kth(n_pairs // 2) + kth(n_pairs // 2 + 1)))
    )
    sigma = math.sqrt(n_pairs * (n1 + n2 + 1) / 12.0)
    k_ci = math.floor(n_pairs / 2.0 - float(scipy_stats.norm.ppf(0.975)) * sigma + 0.5)
    return (hl, None, None) if k_ci < 1 else (hl, kth(k_ci), kth(n_pairs - k_ci + 1))
