"""Runnable Python syntax generators mirroring active JamovAI analysis options."""

from __future__ import annotations

from dataclasses import dataclass
from typing import TYPE_CHECKING

from app.schemas.anova import OneWayAnovaOptions
from app.schemas.chi_square import ChiSquareOptions
from app.schemas.correlation import CorrelationMatrixOptions
from app.schemas.descriptives import DescriptivesOptions
from app.schemas.one_sample_ttest import OneSampleTTestOptions
from app.schemas.paired_ttest import PairedTTestOptions
from app.schemas.stats import IndependentTTestOptions

if TYPE_CHECKING:
    from app.stats.datasets import DatasetRecord


@dataclass(frozen=True, slots=True)
class SyntaxVariableMetadata:
    column_renames: dict[str, str]
    variable_labels: dict[str, str]
    value_labels: dict[str, dict[str, str]]
    measure_types: dict[str, str]


def build_syntax_metadata(
    dataset: DatasetRecord,
    selected_names: list[str],
) -> SyntaxVariableMetadata:
    source_map = dataset.source_columns
    column_renames = {
        src: col.name
        for col in dataset.summary.columns
        if (src := source_map.get(col.name, col.name)) != col.name
    }
    variable_labels: dict[str, str] = {}
    value_labels: dict[str, dict[str, str]] = {}
    measure_types: dict[str, str] = {}
    selected = set(selected_names)
    for col in dataset.summary.columns:
        if col.name not in selected:
            continue
        measure_types[col.name] = col.measure_type or (
            "continuous" if col.kind == "numeric" else "nominal"
        )
        if col.label:
            variable_labels[col.name] = col.label
        if col.value_labels:
            value_labels[col.name] = dict(col.value_labels)
    return SyntaxVariableMetadata(
        column_renames=column_renames,
        variable_labels=variable_labels,
        value_labels=value_labels,
        measure_types=measure_types,
    )


def _metadata_header_lines(
    *,
    variable_labels: dict[str, str] | None,
    value_labels: dict[str, dict[str, str]] | None,
    measure_types: dict[str, str] | None,
) -> list[str]:
    lines: list[str] = []
    if measure_types:
        lines.append(f"MEASURE_TYPES = {dict(measure_types)!r}")
    if variable_labels:
        lines.append(f"VARIABLE_LABELS = {dict(variable_labels)!r}")
    if value_labels:
        lines.append(f"VALUE_LABELS = {dict(value_labels)!r}")
    return lines


def _csv_preamble_lines(
    group_numeric_var: str,
    *,
    column_renames: dict[str, str] | None = None,
) -> list[str]:
    preamble: list[str] = []
    if column_renames:
        preamble.extend(
            [
                f"SOURCE_COLUMN_MAP = {dict(column_renames)!r}",
                "",
            ]
        )
    row_expr = (
        "        {SOURCE_COLUMN_MAP.get((k or '').strip(), (k or '').strip()): v "
        "for k, v in r.items()}"
        if column_renames
        else "        {(k or '').strip(): v for k, v in r.items()}"
    )
    preamble.extend(
        [
            "MISSING = {'', 'na', 'n/a', 'nan', 'null', 'none'}",
            "",
            "",
            "def is_missing(raw):",
            "    return not isinstance(raw, str) or raw.strip().lower() in MISSING",
            "",
            "",
            "def to_number(raw):",
            "    if is_missing(raw):",
            "        return None",
            "    try:",
            "        value = float(raw.strip())",
            "    except ValueError:",
            "        return None",
            "    return value if math.isfinite(value) else None",
            "",
            "",
            "def group_key(raw):",
            "    if is_missing(raw):",
            "        return ''",
            f"    if {group_numeric_var}:",
            "        num = to_number(raw)",
            "        if num is None:",
            "            return ''",
            "        if num == 0.0:",
            "            return '0'",
            "        return str(int(num)) if num.is_integer() else repr(num)",
            "    return raw.strip()",
            "",
            "",
            "with open(DATASET_PATH, newline='', encoding='utf-8-sig') as f:",
            "    rows = [",
            row_expr,
            "        for r in csv.DictReader(f)",
            "        if not all(is_missing(v) for v in r.values())",
            "    ]",
        ]
    )
    return preamble


