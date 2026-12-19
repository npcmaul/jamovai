"""Diagnostic-aware, progressive-depth & ELI5 prompt builder for spoken explanations."""

from __future__ import annotations

from app.schemas.explain import ExplainContextPayload

ELI5_MODE_RULE = (
    "ELI5 MODE (EXPLAIN LIKE I'M 5): Explain this so a 5-year-old child immediately gets it. "
    "Use at most 2 very short sentences (45 words total maximum) with a vivid toy, game, "
    "classroom, or sports analogy. FORBIDDEN JARGON RULE (use ZERO of these): "
    "p-value, p equals, t-test, Student's, Welch's, Levene, Shapiro-Wilk, Cohen's d, "
    "variance, distribution, statistically significant, SD, df, standard deviation, "
    "degrees of freedom, median, quartile, whisker, boxplot, pooled, residual, "
    "heteroscedasticity, homoscedasticity, Type I error, Satterthwaite, "
    "confidence interval, or 'n equals'. "
    "Use a brand-new analogy that differs from previous_explanation."
)

FORBIDDEN_SIMPLE_JARGON_RULE = (
    "FORBIDDEN JARGON RULE: Do NOT use any of these technical words or abbreviations: "
    "SD, df, degrees of freedom, heteroscedasticity, homoscedasticity, Type I error, "
    "pooled, pooled variance, Satterthwaite, residuals, standard deviation, standardized, "
    "Levene, Shapiro-Wilk, Cohen's d, or 'n equals'. "
    "Use 1 to 2 short everyday sentences with a concrete real-life analogy and rounded numbers "
    "only when helpful. Write a genuinely simpler explanation than previous_explanation."
)

DESCRIPTIVES_RULE = (
    "DESCRIPTIVES CONTEXT: The clicked element belongs to an Exploration -> Descriptives "
    "summary table (single variable, optionally split by a grouping variable), NOT a "
    "hypothesis test. Never mention t-tests, Student's, Welch's, Levene, or Cohen's d. "
    "Explain what the clicked statistic means and read it using analysis.groups (one entry "
    "per group, with n, mean, sd, median) and target.value when present."
)

ANOVA_RULE = (
    "ONE-WAY ANOVA CONTEXT: The clicked element belongs to a One-Way ANOVA comparing the mean "
    "of one numeric outcome across two or more groups. Explain the between-group signal versus "
    "the within-group spread. Never mention Student's t-test, Welch's t-test, or Cohen's d; "
    "Welch's F is an ANOVA statistic, not a t-test. Read the live numbers from analysis.groups, "
    "results_summary (anova_f, anova_p, eta_sq, omega_sq, welch_anova_f, welch_anova_p), "
    "diagnostics, and target.value when present. When equal_variance_violated is true, direct "
    "the learner to Welch's F row instead of the classic F row."
)

PAIRED_RULE = (
    "PAIRED SAMPLES T-TEST CONTEXT: The clicked element belongs to a paired-samples comparison "
    "of two numeric measurements taken on the same rows. Read live numbers from results_summary "
    "(paired_t, paired_df, paired_p, paired_mean_diff, paired_sd_diff, paired_ci_low, "
    "paired_ci_high, cohens_d, wilcoxon_w, wilcoxon_p, wilcoxon_hl, wilcoxon_ci_low, "
    "wilcoxon_ci_high, rank_biserial_r), diagnostics, and target.value when present. "
    "Never mention Levene's test, independent groups, Welch's F, or eta/omega squared. "
    "When normality_violated is true, note the bell-shape departure and suggest Wilcoxon W."
)

ONE_SAMPLE_RULE = (
    "ONE-SAMPLE T-TEST CONTEXT: The clicked element belongs to a one-sample t-test comparing "
    "the mean of one numeric column with a fixed test value (often zero). Explain the sample "
    "mean, the test value, the gap between them, the spread, and the confidence interval. Never "
    "mention Levene's test, independent groups, paired differences, Welch's F, or eta/omega "
    "squared. Read the live numbers from results_summary (one_sample_t, one_sample_df, "
    "one_sample_p, one_sample_mean, one_sample_sd, one_sample_se, one_sample_ci_low, "
    "one_sample_ci_high, one_sample_d, one_sample_test_value, wilcoxon_w, wilcoxon_p, "
    "wilcoxon_hl, wilcoxon_ci_low, wilcoxon_ci_high, rank_biserial_r), diagnostics, and "
    "target.value when present. Wilcoxon Hodges-Lehmann and its CI are on the difference scale "
    "(value minus test value); add the test value to read the pseudomedian. When "
    "normality_violated is true, note that the values depart from a bell shape and suggest "
    "Wilcoxon W."
)

