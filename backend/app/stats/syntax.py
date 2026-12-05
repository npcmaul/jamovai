"""Runnable Python syntax generator mirroring active Independent Samples t-test options."""

from __future__ import annotations

from app.schemas.stats import IndependentTTestOptions


def generate_independent_ttest_syntax(
    *,
    dataset_name: str,
    dependent_var: str,
    grouping_var: str,
    group_order: list[str],
    options: IndependentTTestOptions,
) -> str:
    """Generate clean, self-contained Python (csv + numpy + scipy.stats) matching active options."""
    g1_name = group_order[0] if len(group_order) > 0 else "Group1"
    g2_name = group_order[1] if len(group_order) > 1 else "Group2"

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
        f"GROUP_1, GROUP_2 = {g1_name!r}, {g2_name!r}",
        "",
        "MISSING = {'', 'na', 'n/a', 'nan', 'null', 'none'}",
        "grouped = {GROUP_1: [], GROUP_2: []}",
        "with open(DATASET_PATH, newline='', encoding='utf-8-sig') as f:",
        "    for row in csv.DictReader(f):",
        "        grp = (row.get(GROUPING_VAR) or '').strip()",
        "        raw_val = (row.get(DEPENDENT_VAR) or '').strip()",
        "        if grp not in grouped or raw_val.lower() in MISSING:",
        "            continue",
        "        try:",
        "            val = float(raw_val)",
        "        except ValueError:",
        "            continue",
        "        if math.isfinite(val):",
        "            grouped[grp].append(val)",
        "",
        "g1 = np.asarray(grouped[GROUP_1], dtype=np.float64)",
        "g2 = np.asarray(grouped[GROUP_2], dtype=np.float64)",
        "n1, n2 = g1.size, g2.size",
        "m1, m2 = float(g1.mean()), float(g2.mean())",
        "s1, s2 = float(g1.std(ddof=1)), float(g2.std(ddof=1))",
        "mean_diff = m1 - m2",
        "df_pooled = n1 + n2 - 2",
        "s_pooled = math.sqrt(((n1 - 1) * s1**2 + (n2 - 1) * s2**2) / df_pooled)",
        "",
        "print(f'Group Descriptives ({DEPENDENT_VAR} by {GROUPING_VAR}):')",
        "print(f'  {GROUP_1}: n={n1}, mean={m1:.3f}, sd={s1:.3f}')",
        "print(f'  {GROUP_2}: n={n2}, mean={m2:.3f}, sd={s2:.3f}')",
    ]

    if options.student_t:
        lines.extend(
            [
                "",
                "# Student's independent samples t-test (equal variances assumed)",
                "student = stats.ttest_ind(g1, g2, equal_var=True)",
                "se_student = s_pooled * math.sqrt(1.0 / n1 + 1.0 / n2)",
                "t_crit_s = float(stats.t.ppf(0.975, df_pooled))",
                "ci_s = (mean_diff - t_crit_s * se_student, mean_diff + t_crit_s * se_student)",
                "print(",
                "    f\"Student's t: t={student.statistic:.3f}, df={df_pooled}, \"",
                "    f'p={student.pvalue:.5f}, 95% CI=[{ci_s[0]:.2f}, {ci_s[1]:.2f}]'",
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

    if options.cohens_d:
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
                "lev = stats.levene(g1, g2, center='mean')",
                "print(",
                "    f'Levene (mean): F={lev.statistic:.3f}, '",
                "    f'df=(1, {df_pooled}), p={lev.pvalue:.5f}'",
                ")",
            ]
        )

    if options.shapiro_wilk:
        lines.extend(
            [
                "",
                "# Normality test (Shapiro-Wilk on pooled within-group residuals + each group)",
                "residuals = np.concatenate([g1 - m1, g2 - m2])",
                "sh_res = stats.shapiro(residuals)",
                "sh_g1 = stats.shapiro(g1)",
                "sh_g2 = stats.shapiro(g2)",
                "print(f'Shapiro-Wilk residuals: W={sh_res.statistic:.3f}, p={sh_res.pvalue:.5f}')",
                "print(f'Shapiro-Wilk {GROUP_1}: W={sh_g1.statistic:.3f}, p={sh_g1.pvalue:.5f}')",
                "print(f'Shapiro-Wilk {GROUP_2}: W={sh_g2.statistic:.3f}, p={sh_g2.pvalue:.5f}')",
            ]
        )

    if options.boxplot:
        lines.extend(
            [
                "",
                "# Boxplot Tukey 5-number summary (plot with matplotlib: plt.boxplot([g1, g2]))",
                "for label, arr in ((GROUP_1, g1), (GROUP_2, g2)):",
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