def generate_independent_ttest_syntax(
    *,
    dataset_name: str,
    dependent_var: str,
    grouping_var: str,
    group_order: list[str],
    options: IndependentTTestOptions,
    grouping_is_numeric: bool = False,
    column_renames: dict[str, str] | None = None,
    variable_labels: dict[str, str] | None = None,
    value_labels: dict[str, dict[str, str]] | None = None,
    measure_types: dict[str, str] | None = None,
) -> str:
    """Generate clean, self-contained Python (csv + numpy + scipy.stats) matching active options."""
    g1_name = group_order[0] if len(group_order) > 0 else "Group1"
    g2_name = group_order[1] if len(group_order) > 1 else "Group2"
    dep_label = (variable_labels or {}).get(dependent_var, dependent_var)
    grp_label = (variable_labels or {}).get(grouping_var, grouping_var)
    grp_value_map = (value_labels or {}).get(grouping_var, {})
    g1_label = grp_value_map.get(g1_name, g1_name)
    g2_label = grp_value_map.get(g2_name, g2_name)
    metadata_lines = _metadata_header_lines(
        variable_labels=variable_labels,
        value_labels=value_labels,
        measure_types=measure_types,
    )

    lines: list[str] = [
        "# JamovAI — Reproducible Independent Samples t-Test (Python)",
        "import csv",
        "import math",
        "import sys",
        "import numpy as np",
        "from scipy import stats",
        "",
        f"DATASET_PATH = sys.argv[1] if len(sys.argv) > 1 else {dataset_name!r}",
        f"DEPENDENT_VAR = {dependent_var!r}",
        f"GROUPING_VAR = {grouping_var!r}",
        f"GROUPING_NUMERIC = {grouping_is_numeric!r}",
        f"GROUP_1, GROUP_2 = {g1_name!r}, {g2_name!r}",
        f"DEP_LABEL = {dep_label!r}",
        f"GRP_LABEL = {grp_label!r}",
        f"GROUP_1_LABEL, GROUP_2_LABEL = {g1_label!r}, {g2_label!r}",
        *metadata_lines,
        "",
        *_csv_preamble_lines("GROUPING_NUMERIC", column_renames=column_renames),
        "",
        "grouped = {GROUP_1: [], GROUP_2: []}",
        "for row in rows:",
        "    grp = group_key(row.get(GROUPING_VAR))",
        "    val = to_number(row.get(DEPENDENT_VAR))",
        "    if grp in grouped and val is not None:",
        "        grouped[grp].append(val)",
        "",
        "g1 = np.asarray(grouped[GROUP_1], dtype=np.float64)",
        "g2 = np.asarray(grouped[GROUP_2], dtype=np.float64)",
        "n1, n2 = g1.size, g2.size",
        "def group_moments(arr):",
        "    if float(np.ptp(arr)) == 0.0:",
        "        constant = float(arr[0])",
        "        return (0.0 if constant == 0.0 else constant), 0.0",
        "    return float(arr.mean()), float(arr.std(ddof=1))",
        "m1, s1 = group_moments(g1)",
        "m2, s2 = group_moments(g2)",
        "mean_diff = m1 - m2",
        "df_pooled = n1 + n2 - 2",
        "s_pooled = math.sqrt(((n1 - 1) * s1**2 + (n2 - 1) * s2**2) / df_pooled)",
        "",
        "print(f'Group Descriptives ({DEP_LABEL} by {GRP_LABEL}):')",
        "print(f'  {GROUP_1_LABEL}: n={n1}, mean={m1:.3f}, sd={s1:.3f}')",
        "print(f'  {GROUP_2_LABEL}: n={n2}, mean={m2:.3f}, sd={s2:.3f}')",
    ]

    if options.student_t:
        lines.extend(
            [
                "",
                "# Student's independent samples t-test (equal variances assumed)",
                "if s_pooled == 0.0:",
                "    student_stat, student_p, se_student = (",
                "        (0.0, 1.0, 0.0) if mean_diff == 0.0 else (float('inf'), 0.0, 0.0)",
                "    )",
                "else:",
                "    student = stats.ttest_ind(g1, g2, equal_var=True)",
                "    student_stat, student_p = float(student.statistic), float(student.pvalue)",
                "    se_student = s_pooled * math.sqrt(1.0 / n1 + 1.0 / n2)",
                "t_crit_s = float(stats.t.ppf(0.975, df_pooled))",
                "ci_s = (mean_diff - t_crit_s * se_student, mean_diff + t_crit_s * se_student)",
                "print(",
                "    f\"Student's t: t={student_stat:.3f}, df={df_pooled}, \"",
                "    f'p={student_p:.5f}, 95% CI=[{ci_s[0]:.2f}, {ci_s[1]:.2f}]'",
                ")",
            ]
        )

    if options.welch_t:
        lines.extend(
            [
                "",
                "# Welch's independent samples t-test (unequal variances robust)",
                "v1, v2 = (s1**2) / n1, (s2**2) / n2",
                "v_sum = v1 + v2",
                "if v_sum == 0.0:",
                "    welch_stat, welch_p, welch_df, se_welch = 0.0, 1.0, float(df_pooled), 0.0",
                "else:",
                "    welch = stats.ttest_ind(g1, g2, equal_var=False)",
                "    welch_stat, welch_p = float(welch.statistic), float(welch.pvalue)",
                "    welch_df = (v_sum**2) / ((v1**2) / (n1 - 1) + (v2**2) / (n2 - 1))",
                "    se_welch = math.sqrt(v_sum)",
                "t_crit_w = float(stats.t.ppf(0.975, welch_df))",
                "ci_w = (mean_diff - t_crit_w * se_welch, mean_diff + t_crit_w * se_welch)",
                "print(",
                "    f\"Welch's t: t={welch_stat:.3f}, df={welch_df:.2f}, \"",
                "    f'p={welch_p:.5f}, 95% CI=[{ci_w[0]:.2f}, {ci_w[1]:.2f}]'",
                ")",
            ]
        )

    if options.mann_whitney:
        lines.extend([
            "",
            "# Non-parametric Mann-Whitney U, Hodges-Lehmann shift & 95% CI",
            "n_pairs = n1 * n2",
            "if float(np.ptp(np.concatenate([g1, g2]))) == 0.0:",
            "    u1, u_stat, mw_p = n_pairs / 2.0, n_pairs / 2.0, 1.0",
            "else:",
            "    mw = stats.mannwhitneyu(g1, g2, alternative='two-sided', method='auto')",
            "    u1 = float(mw.statistic)",
            "    u_stat, mw_p = min(u1, n_pairs - u1), (",
            "        float(mw.pvalue) if math.isfinite(float(mw.pvalue)) else 1.0)",
            "x_s, y_s = np.sort(g1), np.sort(g2)",
            "_mw_d = np.sort(np.subtract.outer(x_s, y_s).ravel()) if n_pairs <= 200_000 else None",
            "def _kth_diff(k):",
            "    if _mw_d is not None:",
            "        v = float(_mw_d[k - 1]); return 0.0 if v == 0.0 else v",
            "    lo, hi = float(x_s[0] - y_s[-1]), float(x_s[-1] - y_s[0])",
            "    if lo == hi or k <= 1: return 0.0 if lo == 0.0 else lo",
            "    if k >= n_pairs: return 0.0 if hi == 0.0 else hi",
            "    for _ in range(64):",
            "        mid = lo * 0.5 + hi * 0.5",
            "        if mid == lo or mid == hi: break",
            "        cnt = int(np.sum(n2 - np.searchsorted(y_s, x_s - mid, side='left')",
            "            if n1 <= n2 else np.searchsorted(x_s, y_s + mid, side='right')))",
            "        if cnt >= k: hi = mid",
            "        else: lo = mid",
            "    return 0.0 if hi == 0.0 else hi",
            "hl_diff = _kth_diff((n_pairs + 1) // 2) if n_pairs % 2 == 1 else (",
            "    0.5 * (_kth_diff(n_pairs // 2) + _kth_diff(n_pairs // 2 + 1)))",
            "hl_diff = 0.0 if hl_diff == 0.0 else hl_diff",
            "k_ci = math.floor(n_pairs / 2.0 - float(stats.norm.ppf(0.975)) *",
            "    math.sqrt(n_pairs * (n1 + n2 + 1) / 12.0) + 0.5)",
            "ci_text = (",
            "    'NA' if k_ci < 1",
            "    else f'[{_kth_diff(k_ci):.2f}, {_kth_diff(n_pairs - k_ci + 1):.2f}]'",
            ")",
            "print(",
            "    f'Mann-Whitney U: U={u_stat:.1f}, p={mw_p:.5f}, '",
            "    f'HL={hl_diff:.3f}, 95% CI={ci_text}'",
            ")",
        ])
        if options.cohens_d:
            lines.extend([
                "r_rb = (2.0 * u1) / n_pairs - 1.0",
                "print(f'Rank-Biserial r: {(0.0 if r_rb == 0.0 else r_rb):.3f}')",
            ])

    if options.cohens_d and (options.student_t or options.welch_t):
        lines.extend(
            [
                "",
                "# Effect size (Cohen's d using pooled SD, ddof=1)",
                "cohens_d = mean_diff / s_pooled if s_pooled > 0 else 0.0",
                "print(f\"Cohen's d: {cohens_d:.3f}\")",
            ]
        )

    if options.levene:
        lines.extend(
            [
                "",
                "# Homogeneity of variances (classic Levene's test, center='mean')",
                "if s1 == 0.0 and s2 == 0.0:",
                "    lev_stat, lev_p = 0.0, 1.0",
                "else:",
                "    lev = stats.levene(g1, g2, center='mean')",
                "    lev_stat, lev_p = float(lev.statistic), float(lev.pvalue)",
                "print(",
                "    f'Levene (mean): F={lev_stat:.3f}, '",
                "    f'df=(1, {df_pooled}), p={lev_p:.5f}'",
                ")",
            ]
        )

    if options.shapiro_wilk:
        lines.extend(
            [
                "",
                "# Normality test (Shapiro-Wilk on pooled within-group residuals + each group)",
                "def safe_shapiro(arr):",
                "    if float(np.ptp(arr)) == 0.0:",
                "        return 1.0, 1.0",
                "    res = stats.shapiro(arr)",
                "    return float(res.statistic), float(res.pvalue)",
                "residuals = np.concatenate([g1 - m1, g2 - m2])",
                "sh_res_w, sh_res_p = safe_shapiro(residuals)",
                "sh_g1_w, sh_g1_p = safe_shapiro(g1)",
                "sh_g2_w, sh_g2_p = safe_shapiro(g2)",
                "print(f'Shapiro-Wilk residuals: W={sh_res_w:.3f}, p={sh_res_p:.5f}')",
                "print(f'Shapiro-Wilk {GROUP_1_LABEL}: W={sh_g1_w:.3f}, p={sh_g1_p:.5f}')",
                "print(f'Shapiro-Wilk {GROUP_2_LABEL}: W={sh_g2_w:.3f}, p={sh_g2_p:.5f}')",
            ]
        )

    if options.boxplot:
        lines.extend(
            [
                "",
                "# Boxplot Tukey 5-number summary (plot with matplotlib: plt.boxplot([g1, g2]))",
                "for label, arr in ((GROUP_1_LABEL, g1), (GROUP_2_LABEL, g2)):",
                "    q1, med, q3 = np.percentile(arr, [25.0, 50.0, 75.0])",
                "    iqr = q3 - q1",
                "    low_f, high_f = q1 - 1.5 * iqr, q3 + 1.5 * iqr",
                "    inliers = arr[(arr >= low_f) & (arr <= high_f)]",
                "    n_out = int(np.sum((arr < low_f) | (arr > high_f)))",
                "    print(",
                "        f'Boxplot {label}: Q1={q1:.2f}, median={med:.2f}, Q3={q3:.2f}, '",
                "        f'whiskers=[{inliers.min():.2f}, {inliers.max():.2f}], outliers={n_out}'",
                "    )",
            ]
        )

    return "\n".join(lines) + "\n"