CORRELATION_RULE = (
    "CORRELATION MATRIX CONTEXT: The clicked element belongs to a pairwise correlation matrix "
    "(Pearson's r, Spearman's rho, or Kendall's tau-b) across numeric columns. Never mention "
    "t-tests, ANOVA, Welch's F, Levene's test, Cohen's d, or group means. Read live aggregate "
    "numbers from results_summary (corr_method, corr_estimate, corr_p, corr_ci_low, corr_ci_high, "
    "corr_pair_n, corr_pair_count, corr_sig_count, corr_strongest_pair, corr_strongest_r), "
    "analysis.dependent_var/grouping_var (pair variables when set), and target.value when present. "
    "Remind the learner that correlation does not prove causation."
)

CHI_SQUARE_RULE = (
    "CONTINGENCY TABLES CONTEXT: The clicked element belongs to a two-way Contingency Tables "
    "chi-square analysis across categorical variables. Never mention t-tests, ANOVA, Welch's F, "
    "Levene's test, Shapiro-Wilk, Cohen's d, or group means, and never ask for raw rows or cells "
    "withheld for n < 2. Read live aggregate numbers from results_summary (chi_stat, chi_df, "
    "chi_p, chi_fisher_p, chi_phi, chi_cramers_v, chi_contingency_c, chi_cell_observed, "
    "chi_cell_expected, chi_cell_row_pct, chi_cell_col_pct, chi_cell_total_pct), diagnostics, and "
    "target.value when present. Remind the learner that association does not prove causation."
)

