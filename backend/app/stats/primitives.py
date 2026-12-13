from __future__ import annotations

import math

import numpy as np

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