def generate_one_way_anova_syntax(
    *,
    dataset_name: str,
    dependent_var: str,
    grouping_var: str,
    group_order: list[str],
    options: OneWayAnovaOptions,
    grouping_is_numeric: bool = False,
    column_renames: dict[str, str] | None = None,
    variable_labels: dict[str, str] | None = None,
    value_labels: dict[str, dict[str, str]] | None = None,
    measure_types: dict[str, str] | None = None,
) -> str:
    dep_label = (variable_labels or {}).get(dependent_var, dependent_var)
    grp_label = (variable_labels or {}).get(grouping_var, grouping_var)
    grp_value_map = (value_labels or {}).get(grouping_var, {})
    group_labels = {name: grp_value_map.get(name, name) for name in group_order}
    metadata_lines = _metadata_header_lines(
        variable_labels=variable_labels,
        value_labels=value_labels,
        measure_types=measure_types,
    )

    lines: list[str] = [
        "# JamovAI - Reproducible One-Way ANOVA (Python)",
        "import csv",
        "import math",
        "import sys",
        "from itertools import combinations",
        "import numpy as np",
        "from scipy import stats",
        "",
        f"DATASET_PATH = sys.argv[1] if len(sys.argv) > 1 else {dataset_name!r}",
        f"DEPENDENT_VAR = {dependent_var!r}",
        f"GROUPING_VAR = {grouping_var!r}",
        f"GROUPING_NUMERIC = {grouping_is_numeric!r}",
        f"GROUPS = {list(group_order)!r}",
        f"GROUP_LABELS = {group_labels!r}",
        f"DEP_LABEL = {dep_label!r}",
        f"GRP_LABEL = {grp_label!r}",
        *metadata_lines,
        "",
        *_csv_preamble_lines("GROUPING_NUMERIC", column_renames=column_renames),
        "",
        "grouped = {name: [] for name in GROUPS}",
        "for row in rows:",
        "    grp = group_key(row.get(GROUPING_VAR))",
        "    val = to_number(row.get(DEPENDENT_VAR))",
        "    if grp in grouped and val is not None:",
        "        grouped[grp].append(val)",
        "",
        "arrays = [np.asarray(grouped[name], dtype=np.float64) for name in GROUPS]",
        "k = len(arrays)",
        "n_total = sum(a.size for a in arrays)",
        "def group_moments(arr):",
        "    if float(np.ptp(arr)) == 0.0:",
        "        constant = float(arr[0])",
        "        return (0.0 if constant == 0.0 else constant), 0.0",
        "    return float(arr.mean()), float(arr.std(ddof=1))",
        "all_values = np.concatenate(arrays)",
        "grand_mean, _ = group_moments(all_values)",
        "moments = [group_moments(a) for a in arrays]",
        "means = np.asarray([m for m, _ in moments], dtype=np.float64)",
        "sds = np.asarray([s for _, s in moments], dtype=np.float64)",
        "ss_between = sum(a.size * (m - grand_mean) ** 2 for a, m in zip(arrays, means))",
        "ss_within = sum(",
        "    0.0 if s == 0.0 else float(((a - m) ** 2).sum())",
        "    for a, m, s in zip(arrays, means, sds)",
        ")",
        "df1, df2 = k - 1, n_total - k",
        "ms_within = ss_within / df2",
        "",
        "print(f'Group Descriptives ({DEP_LABEL} by {GRP_LABEL}):')",
        "for name, a, m, s in zip(GROUPS, arrays, means, sds):",
        "    print(",
        "        f'  {GROUP_LABELS[name]}: n={a.size}, mean={m:.3f}, '",
        "        f'sd={s:.3f}'",
        "    )",
    ]

    if options.fisher:
        lines.extend(
            [
                "",
                "# Fisher's one-way ANOVA (equal variances assumed)",
                "if ss_within == 0.0:",
                "    fisher_f, fisher_p = (",
                "        (0.0, 1.0) if ss_between == 0.0 else (float('inf'), 0.0)",
                "    )",
                "else:",
                "    fisher_f = (ss_between / df1) / ms_within",
                "    fisher_p = float(stats.f.sf(fisher_f, df1, df2))",
                "print(f\"Fisher's F: F={fisher_f:.3f}, df=({df1}, {df2}), \"",
                "      f'p={fisher_p:.5f}')",
            ]
        )

    if options.effect_size:
        lines.extend(
            [
                "",
                "# Effect sizes (eta squared and omega squared)",
                "ss_total = ss_between + ss_within",
                "eta_sq = ss_between / ss_total if ss_total > 0 else 0.0",
                "omega_sq = (ss_between - df1 * ms_within) / (ss_total + ms_within) "
                "if ss_total > 0 else 0.0",
                "print(f'eta squared: {eta_sq:.3f}, omega squared: {omega_sq:.3f}')",
            ]
        )

    if options.welch:
        lines.extend(
            [
                "",
                "# Welch's one-way ANOVA (unequal variances robust)",
                "ns = np.asarray([a.size for a in arrays], dtype=np.float64)",
                "variances = np.asarray(",
                "    [0.0 if s == 0.0 else float(a.var(ddof=1)) for a, s in zip(arrays, sds)],",
                "    dtype=np.float64,",
                ")",
                "if np.all(variances > 0):",
                "    w = ns / variances",
                "    w_mean = (w * means).sum() / w.sum()",
                "    lam = ((1 - w / w.sum()) ** 2 / (ns - 1)).sum()",
                "    welch_f = ((w * (means - w_mean) ** 2).sum() / (k - 1)) / (",
                "        1 + 2 * (k - 2) * lam / (k**2 - 1)",
                "    )",
                "    welch_df2 = (k**2 - 1) / (3 * lam)",
                "    welch_p = stats.f.sf(welch_f, k - 1, welch_df2)",
                "    print(f\"Welch's F: F={welch_f:.3f}, df=({k - 1}, {welch_df2:.2f}), \"",
                "          f'p={welch_p:.5f}')",
                "else:",
                "    print(\"Welch's F: NA (a group has zero variance)\")",
            ]
        )

    if options.kruskal:
        lines.extend(
            [
                "if float(np.ptp(all_values)) == 0.0:",
                "    kruskal_h, kruskal_p = 0.0, 1.0",
                "else:",
                "    kw_res = stats.kruskal(*arrays)",
                "    kruskal_h, kruskal_p = float(kw_res.statistic), float(kw_res.pvalue)",
                "print(",
                "    f'Kruskal-Wallis: H={kruskal_h:.3f}, df={k - 1}, '",
                "    f'p={kruskal_p:.5f}'",
                ")",
            ]
        )
        if options.effect_size:
            lines.extend(
                [
                    "epsilon_sq = max(0.0, (kruskal_h - (k - 1)) / (n_total - k))",
                    "print(f'epsilon squared: {epsilon_sq:.3f}')",
                ]
            )

    if options.levene:
        lines.extend(
            [
                "",
                "# Homogeneity of variances (classic Levene's test, center='mean')",
                "deviations = [",
                "    np.zeros_like(a) if s == 0.0 else np.abs(a - m)",
                "    for a, m, s in zip(arrays, means, sds)",
                "]",
                "if all(float(np.ptp(spread)) == 0.0 for spread in deviations):",
                "    lev_stat, lev_p = 0.0, 1.0",
                "else:",
                "    lev = stats.levene(*arrays, center='mean')",
                "    lev_stat, lev_p = float(lev.statistic), float(lev.pvalue)",
                "print(f'Levene (mean): F={lev_stat:.3f}, df=({df1}, {df2}), '",
                "      f'p={lev_p:.5f}')",
            ]
        )

    if options.shapiro_wilk:
        lines.extend(
            [
                "",
                "# Normality test (Shapiro-Wilk on pooled residuals + each group with n >= 3)",
                "def safe_shapiro(arr):",
                "    if float(np.ptp(arr)) == 0.0:",
                "        return 1.0, 1.0",
                "    res = stats.shapiro(arr)",
                "    return float(res.statistic), float(res.pvalue)",
                "residuals = np.concatenate([",
                "    np.zeros_like(a) if s == 0.0 else a - m",
                "    for a, m, s in zip(arrays, means, sds)",
                "])",
                "sh_res_w, sh_res_p = safe_shapiro(residuals)",
                "print(f'Shapiro-Wilk residuals: W={sh_res_w:.3f}, p={sh_res_p:.5f}')",
                "for name, a in zip(GROUPS, arrays):",
                "    if 3 <= a.size <= 5000:",
                "        sh_w, sh_p = safe_shapiro(a)",
                "        print(",
                "            f'Shapiro-Wilk {GROUP_LABELS[name]}: '",
                "            f'W={sh_w:.3f}, p={sh_p:.5f}'",
                "        )",
            ]
        )

    if options.tukey:
        lines.extend(
            [
                "",
                "# Tukey HSD post-hoc comparisons (pooled variance)",
                "for i, j in combinations(range(k), 2):",
                "    diff = float(means[i] - means[j])",
                "    se = math.sqrt(ms_within * (1 / arrays[i].size + 1 / arrays[j].size))",
                "    t = diff / se if se > 0 else 0.0",
                "    p = (",
                "        stats.studentized_range.sf(abs(t) * math.sqrt(2), k, df2)",
                "        if se > 0",
                "        else 1.0",
                "    )",
                "    print(",
                "        f'Tukey {GROUP_LABELS[GROUPS[i]]} - {GROUP_LABELS[GROUPS[j]]}: '",
                "        f'diff={diff:.3f}, t={t:.3f}, p={min(1.0, p):.5f}'",
                "    )",
            ]
        )

    if options.games_howell:
        lines.extend(
            [
                "",
                "# Games-Howell post-hoc comparisons (unequal variances robust)",
                "if np.all(sds > 0):",
                "    for i, j in combinations(range(k), 2):",
                "        a, b = arrays[i], arrays[j]",
                "        va, vb = float(a.var(ddof=1)) / a.size, float(b.var(ddof=1)) / b.size",
                "        diff = float(means[i] - means[j])",
                "        t = diff / math.sqrt(va + vb)",
                "        df = (va + vb) ** 2 / (va**2 / (a.size - 1) + vb**2 / (b.size - 1))",
                "        p = stats.studentized_range.sf(abs(t) * math.sqrt(2), k, df)",
                "        print(",
                "            f'Games-Howell {GROUP_LABELS[GROUPS[i]]} - '",
                "            f'{GROUP_LABELS[GROUPS[j]]}: '",
                "            f'diff={diff:.3f}, t={t:.3f}, df={df:.2f}, p={min(1.0, p):.5f}'",
                "        )",
                "else:",
                "    print('Games-Howell: NA (a group has zero variance)')",
            ]
        )

    if options.dscf:
        lines.extend(
            [
                "def _dscf_pair(left, right):",
                "    na, nb = left.size, right.size",
                "    xraw = np.concatenate([left, right])",
                "    ranks = stats.rankdata(xraw, method='average')",
                "    ra = float(ranks[:na].sum())",
                "    rb = float(ranks[na:].sum())",
                "    u_min = min(",
                "        ra - na * (na + 1) / 2.0,",
                "        rb - nb * (nb + 1) / 2.0,",
                "    )",
                "    s = na + nb",
                "    _, counts = np.unique(ranks, return_counts=True)",
                "    ties = float(np.sum((counts.astype(np.float64) ** 3 - counts) / 12.0))",
                "    var = (na * nb / (s * (s - 1.0))) * ((s**3 - s) / 12.0 - ties)",
                "    if var <= 0.0:",
                "        return ra, 1.0",
                "    pstat = math.sqrt(2.0) * (u_min - na * nb / 2.0) / math.sqrt(var)",
                "    p = stats.studentized_range.sf(abs(pstat), k, np.inf)",
                "    return ra, min(1.0, float(p))",
                "for i, j in combinations(range(k), 2):",
                "    w_stat, dscf_p = _dscf_pair(arrays[i], arrays[j])",
                "    print(",
                "        f'DSCF {GROUP_LABELS[GROUPS[i]]} - {GROUP_LABELS[GROUPS[j]]}: '",
                "        f'W={w_stat:.3f}, p={dscf_p:.5f}'",
                "    )",
            ]
        )

    if options.boxplot:
        lines.extend(
            [
                "",
                "# Boxplot Tukey 5-number summary (plot with matplotlib: plt.boxplot(arrays))",
                "for name, arr in zip(GROUPS, arrays):",
                "    q1, med, q3 = np.percentile(arr, [25.0, 50.0, 75.0])",
                "    iqr = q3 - q1",
                "    low_f, high_f = q1 - 1.5 * iqr, q3 + 1.5 * iqr",
                "    inliers = arr[(arr >= low_f) & (arr <= high_f)]",
                "    n_out = int(np.sum((arr < low_f) | (arr > high_f)))",
                "    print(",
                "        f'Boxplot {GROUP_LABELS[name]}: Q1={q1:.2f}, median={med:.2f}, '",
                "        f'Q3={q3:.2f}, whiskers=[{inliers.min():.2f}, {inliers.max():.2f}], '",
                "        f'outliers={n_out}'",
                "    )",
            ]
        )

    return "\n".join(lines) + "\n"