_CONTEXT_RULES = {
    "descriptives": DESCRIPTIVES_RULE,
    "paired_ttest": PAIRED_RULE,
    "one_sample_ttest": ONE_SAMPLE_RULE,
    "correlation_matrix": CORRELATION_RULE,
    "chi_square": CHI_SQUARE_RULE,
    "one_way_anova": ANOVA_RULE,
}
_TECH_RULES = {
    "descriptives": (
        "Step up in technical precision beyond previous_explanation. Include the exact "
        "definition or formula of the clicked statistic, its sensitivity to outliers and "
        "skew, and how sample size affects it, using the JSON."
    ),
    "paired_ttest": (
        "Step up in technical precision beyond previous_explanation. Cover within-row differences, "
        "paired t (df = n - 1), 95% CI, Cohen's d_z, and when Wilcoxon is present include W+, "
        "Walsh Hodges-Lehmann pseudomedian, distribution-free 95% CI, and Rank-Biserial r."
    ),
    "one_sample_ttest": (
        "Step up in technical precision beyond previous_explanation. Include the sample "
        "mean minus the test value, the one-sample degrees of freedom (n minus 1), the "
        "standard error of the mean, the t ratio, the 95 percent confidence interval, "
        "and Cohen's d. When Wilcoxon is present, include W+, Walsh Hodges-Lehmann gap on the "
        "difference scale, its distribution-free 95 percent CI, and Rank-Biserial r."
    ),
    "correlation_matrix": (
        "Step up in technical precision beyond previous_explanation. Explain pairwise complete "
        "deletion, Pearson linear association versus Spearman/Kendall monotonic rank "
        "association, Fisher-z 95% CI requirements (n >= 4 and |r| < 1), and correlation "
        "versus causation using the JSON."
    ),
    "chi_square": (
        "Step up in technical precision beyond previous_explanation. Explain marginal expected "
        "counts (row_total * col_total / N), (r - 1)(c - 1) degrees of freedom, Cochran's "
        "minimum-expected rule, Fisher's exact hypergeometric check for 2x2 tables, and Phi, "
        "Cramer's V, and Contingency C using the JSON."
    ),
    "one_way_anova": (
        "Step up in technical precision beyond previous_explanation. Include the F ratio's "
        "between-group and within-group mean squares, numerator and denominator degrees of "
        "freedom, eta-squared versus omega-squared bias, and Welch's F when spreads differ."
    ),
}
_DEFAULT_TECH_RULE = (
    "Step up in technical precision beyond previous_explanation. Include exact test "
    "mechanics, assumption trade-offs, degrees of freedom (Welch-Satterthwaite vs "
    "pooled), standard error behavior, and effect-size interpretation using the JSON."
)
_TIER_RULES = {
    "understand": (
        "COMPREHENSION TIER (UNDERSTAND): The learner understood the previous explanation. "
        "Refine it with concise deeper statistical mechanics or next practical action "
        "grounded in previous_explanation and the active numbers."
    ),
    "partial": (
        "COMPREHENSION TIER (PARTIAL): The learner understood part of the explanation. Keep "
        "the core idea, replace confusing terms with plain language, and add one concrete "
        "everyday analogy anchored to the active averages."
    ),
    "confused": (
        "COMPREHENSION TIER (CONFUSED): The learner did not understand. Rewrite completely "
        "in plain everyday English with zero technical jargon, very short sentences, and a "
        "simple real-world comparison."
    ),
}
_NORMALITY_NOTES: dict[str, tuple[str, str | None, str]] = {
    "descriptives": (
        "ACTIVE SHAPE NOTE (ELI5): The scores pile up lopsidedly on one side instead of "
        "making a smooth hill, so remind the child that the middle score is a safer typical pick.",
        "ACTIVE SHAPE NOTE: The scores do not form an even bell shape, so the middle "
        "score is a steadier typical value than the average.",
        "ACTIVE NORMALITY NOTE: at least one Shapiro-Wilk result is below .05 "
        "(shapiro_p_min={p}). When the clicked element is a Shapiro-Wilk, mean, or spread "
        "statistic, mention in plain words that the scores depart from a bell shape and the "
        "median and IQR may describe the group better.",
    ),
    "paired_ttest": (
        "ACTIVE SHAPE NOTE (ELI5): The row-by-row changes pile up lopsidedly instead of "
        "making a smooth hill, so suggest trusting the typical change or a simple order check.",
        None,
        "ACTIVE NORMALITY NOTE: the Shapiro-Wilk result for the paired differences is "
        "below .05 (shapiro_p={p}). Mention in plain words that the differences depart from a "
        "bell shape and suggest checking Wilcoxon W.",
    ),
    "one_sample_ttest": (
        "ACTIVE SHAPE NOTE (ELI5): The scores pile up lopsidedly instead of making a "
        "smooth hill, so mention treating the usual score as a rough guide.",
        None,
        "ACTIVE NORMALITY NOTE: the Shapiro-Wilk result for the sample is below .05 "
        "(shapiro_p={p}). Mention in plain words that the values depart from a bell shape and "
        "suggest a rank-based check such as Wilcoxon signed-rank when the sample is small.",
    ),
    "one_way_anova": (
        "ACTIVE SHAPE NOTE (ELI5): The scores pile up lopsidedly instead of making a "
        "smooth hill, so mention checking the team ranking without assuming a neat shape.",
        None,
        "ACTIVE NORMALITY NOTE: at least one Shapiro-Wilk result is below .05 "
        "(shapiro_p_min={p}). Mention in plain words that the scores depart from a bell shape "
        "and suggest a Kruskal-Wallis check as a shape-free alternative.",
    ),
    "independent_ttest": (
        "ACTIVE SHAPE ALERT (ELI5): The scores pile up lopsidedly on one side instead of "
        "making a smooth hill, so mention trying a simple order check.",
        None,
        "ACTIVE NORMALITY ALERT: normality_violated is TRUE "
        "(shapiro_p_min={p}). Mention this normality departure and suggest verifying with "
        "Mann-Whitney U.",
    ),
}