def generate_descriptives_syntax(
    *,
    dataset_name: str,
    variables: list[str],
    split_by: str | None,
    group_order: list[str],
    options: DescriptivesOptions,
    split_by_is_numeric: bool = False,
    column_renames: dict[str, str] | None = None,
    variable_labels: dict[str, str] | None = None,
    value_labels: dict[str, dict[str, str]] | None = None,
    measure_types: dict[str, str] | None = None,
) -> str:
    groups_literal = repr(list(group_order)) if split_by is not None else "[None]"
    metadata_lines = _metadata_header_lines(
        variable_labels=variable_labels,
        value_labels=value_labels,
        measure_types=measure_types,
    )
    split_label = (variable_labels or {}).get(split_by, split_by) if split_by else None
    has_var_labels = bool(variable_labels)
    has_val_labels = bool(value_labels)

    label_expr = (
        "        var_label = VARIABLE_LABELS.get(variable, variable)"
        if has_var_labels
        else "        var_label = variable"
    )
    if has_val_labels:
        group_label_expr = (
            "        grp_label = VALUE_LABELS.get(SPLIT_BY, {}).get(group, group)"
            if split_by is not None
            else "        grp_label = group"
        )
    else:
        group_label_expr = "        grp_label = group"

    lines: list[str] = [
        "# JamovAI - Reproducible Descriptives (Python)",
        "import csv",
        "import math",
        "import sys",
        "import numpy as np",
        "from scipy import stats",
        "",
        f"DATASET_PATH = sys.argv[1] if len(sys.argv) > 1 else {dataset_name!r}",
        f"VARIABLES = {list(variables)!r}",
        f"SPLIT_BY = {split_by!r}",
        f"SPLIT_BY_LABEL = {split_label!r}",
        f"SPLIT_BY_NUMERIC = {split_by_is_numeric!r}",
        f"GROUPS = {groups_literal}",
        *metadata_lines,
        "",
        *_csv_preamble_lines("SPLIT_BY_NUMERIC", column_renames=column_renames),
        "",
        "",
        "def fmt(value):",
        "    return 'NA' if value is None or not math.isfinite(value) else f'{value:.3f}'",
        "",
        "",
        "def stat(fn, x, minimum=1):",
        "    return fmt(float(fn(x))) if x.size >= minimum else 'NA'",
        "",
        "",
        "def collect(variable, group):",
        "    values, n_missing = [], 0",
        "    for row in rows:",
        "        if SPLIT_BY is not None and group_key(row.get(SPLIT_BY)) != group:",
        "            continue",
        "        number = to_number(row.get(variable))",
        "        if number is None:",
        "            n_missing += 1",
        "        else:",
        "            values.append(number)",
        "    return np.asarray(values, dtype=np.float64), n_missing",
        "",
        "for variable in VARIABLES:",
        "    for group in GROUPS:",
        "        x, n_missing = collect(variable, group)",
        label_expr,
        group_label_expr,
        (
            "        label = var_label if group is None "
            "else f'{var_label} [{SPLIT_BY_LABEL}={grp_label}]'"
        ),
        "        parts = [f'n={x.size}', f'missing={n_missing}']",
    ]

    stat_specs: list[tuple[bool, str, str, int]] = [
        (options.mean, "mean", "np.mean", 1),
        (options.median, "median", "np.median", 1),
        (options.sd, "sd", "lambda a: 0.0 if float(np.ptp(a)) == 0.0 else np.std(a, ddof=1)", 2),
        (
            options.se,
            "se",
            "lambda a: 0.0 if float(np.ptp(a)) == 0.0 else np.std(a, ddof=1) / math.sqrt(a.size)",
            2,
        ),
        (options.minimum, "min", "np.min", 1),
        (options.maximum, "max", "np.max", 1),
        (options.quartiles, "q1", "lambda a: np.percentile(a, 25.0)", 1),
        (options.quartiles, "q3", "lambda a: np.percentile(a, 75.0)", 1),
        (options.iqr, "iqr", "lambda a: np.percentile(a, 75.0) - np.percentile(a, 25.0)", 1),
    ]
    for enabled, key, fn_expr, minimum in stat_specs:
        if enabled:
            lines.append(f"        parts.append('{key}=' + stat({fn_expr}, x, {minimum}))")
    lines.append("        print(f'{label}: ' + ', '.join(parts))")

    if options.shapiro_wilk:
        lines.extend(
            [
                "",
                "        # Normality test (Shapiro-Wilk needs 3 to 5000 observations)",
                "        if 3 <= x.size <= 5000:",
                "            if float(np.ptp(x)) == 0.0:",
                "                w, p = 1.0, 1.0",
                "            else:",
                "                res = stats.shapiro(x)",
                "                w, p = float(res.statistic), float(res.pvalue)",
                "            print(f'  Shapiro-Wilk: W={w:.3f}, p={p:.5f}')",
                "        else:",
                "            print('  Shapiro-Wilk: NA')",
            ]
        )

    if options.boxplot:
        lines.extend(
            [
                "",
                "        # Boxplot Tukey 5-number summary (plot with matplotlib: plt.boxplot(x))",
                "        if x.size >= 2:",
                "            q1, med, q3 = np.percentile(x, [25.0, 50.0, 75.0])",
                "            iqr = q3 - q1",
                "            low_f, high_f = q1 - 1.5 * iqr, q3 + 1.5 * iqr",
                "            inliers = x[(x >= low_f) & (x <= high_f)]",
                "            n_out = int(np.sum((x < low_f) | (x > high_f)))",
                "            print(",
                "                f'  Boxplot: Q1={q1:.2f}, median={med:.2f}, Q3={q3:.2f}, '",
                "                f'whiskers=[{inliers.min():.2f}, {inliers.max():.2f}], '",
                "                f'outliers={n_out}'",
                "            )",
            ]
        )

    return "\n".join(lines) + "\n"


def generate_one_sample_ttest_syntax(
    *,
    dataset_name: str,
    variable: str,
    test_value: float,
    options: OneSampleTTestOptions,
    column_renames: dict[str, str] | None = None,
    variable_labels: dict[str, str] | None = None,
    value_labels: dict[str, dict[str, str]] | None = None,
    measure_types: dict[str, str] | None = None,
) -> str:
    variable_label = (variable_labels or {}).get(variable, variable)
    metadata_lines = _metadata_header_lines(
        variable_labels=variable_labels,
        value_labels=value_labels,
        measure_types=measure_types,
    )

    lines: list[str] = [
        "# JamovAI - Reproducible One-Sample t-Test (Python)",
        "import csv",
        "import math",
        "import sys",
        "import numpy as np",
        "from scipy import stats",
        "",
        f"DATASET_PATH = sys.argv[1] if len(sys.argv) > 1 else {dataset_name!r}",
        f"VARIABLE = {variable!r}",
        f"VARIABLE_LABEL = {variable_label!r}",
        f"TEST_VALUE = {test_value!r}",
        *metadata_lines,
        "",
        *_csv_preamble_lines("False", column_renames=column_renames),
        "",
        "collected = []",
        "for row in rows:",
        "    value = to_number(row.get(VARIABLE))",
        "    if value is not None:",
        "        collected.append(value)",
        "",
        "sample = np.asarray(collected, dtype=np.float64)",
        "n = int(sample.size)",
        "df = float(n - 1)",
        "if float(np.ptp(sample)) == 0.0:",
        "    constant = float(sample[0])",
        "    mean, sd, se = (0.0 if constant == 0.0 else constant), 0.0, 0.0",
        "else:",
        "    mean = float(sample.mean())",
        "    sd = float(sample.std(ddof=1))",
        "    se = sd / math.sqrt(n)",
    ]

    if options.descriptives:
        lines.extend(
            [
                "",
                "print('One-Sample Descriptives:')",
                "print(",
                "    f'  {VARIABLE_LABEL}: n={n}, mean={mean:.3f}, sd={sd:.3f}, '",
                "    f'se={se:.3f}, test value={TEST_VALUE:.3f}'",
                ")",
            ]
        )

    if options.student_t:
        lines.extend(
            [
                "",
                "# Student's one-sample t-test of the mean against TEST_VALUE",
                "if se == 0.0:",
                "    if mean != TEST_VALUE:",
                "        print('The t statistic is undefined: every value equals each other, not "
                "the test value.')",
                "        statistic, p_value, ci_low, ci_high = float('nan'), float('nan'), "
                "mean, mean",
                "    else:",
                "        statistic, p_value, ci_low, ci_high = 0.0, 1.0, mean, mean",
                "else:",
                "    statistic = (mean - TEST_VALUE) / se",
                "    p_value = float(2.0 * stats.t.sf(abs(statistic), df))",
                "    margin = float(stats.t.ppf(0.975, df)) * se",
                "    ci_low, ci_high = mean - margin, mean + margin",
                "print(",
                "    f\"Student's t: t={statistic:.3f}, df={df:.0f}, p={p_value:.5f}, \"",
                "    f'95% CI=[{ci_low:.2f}, {ci_high:.2f}]'",
                ")",
            ]
        )

    if options.wilcoxon:
        lines.extend(
            [
                "",
                "# Non-parametric Wilcoxon signed-rank of values against TEST_VALUE",
                "difference = sample - TEST_VALUE",
            ]
        )
        lines.extend(_wilcoxon_syntax_lines("difference", options.cohens_d))
        lines.extend(
            [
                "_pm = TEST_VALUE + hl_val",
                "_pm = 0.0 if _pm == 0.0 else _pm",
                "print(f'Implied pseudomedian: {_pm:.3f}')",
            ]
        )

    if options.cohens_d and (options.student_t or not options.wilcoxon):
        lines.extend(
            [
                "",
                "# Effect size (Cohen's d against the test value, ddof=1)",
                "cohens_d = (mean - TEST_VALUE) / sd if sd > 0 else float('nan')",
                "print(f\"Cohen's d: {cohens_d:.3f}\")",
            ]
        )

    if options.shapiro_wilk:
        lines.extend(
            [
                "",
                "# Normality of the observed values (Shapiro-Wilk)",
                "if 3 <= n <= 5000:",
                "    if float(np.ptp(sample)) == 0.0:",
                "        sh_w, sh_p = 1.0, 1.0",
                "    else:",
                "        sh = stats.shapiro(sample)",
                "        sh_w, sh_p = float(sh.statistic), float(sh.pvalue)",
                "    print(f'Shapiro-Wilk: W={sh_w:.3f}, p={sh_p:.5f}')",
                "else:",
                "    print('Shapiro-Wilk needs between 3 and 5000 observations.')",
            ]
        )

    if options.boxplot:
        lines.extend(
            [
                "",
                "# Boxplot Tukey 5-number summary of the observed values",
                "if n >= 2:",
                "    q1, med, q3 = np.percentile(sample, [25.0, 50.0, 75.0])",
                "    iqr = q3 - q1",
                "    low_f, high_f = q1 - 1.5 * iqr, q3 + 1.5 * iqr",
                "    inliers = sample[(sample >= low_f) & (sample <= high_f)]",
                "    n_out = int(np.sum((sample < low_f) | (sample > high_f)))",
                "    print(",
                "        f'Boxplot {VARIABLE_LABEL}: Q1={q1:.2f}, median={med:.2f}, "
                "Q3={q3:.2f}, '",
                "        f'whiskers=[{inliers.min():.2f}, {inliers.max():.2f}], outliers={n_out}'",
                "    )",
            ]
        )

    return "\n".join(lines) + "\n"