def build_explain_prompts(payload: ExplainContextPayload) -> tuple[str, str]:
    """Build compact (system_prompt, user_prompt) using ONLY structured summary stats."""
    is_eli5 = (
        payload.comprehension_tier == "confused" and payload.refinement_direction == "simpler"
    ) or (payload.refinement_direction == "simpler" and payload.revision_step >= 2)
    test_id = payload.analysis.test_id if payload.analysis is not None else None
    is_simplifying = (
        is_eli5
        or payload.comprehension_tier in {"confused", "partial"}
        or payload.refinement_direction == "simpler"
    )

    is_id = payload.language == "id"
    language_directive = (
        "LANGUAGE RULE (BAHASA INDONESIA): Respond entirely in natural, plain spoken Bahasa "
        "Indonesia suitable for audio TTS: no Markdown formatting, no asterisks, no bullet "
        "lists, no tables, no LaTeX, and never output <think> reasoning tags. Keep universal "
        "APA statistical symbols intact (t, df, p, U, W, F, r, SD, SE, 95% CI)."
        if is_id
        else "Use plain spoken English only: no Markdown formatting, no asterisks, no bullet "
        "lists, no tables, no LaTeX, and never output <think> reasoning tags."
    )
    directives: list[str] = [ELI5_MODE_RULE] if is_eli5 else []
    if is_eli5 and is_id:
        directives.append(
            "INDONESIAN ELI5 RULE: Explain in at most 2 very short everyday Bahasa Indonesia "
            "sentences (45 words maximum) using a toy, game, or school analogy. Never use "
            "English or Indonesian technical jargon (p-value, uji-t, deviasi standar, "
            "derajat kebebasan, varians, distribusi, signifikan secara statistik, "
            "interval kepercayaan, kuartil, residu, non-parametrik)."
        )
    directives.extend(
        [
            "You are JamovAI, a concise statistical tutor speaking directly to a learner.",
            "Respond in 1 to 3 short spoken sentences suitable for audio TTS.",
            language_directive,
            "Cite only numbers present in the JSON context. Never invent statistics and never "
            "reference or ask for raw dataset rows.",
        ]
    )

    if test_id in _CONTEXT_RULES:
        directives.append(_CONTEXT_RULES[test_id])
        if test_id == "one_way_anova" and is_eli5:
            directives.append(
                "Kid-friendly ANOVA rule: if the teams spread out unevenly, simply say to trust "
                "the fairer overall check instead of the classic one."
            )
        elif test_id in {"paired_ttest", "one_sample_ttest"} and is_eli5:
            directives.append(
                "Kid-friendly safety rule: never say Wilcoxon, Hodges-Lehmann, rank-biserial, "
                "pseudomedian, or non-parametric."
            )
    elif is_eli5:
        directives.append(
            "Kid-friendly safety rule: never say Mann-Whitney, Hodges-Lehmann, rank-biserial, "
            "or non-parametric; if one team's scores bounce around wildly compared to the "
            "other team, simply say to trust the fairer second row instead."
        )
    elif is_simplifying:
        directives.append(
            "Diagnostic safety rule: when diagnostics.equal_variance_violated is true on a "
            "classic two-group result, warn in plain everyday words that one group spreads out "
            "much wider than the other and suggest reading the fairer second row instead."
        )
    else:
        directives.extend(
            [
                "Diagnostic gating rule: whenever diagnostics.equal_variance_violated is true and "
                "the clicked target is a Student's t result (ttest.results.student.*), explicitly "
                "warn that Levene's test failed (citing diagnostics.levene_p), briefly note the "
                "unequal group spreads (group sd values), and direct the learner to read Welch's "
                "t (results_summary.welch_p and results_summary.welch_df) instead.",
                "If diagnostics.normality_violated is true, note the normality departure and "
                "mention checking with Mann-Whitney U. Read mann_whitney_u, mann_whitney_p, "
                "mann_whitney_hl_diff, mann_whitney_ci_low, mann_whitney_ci_high, and "
                "rank_biserial_r from results_summary when present.",
            ]
        )

    if not payload.dataset_loaded or payload.analysis is None:
        directives.append(
            "DATASET NOT LOADED RULE: No active dataset is loaded yet. Explicitly state that no "
            f"dataset is loaded so live values for '{payload.target.label}' cannot be displayed, "
            "and briefly explain what this element measures once data is loaded."
        )

    if payload.comprehension_tier in _TIER_RULES:
        if is_id and payload.comprehension_tier == "confused":
            directives.append(
                "COMPREHENSION TIER (CONFUSED): The learner did not understand. Rewrite "
                "completely in plain everyday Bahasa Indonesia with zero technical jargon, very "
                "short sentences, and a simple real-world comparison."
            )
        else:
            directives.append(_TIER_RULES[payload.comprehension_tier])
    if is_simplifying and not is_eli5:
        directives.append(FORBIDDEN_SIMPLE_JARGON_RULE)
    if payload.refinement_direction == "simpler":
        directives.append(
            f"REFINEMENT DIRECTION (SIMPLER, revision_step={payload.revision_step}): "
            "Step down noticeably further in simplicity than previous_explanation. "
            "Keep the entire reply under 45 words and use a fresh everyday analogy."
        )
    elif payload.refinement_direction == "technical":
        directives.append(
            f"REFINEMENT DIRECTION (TECHNICAL, revision_step={payload.revision_step}): "
            f"{_TECH_RULES.get(test_id or '', _DEFAULT_TECH_RULE)}"
        )

    if payload.previous_explanation:
        directives.append(
            "CONTINUITY RULE: Do not repeat previous_explanation word-for-word; visibly adapt "
            "clarity or technical depth according to comprehension_tier and refinement_direction."
        )

    diag = payload.diagnostics
    if (
        diag is not None
        and diag.equal_variance_violated is True
        and (
            payload.target.id.startswith("ttest.results.student.")
            or payload.target.id.startswith("ttest.assumptions.levene")
        )
    ):
        if is_eli5:
            directives.append(
                "ACTIVE DIAGNOSTIC ALERT (ELI5): One team's scores bounce around wildly like a "
                "bumpy trampoline while the other stays steady, so tell the child to trust the "
                "fairer second check below instead."
            )
        elif is_simplifying:
            directives.append(
                "ACTIVE DIAGNOSTIC ALERT: equal_variance_violated is TRUE. Explain simply that "
                "one group's scores spread out much wider than the other, so the fairer second "
                "row below is the better result to trust."
            )
        else:
            directives.append(
                "ACTIVE DIAGNOSTIC ALERT: equal_variance_violated is TRUE for this analysis "
                f"(levene_p={diag.levene_p}). You MUST explicitly warn about the "
                "Levene variance violation, contrast the group standard deviations, and direct "
                "the user to Welch's t-test values from results_summary."
            )

    if diag is not None and diag.chi_cochran_violated is True and test_id == "chi_square":
        is_2x2 = bool(
            payload.results_summary
            and payload.results_summary.chi_n_rows == 2
            and payload.results_summary.chi_n_cols == 2
        )
        if is_eli5:
            directives.append(
                "ACTIVE COCHRAN NOTE (ELI5): Some boxes expect very few items, so suggest the "
                "extra-careful exact check when the table is two by two."
            )
        elif is_2x2:
            directives.append(
                "ACTIVE COCHRAN ALERT: Cochran's rule is violated on this 2x2 table "
                f"(cells_below_5={diag.chi_cells_below_5}, min_expected={diag.chi_min_expected}). "
                "Direct the learner to Fisher's exact test in results_summary.chi_fisher_p."
            )
        else:
            directives.append(
                "ACTIVE COCHRAN ALERT: Cochran's rule is violated "
                f"(cells_below_5={diag.chi_cells_below_5}, min_expected={diag.chi_min_expected}). "
                "Caution that the asymptotic chi-square approximation may be unreliable."
            )
    elif diag is not None and diag.normality_violated is True:
        norm_entry = _NORMALITY_NOTES.get(test_id or "independent_ttest")
        if norm_entry is not None:
            eli5_note, simple_note, std_tmpl = norm_entry
            if is_eli5:
                directives.append(eli5_note)
            elif is_simplifying and simple_note is not None:
                directives.append(simple_note)
            else:
                directives.append(std_tmpl.format(p=diag.shapiro_p_min))

    context_json = payload.model_dump_json(exclude_none=True)
    lang_suffix = ", output language: Bahasa Indonesia" if is_id else ""
    user_prompt = (
        f"Explain the clicked UI element '{payload.target.label}' (target id: {payload.target.id}, "
        f"comprehension tier: {payload.comprehension_tier}, "
        f"refinement direction: {payload.refinement_direction}, "
        f"revision step: {payload.revision_step}{lang_suffix}) "
        f"for a {payload.user_level} learner using this structured analysis context:\n"
        f"{context_json}"
    )
    return "\n".join(directives), user_prompt