def _wilcoxon_syntax_lines(
    diff_var: str, include_effect: bool, shift_expr: str | None = None
) -> list[str]:
    zero_hl = shift_expr if shift_expr is not None else "0.0"
    hl_e = f"hl_d + {shift_expr}" if shift_expr is not None else "hl_d"
    lo_e = f"c_lo + {shift_expr}" if shift_expr is not None else "c_lo"
    hi_e = f"c_hi + {shift_expr}" if shift_expr is not None else "c_hi"
    lines = [
        "",
        "# Non-parametric Wilcoxon signed-rank, Walsh Hodges-Lehmann & 95% CI",
        f"_nz = {diff_var}[{diff_var} != 0.0]; _m = int(_nz.size)",
        "if _m == 0:",
        f"    _zh = 0.0 if {zero_hl} == 0.0 else float({zero_hl})",
        "    w_plus, wx_p, hl_val, ci_text, r_rb = 0.0, 1.0, _zh, 'NA', 0.0",
        "else:",
        "    w_plus = float(np.sum(stats.rankdata(np.abs(_nz))[_nz > 0.0]))",
        "    w_plus = 0.0 if w_plus == 0.0 else w_plus",
        "    _wr = stats.wilcoxon(",
        "        _nz, zero_method='wilcox', alternative='two-sided', method='auto'",
        "    )",
        "    wx_p = float(_wr.pvalue) if math.isfinite(float(_wr.pvalue)) else 1.0",
        "    r_rb = (2.0 * w_plus) / (_m * (_m + 1) / 2.0) - 1.0",
        "    r_rb = 0.0 if r_rb == 0.0 else r_rb",
        "    _xs, _nw = np.sort(_nz), _m * (_m + 1) // 2",
        "    _wi, _wj = np.triu_indices(_m) if _nw <= 200_000 else (None, None)",
        "    _wl = np.sort(0.5 * (_xs[_wi] + _xs[_wj])) if _wi is not None else None",
        "    def _kw(k):",
        "        if _wl is not None: v = float(_wl[k - 1]); return 0.0 if v == 0.0 else v",
        "        lo, hi = float(_xs[0]), float(_xs[-1])",
        "        if lo == hi or k <= 1: return 0.0 if lo == 0.0 else lo",
        "        if k >= _nw: return 0.0 if hi == 0.0 else hi",
        "        for _ in range(64):",
        "            mid = lo * 0.5 + hi * 0.5",
        "            if mid == lo or mid == hi: break",
        "            ap = int(np.sum(np.searchsorted(_xs, 2.0 * mid - _xs, side='right')))",
        "            if (ap + int(np.searchsorted(_xs, mid, side='right'))) // 2 >= k: hi = mid",
        "            else: lo = mid",
        "        return 0.0 if hi == 0.0 else hi",
        "    hl_d = _kw((_nw + 1) // 2) if _nw % 2 == 1 else (",
        "        0.5 * (_kw(_nw // 2) + _kw(_nw // 2 + 1))",
        "    )",
        f"    hl_val = 0.0 if ({hl_e}) == 0.0 else ({hl_e})",
        "    _wsig = math.sqrt(_m * (_m + 1) * (2 * _m + 1) / 24.0)",
        "    _kc = math.floor(_nw / 2.0 - float(stats.norm.ppf(0.975)) * _wsig + 0.5)",
        "    if _kc < 1: ci_text = 'NA'",
        "    else:",
        "        c_lo, c_hi = _kw(_kc), _kw(_nw - _kc + 1)",
        f"        ci_text = f'[{{{lo_e}:.2f}}, {{{hi_e}:.2f}}]'",
        "print(f'Wilcoxon W: W={w_plus:.1f}, p={wx_p:.5f}, HL={hl_val:.3f}, 95% CI={ci_text}')",
    ]
    if include_effect:
        lines.append("print(f'Rank-Biserial r: {r_rb:.3f}')")
    return lines


def generate_paired_ttest_syntax(
    *,
    dataset_name: str,
    variable_1: str,
    variable_2: str,
    options: PairedTTestOptions,
    column_renames: dict[str, str] | None = None,
    variable_labels: dict[str, str] | None = None,
    value_labels: dict[str, dict[str, str]] | None = None,
    measure_types: dict[str, str] | None = None,
) -> str:
    first_label = (variable_labels or {}).get(variable_1, variable_1)
    second_label = (variable_labels or {}).get(variable_2, variable_2)
    metadata_lines = _metadata_header_lines(
        variable_labels=variable_labels,
        value_labels=value_labels,
        measure_types=measure_types,
    )

    lines: list[str] = [
        "# JamovAI - Reproducible Paired Samples t-Test (Python)",
        "import csv",
        "import math",
        "import sys",
        "import numpy as np",
        "from scipy import stats",
        "",
        f"DATASET_PATH = sys.argv[1] if len(sys.argv) > 1 else {dataset_name!r}",
        f"VARIABLE_1 = {variable_1!r}",
        f"VARIABLE_2 = {variable_2!r}",
        f"VARIABLE_1_LABEL = {first_label!r}",
        f"VARIABLE_2_LABEL = {second_label!r}",
        *metadata_lines,
        "",
        *_csv_preamble_lines("False", column_renames=column_renames),
        "",
        "pairs_1, pairs_2 = [], []",
        "for row in rows:",
        "    left = to_number(row.get(VARIABLE_1))",
        "    right = to_number(row.get(VARIABLE_2))",
        "    if left is not None and right is not None:",
        "        pairs_1.append(left)",
        "        pairs_2.append(right)",
        "",
        "v1 = np.asarray(pairs_1, dtype=np.float64)",
        "v2 = np.asarray(pairs_2, dtype=np.float64)",
        "difference = v1 - v2",
        "n = int(difference.size)",
        "df = float(n - 1)",
        "def group_moments(arr):",
        "    if float(np.ptp(arr)) == 0.0:",
        "        constant = float(arr[0])",
        "        return (0.0 if constant == 0.0 else constant), 0.0",
        "    return float(arr.mean()), float(arr.std(ddof=1))",
        "m1, s1 = group_moments(v1)",
        "m2, s2 = group_moments(v2)",
        "mean_diff, sd_diff = group_moments(difference)",
        "se_diff = 0.0 if sd_diff == 0.0 else sd_diff / math.sqrt(n)",
        "",
        "print(f'Paired Descriptives:')",
        "print(f'  {VARIABLE_1_LABEL}: n={n}, mean={m1:.3f}, sd={s1:.3f}')",
        "print(f'  {VARIABLE_2_LABEL}: n={n}, mean={m2:.3f}, sd={s2:.3f}')",
        "print(f'  Difference: mean={mean_diff:.3f}, sd={sd_diff:.3f}, "
        "se={se_diff:.3f}')",
    ]

    if options.student_t:
        lines.extend(
            [
                "",
                "# Student's paired samples t-test on the within-row differences",
                "if se_diff == 0.0:",
                "    statistic, p_value = (0.0, 1.0) if mean_diff == 0.0 else (float('inf'), 0.0)",
                "else:",
                "    statistic = mean_diff / se_diff",
                "    p_value = float(2.0 * stats.t.sf(abs(statistic), df))",
                "margin = float(stats.t.ppf(0.975, df)) * se_diff",
                "print(",
                "    f\"Student's t: t={statistic:.3f}, df={df:.0f}, p={p_value:.5f}, \"",
                "    f'95% CI=[{mean_diff - margin:.2f}, {mean_diff + margin:.2f}]'",
                ")",
            ]
        )

    if options.wilcoxon:
        lines.extend(_wilcoxon_syntax_lines("difference", options.cohens_d))

    if options.cohens_d and (options.student_t or not options.wilcoxon):
        lines.extend(
            [
                "",
                "# Effect size (Cohen's d_z on the paired differences, ddof=1)",
                "cohens_d = mean_diff / sd_diff if sd_diff > 0 else 0.0",
                "print(f\"Cohen's d_z: {cohens_d:.3f}\")",
            ]
        )

    if options.shapiro_wilk:
        lines.extend(
            [
                "",
                "# Normality of the paired differences (Shapiro-Wilk)",
                "if 3 <= n <= 5000:",
                "    if float(np.ptp(difference)) == 0.0:",
                "        sh_w, sh_p = 1.0, 1.0",
                "    else:",
                "        sh = stats.shapiro(difference)",
                "        sh_w, sh_p = float(sh.statistic), float(sh.pvalue)",
                "    print(f'Shapiro-Wilk difference: W={sh_w:.3f}, p={sh_p:.5f}')",
                "else:",
                "    print('Shapiro-Wilk needs between 3 and 5000 pairs.')",
            ]
        )

    if options.boxplot:
        lines.extend(
            [
                "",
                "# Boxplot Tukey 5-number summary of the paired differences",
                "if n >= 2:",
                "    q1, med, q3 = np.percentile(difference, [25.0, 50.0, 75.0])",
                "    iqr = q3 - q1",
                "    low_f, high_f = q1 - 1.5 * iqr, q3 + 1.5 * iqr",
                "    inliers = difference[(difference >= low_f) & (difference <= high_f)]",
                "    n_out = int(np.sum((difference < low_f) | (difference > high_f)))",
                "    print(",
                "        f'Boxplot Difference: Q1={q1:.2f}, median={med:.2f}, Q3={q3:.2f}, '",
                "        f'whiskers=[{inliers.min():.2f}, {inliers.max():.2f}], outliers={n_out}'",
                "    )",
            ]
        )

    return "\n".join(lines) + "\n"


def generate_correlation_syntax(
    *, dataset_name: str, variables: list[str], options: CorrelationMatrixOptions,
    column_renames: dict[str, str] | None = None, variable_labels: dict[str, str] | None = None,
    value_labels: dict[str, dict[str, str]] | None = None,
    measure_types: dict[str, str] | None = None,
) -> str:
    var_labels = {v: (variable_labels or {}).get(v, v) for v in variables}
    metadata_lines = _metadata_header_lines(
        variable_labels=variable_labels, value_labels=value_labels, measure_types=measure_types
    )
    pair_header = (
        "        print(f'{VAR_LABELS[vx]} vs {VAR_LABELS[vy]} (n={n}):')"
        if options.report_n else "        print(f'{VAR_LABELS[vx]} vs {VAR_LABELS[vy]}:')"
    )
    lines: list[str] = [
        "# JamovAI - Reproducible Correlation Matrix (Python)",
        "import csv", "import math", "import sys", "import numpy as np",
        "from scipy import stats", "",
        f"DATASET_PATH = sys.argv[1] if len(sys.argv) > 1 else {dataset_name!r}",
        f"VARIABLES = {list(variables)!r}", f"VAR_LABELS = {var_labels!r}", *metadata_lines, "",
        *_csv_preamble_lines("False", column_renames=column_renames), "", "",
        "def sig_stars(p):",
        "    return '***' if p < 0.001 else '**' if p < 0.01 else '*' if p < 0.05 else ''", "", "",
        "def print_metric(name, est, p_val, ci_text=''):",
        "    parts = [f'{name}={est:.3f}' + ci_text]",
        f"    if {options.report_significance!r}:",
        "        parts.append(f'p={p_val:.5f}')",
        f"    if {options.flag_significant!r}:",
        "        if stars := sig_stars(p_val):",
        "            parts.append(stars)",
        "    print('  ' + ', '.join(parts))", "",
        "for i in range(1, len(VARIABLES)):",
        "    for j in range(i):",
        "        vx, vy = VARIABLES[i], VARIABLES[j]",
        "        pairs = [(a, b) for r in rows if (a := to_number(r.get(vx))) is not None "
        "and (b := to_number(r.get(vy))) is not None]",
        "        arr, n = np.asarray(pairs, dtype=np.float64), len(pairs)",
        pair_header,
        "        if n < 3 or float(np.ptp(arr[:, 0])) == 0.0 or float(np.ptp(arr[:, 1])) == 0.0:",
        "            print('  NA (insufficient or constant data)')", "            continue",
        "        x, y = arr[:, 0], arr[:, 1]",
    ]
    if options.pearson:
        lines.extend([
            "        pr = stats.pearsonr(x, y)",
            "        pr_r = max(-1.0, min(1.0, float(pr.statistic)))",
            "        ci_text = ''",
            f"        if {options.ci!r} and n >= 4:",
            "            ci_l, ci_h = (pr_r, pr_r) if abs(pr_r) >= 1.0 else "
            "(float((c := pr.confidence_interval(0.95)).low), float(c.high))",
            "            ci_text = f' 95% CI=[{ci_l:.3f}, {ci_h:.3f}]'",
            "        print_metric(\"Pearson's r\", pr_r, float(pr.pvalue), ci_text)",
        ])
    for enabled, label, call in (
        (options.spearman, "Spearman's rho", "stats.spearmanr(x, y)"),
        (options.kendall, "Kendall's tau-b", "stats.kendalltau(x, y, variant='b')"),
    ):
        if enabled:
            lines.extend([
                f"        res = {call}",
                "        print_metric("
                f"{label!r}, max(-1.0, min(1.0, float(res.statistic))), float(res.pvalue))",
            ])
    return "\n".join(lines) + "\n"


def generate_chi_square_syntax(
    *, dataset_name: str, row_var: str, col_var: str,
    row_is_numeric: bool, col_is_numeric: bool, options: ChiSquareOptions,
    column_renames: dict[str, str] | None = None, variable_labels: dict[str, str] | None = None,
    value_labels: dict[str, dict[str, str]] | None = None,
    measure_types: dict[str, str] | None = None,
) -> str:
    row_label = (variable_labels or {}).get(row_var, row_var)
    col_label = (variable_labels or {}).get(col_var, col_var)
    metadata_lines = _metadata_header_lines(
        variable_labels=variable_labels, value_labels=value_labels, measure_types=measure_types
    )
    lines: list[str] = [
        "# JamovAI - Reproducible Contingency Tables / Chi-Square (Python)",
        "import csv", "import math", "import sys", "import numpy as np", "from scipy import stats",
        "", f"DATASET_PATH = sys.argv[1] if len(sys.argv) > 1 else {dataset_name!r}",
        f"ROW_VAR, COL_VAR = {row_var!r}, {col_var!r}",
        f"ROW_LABEL, COL_LABEL = {row_label!r}, {col_label!r}",
        f"ROW_IS_NUMERIC, COL_IS_NUMERIC = {row_is_numeric!r}, {col_is_numeric!r}",
        *metadata_lines, "", *_csv_preamble_lines("False", column_renames=column_renames), "",
        "def cat_key(raw, is_num):",
        "    if is_missing(raw):",
        "        return ''",
        "    if not is_num:",
        "        return raw.strip()",
        "    if (num := to_number(raw)) is None:",
        "        return ''",
        "    return '0' if num == 0.0 else (str(int(num)) if num.is_integer() else repr(num))",
        "", "counts = {}",
        "for r in rows:",
        "    rk = cat_key(r.get(ROW_VAR), ROW_IS_NUMERIC)",
        "    ck = cat_key(r.get(COL_VAR), COL_IS_NUMERIC)",
        "    if rk and ck: counts[(rk, ck)] = counts.get((rk, ck), 0) + 1",
        "row_lvls, col_lvls = sorted({k[0] for k in counts}), sorted({k[1] for k in counts})",
        "observed = np.array(",
        "    [[counts.get((r, c), 0) for c in col_lvls] for r in row_lvls], dtype=np.int64",
        ")",
        "expected, is_2x2 = stats.contingency.expected_freq(observed), observed.shape == (2, 2)",
        "grand = int(observed.sum())",
        "row_tot, col_tot = observed.sum(axis=1), observed.sum(axis=0)",
        "print(f'Contingency Tables: {ROW_LABEL} x {COL_LABEL} (N={grand})')",
        "for ri, r_lvl in enumerate(row_lvls):",
        "    rt, parts = int(row_tot[ri]), []",
        "    for ci, c_lvl in enumerate(col_lvls):",
        "        obs, exp = int(observed[ri, ci]), float(expected[ri, ci])",
        "        cell = [f'{c_lvl}={obs}']",
    ]
    cell_flags = (
        (options.expected_counts, "        cell.append(f'exp={exp:.2f}')"),
        (options.row_percentages, "        cell.append(f'row={100.0 * obs / rt:.1f}%')"),
        (
            options.col_percentages,
            "        cell.append(f'col={100.0 * obs / int(col_tot[ci]):.1f}%')",
        ),
        (options.total_percentages, "        cell.append(f'tot={100.0 * obs / grand:.1f}%')"),
    )
    lines.extend(stmt for enabled, stmt in cell_flags if enabled)
    lines.extend([
        "        parts.append(' '.join(cell))",
        "    print(f'  {r_lvl}: ' + ', '.join(parts) + f' | Total={rt}')",
    ])
    if options.chi_squared:
        lines += [
            "c2 = stats.chi2_contingency(observed, correction=False)",
            "print(f'Chi-squared: chi2={c2.statistic:.4f}, df={c2.dof}, p={c2.pvalue:.5f}')",
        ]
    if options.continuity_correction:
        lines += [
            "if is_2x2:",
            "    yc = stats.chi2_contingency(observed, correction=True)",
            "    print(f'Continuity correction: chi2={yc.statistic:.4f}, '",
            "          f'df={yc.dof}, p={yc.pvalue:.5f}')",
            "else: print('Continuity correction: available for 2x2 tables only')",
        ]
    if options.likelihood_ratio:
        lines += [
            "lr = stats.chi2_contingency(observed, correction=False, lambda_='log-likelihood')",
            "print(f'Likelihood ratio: G={lr.statistic:.4f}, df={lr.dof}, p={lr.pvalue:.5f}')",
        ]
    if options.fisher_exact:
        lines.extend([
            "if is_2x2:",
            "    fe = stats.fisher_exact(observed, alternative='two-sided')",
            "    print(\"Fisher's exact test: p=%.5f\" % fe.pvalue)",
            "else: print(\"Fisher's exact test: available for 2x2 tables only\")",
        ])
    if options.phi_cramers_v or options.contingency_coefficient:
        lines.append("p_chi = float(stats.chi2_contingency(observed, correction=False).statistic)")
        if options.phi_cramers_v:
            lines.extend([
                "if is_2x2: print(f'Phi: {math.sqrt(p_chi / grand):.4f}')",
                "cv = float(stats.contingency.association(observed, method='cramer'))",
                "print(\"Cramer's V: %.4f\" % cv)",
            ])
        if options.contingency_coefficient:
            lines.extend([
                "cc = math.sqrt(p_chi / (p_chi + grand))",
                "print(f'Contingency coefficient: {cc:.4f}')",
            ])
    lines.extend([
        "b5, min_e = int(np.sum(expected < 5.0)), float(np.min(expected))",
        "if (100.0 * b5 / int(expected.size)) > 20.0 or min_e < 1.0:",
        "    print(f'Cochran check: {b5}/{int(expected.size)} expected < 5 (min={min_e:.2f})')",
    ])
    return "\n".join(lines) + "\n"


_LINEAR_REGRESSION_BODY = """

def level_key(name, raw):
    if name not in NUMERIC_FACTORS:
        return '' if is_missing(raw) else raw.strip()
    num = to_number(raw)
    if num is None:
        return ''
    if num == 0.0:
        return '0'
    return str(int(num)) if num.is_integer() else repr(num)


def durbin_watson(e):
    return np.sum(np.diff(e, axis=0) ** 2, axis=0) / np.sum(e ** 2, axis=0)


def unscale(value):
    scaled = float(value) * float(scale)
    return scaled if math.isfinite(scaled) else None


def format_bound(value):
    return 'NA' if value is None else f'{value:.6g}'


cases = []
for r in rows:
    y_val = to_number(r.get(DEPENDENT))
    xs = [to_number(r.get(c)) for c in COVARIATES]
    levels = [level_key(f, r.get(f)) for f in FACTORS]
    if y_val is not None and None not in xs and all(levels):
        cases.append((y_val, xs, levels))
y = np.asarray([case[0] for case in cases], dtype=np.float64)
columns, names, terms = [np.ones(len(cases))], ['Intercept'], []
for i, c in enumerate(COVARIATES):
    columns.append(np.asarray([case[1][i] for case in cases], dtype=np.float64))
    names.append(VAR_LABELS[c])
    terms.append(c)
for i, f in enumerate(FACTORS):
    for level in sorted({case[2][i] for case in cases}):
        if level != REFERENCES[f]:
            columns.append(np.asarray([float(case[2][i] == level) for case in cases]))
            names.append(f'{VAR_LABELS[f]}[{LEVEL_LABELS.get(f, {}).get(level, level)}]')
            terms.append(f)
x = np.column_stack(columns)
n, p = x.shape
df_resid = n - p
scale = float(np.max(np.abs(y)))
scaled_y = y / scale
beta = np.linalg.lstsq(x, scaled_y, rcond=None)[0]
resid = scaled_y - x @ beta
rss = float(resid @ resid)
tss = float(np.sum((scaled_y - np.mean(scaled_y)) ** 2))
if rss <= np.finfo(float).eps * tss * n:
    resid, rss = np.zeros_like(resid), 0.0
mse = rss / df_resid
r2 = min(1.0, max(0.0, 1.0 - rss / tss))
print(f'N={n}, excluded={len(rows) - n}')
print(f'R2={r2:.6g}, adjusted R2={1.0 - (1.0 - r2) * (n - 1) / df_resid:.6g}, '
      f'RMSE={math.sqrt(rss / n) * scale:.6g}')
if mse > 0.0:
    f_stat = (max(0.0, tss - rss) / (p - 1)) / mse
    print(f'F({p - 1}, {df_resid})={f_stat:.6g}, p={stats.f.sf(f_stat, p - 1, df_resid):.6g}')
    inv = np.linalg.pinv(x)
    se = np.sqrt(np.maximum(np.diag(inv @ inv.T) * mse, 0.0))
    crit = float(stats.t.ppf(0.975, df_resid))
    for j, (name, b, s) in enumerate(zip(names, beta, se)):
        t = b / s
        ci_low, ci_high = unscale(b - crit * s), unscale(b + crit * s)
        line = (f'{name}: estimate={unscale(b)}, SE={unscale(s)}, t={t:.6g}, '
                f'p={2.0 * stats.t.sf(abs(t), df_resid):.6g}, '
                f'95% CI=[{format_bound(ci_low)}, {format_bound(ci_high)}]')
        if STANDARDIZED and j > 0 and terms[j - 1] in COVARIATES:
            line += f', beta={b * np.std(x[:, j], ddof=1) / np.std(scaled_y, ddof=1):.6g}'
        print(line)
else:
    for name, b in zip(names, beta):
        print(f'{name}: estimate={b * scale:.6g} (perfect fit)')

print('Assumption checks')
if np.any(resid):
    if 3 <= n <= 5000:
        sw = stats.shapiro(resid)
        print(f'Shapiro-Wilk W={sw.statistic:.6g}, p={sw.pvalue:.6g}')
    sq = resid ** 2
    if float(np.ptp(sq)) > 0.0:
        aux = x @ np.linalg.lstsq(x, sq, rcond=None)[0]
        aux_r2 = 1.0 - np.sum((sq - aux) ** 2) / np.sum((sq - np.mean(sq)) ** 2)
        bp = n * min(1.0, max(0.0, float(aux_r2)))
        print(f'Breusch-Pagan (Koenker) chi2({p - 1})={bp:.6g}, '
              f'p={stats.chi2.sf(bp, p - 1):.6g}')
    q = np.linalg.qr(x)[0]
    rng = np.random.default_rng(DW_SEED)
    dw = float(durbin_watson(resid))
    lower_tail = upper_tail = valid_count = 0
    for start in range(0, DW_REPS, 8):
        batch_size = min(8, DW_REPS - start)
        draws = resid[rng.integers(0, n, size=(n, batch_size))]
        boot = draws - q @ (q.T @ draws)
        boot = boot[:, np.sum(boot ** 2, axis=0) > 0.0]
        boot_dw = durbin_watson(boot)
        valid_count += len(boot_dw)
        lower_tail += int(np.sum(dw >= boot_dw))
        upper_tail += int(np.sum(dw <= boot_dw))
    dw_p = min(1.0, 2.0 * (min(lower_tail, upper_tail) + 1) / (valid_count + 1))
    print(f'Durbin-Watson DW={dw:.6g}, '
          f'autocorrelation={(resid[1:] @ resid[:-1]) / (resid @ resid):.6g}, '
          f'p={dw_p:.6g}')
else:
    print('Residuals are all zero; residual checks do not apply.')
corr = np.atleast_2d(np.corrcoef(x[:, 1:], rowvar=False))
full = np.linalg.slogdet(corr)[1]
for term in dict.fromkeys(terms):
    own = [i for i, t in enumerate(terms) if t == term]
    rest = [i for i in range(len(terms)) if i not in own]
    gvif = 1.0
    if rest:
        own_det = np.linalg.slogdet(corr[np.ix_(own, own)])[1]
        rest_det = np.linalg.slogdet(corr[np.ix_(rest, rest)])[1]
        gvif = max(1.0, math.exp(own_det + rest_det - full))
    print(f'{VAR_LABELS[term]}: VIF={gvif:.6g}, tolerance={1.0 / gvif:.6g}, '
          f'GVIF^(1/(2df))={gvif ** (1.0 / (2 * len(own))):.6g}')
"""


def generate_linear_regression_syntax(
    *, dataset_name: str, dependent_var: str, covariates: list[str], factors: list[str],
    numeric_factors: list[str], reference_levels: dict[str, str], standardized_beta: bool,
    dw_reps: int, dw_seed: int, column_renames: dict[str, str] | None = None,
    variable_labels: dict[str, str] | None = None,
    value_labels: dict[str, dict[str, str]] | None = None,
    measure_types: dict[str, str] | None = None,
) -> str:
    predictors = [*covariates, *factors]
    lines = [
        "# JamovAI - Reproducible Linear Regression (Python)",
        "import csv", "import math", "import sys", "import numpy as np",
        "from scipy import stats", "",
        f"DATASET_PATH = sys.argv[1] if len(sys.argv) > 1 else {dataset_name!r}",
        f"DEPENDENT = {dependent_var!r}", f"COVARIATES = {covariates!r}",
        f"FACTORS = {factors!r}", f"NUMERIC_FACTORS = {numeric_factors!r}",
        f"REFERENCES = {dict(reference_levels)!r}",
        f"VAR_LABELS = {({v: (variable_labels or {}).get(v, v) for v in predictors})!r}",
        f"LEVEL_LABELS = {({f: (value_labels or {}).get(f, {}) for f in factors})!r}",
        f"STANDARDIZED = {standardized_beta!r}", f"DW_REPS = {dw_reps!r}",
        f"DW_SEED = {dw_seed!r}",
        *_metadata_header_lines(
            variable_labels=variable_labels, value_labels=value_labels,
            measure_types=measure_types,
        ),
        "", *_csv_preamble_lines("False", column_renames=column_renames),
    ]
    return "\n".join(lines) + _LINEAR_REGRESSION_BODY
