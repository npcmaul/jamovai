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
    "heteroscedasticity, homoscedasticity, Type I error, Satterthwaite, or 'n equals'. "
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
    "PAIRED SAMPLES T-TEST CONTEXT: The clicked element belongs to a paired-samples t-test "
    "comparing two numeric measurements taken on the same rows. The test runs on the row-by-row "
    "differences, so explain the average difference, its spread, and the confidence interval. "
    "Never mention Levene's test, independent groups, Welch's F, or eta/omega squared. Read the "
    "live numbers from results_summary (paired_t, paired_df, paired_p, paired_mean_diff, "
    "paired_sd_diff, paired_ci_low, paired_ci_high, cohens_d), diagnostics, and target.value "
    "when present. When "
    "normality_violated is true, note that the differences depart from a bell shape."
)

ONE_SAMPLE_RULE = (
    "ONE-SAMPLE T-TEST CONTEXT: The clicked element belongs to a one-sample t-test comparing "
    "the mean of one numeric column with a fixed test value (often zero). Explain the sample "
    "mean, the test value, the gap between them, the spread, and the confidence interval. Never "
    "mention Levene's test, independent groups, paired differences, Welch's F, or eta/omega "
    "squared. Read the live numbers from results_summary (one_sample_t, one_sample_df, "
    "one_sample_p, one_sample_mean, one_sample_sd, one_sample_se, one_sample_ci_low, "
    "one_sample_ci_high, one_sample_d, one_sample_test_value), diagnostics, and target.value when "
    "present. When normality_violated is true, note that the values depart from a bell shape."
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


def build_explain_prompts(payload: ExplainContextPayload) -> tuple[str, str]:
    """Build compact (system_prompt, user_prompt) using ONLY structured summary stats."""
    is_eli5 = (
        payload.comprehension_tier == "confused"
        and payload.refinement_direction == "simpler"
    ) or (payload.refinement_direction == "simpler" and payload.revision_step >= 2)

    is_descriptives = payload.analysis is not None and payload.analysis.test_id == "descriptives"
    is_anova = payload.analysis is not None and payload.analysis.test_id == "one_way_anova"
    is_paired = payload.analysis is not None and payload.analysis.test_id == "paired_ttest"
    is_one_sample = (
        payload.analysis is not None and payload.analysis.test_id == "one_sample_ttest"
    )
    is_correlation = (
        payload.analysis is not None and payload.analysis.test_id == "correlation_matrix"
    )

    is_simplifying = (
        is_eli5
        or payload.comprehension_tier in {"confused", "partial"}
        or payload.refinement_direction == "simpler"
    )

    directives: list[str] = []
    if is_eli5:
        directives.append(ELI5_MODE_RULE)

    directives.extend(
        [
            "You are JamovAI, a concise statistical tutor speaking directly to a learner.",
            "Respond in 1 to 3 short spoken sentences suitable for audio TTS.",
            "Use plain spoken English only: no Markdown formatting, no asterisks, no bullet "
            "lists, no tables, no LaTeX, and never output <think> reasoning tags.",
            "Cite only numbers present in the JSON context. Never invent statistics and never "
            "reference or ask for raw dataset rows.",
        ]
    )

    if is_descriptives:
        directives.append(DESCRIPTIVES_RULE)
    elif is_paired:
        directives.append(PAIRED_RULE)
    elif is_one_sample:
        directives.append(ONE_SAMPLE_RULE)
    elif is_correlation:
        directives.append(CORRELATION_RULE)
    elif is_anova:
        directives.append(ANOVA_RULE)
        if is_eli5:
            directives.append(
                "Kid-friendly ANOVA rule: if the teams spread out unevenly, simply say to trust "
                "the fairer overall check instead of the classic one."
            )
    elif is_eli5:
        directives.append(
            "Kid-friendly safety rule: if one team's scores bounce around wildly compared to the "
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
                "mention checking with a non-parametric Mann-Whitney U test.",
            ]
        )

    if not payload.dataset_loaded or payload.analysis is None:
        directives.append(
            "DATASET NOT LOADED RULE: No active dataset is loaded yet. Explicitly state that no "
            f"dataset is loaded so live values for '{payload.target.label}' cannot be displayed, "
            "and briefly explain what this element measures once data is loaded."
        )

    if payload.comprehension_tier == "understand":
        directives.append(
            "COMPREHENSION TIER (UNDERSTAND): The learner understood the previous explanation. "
            "Refine it with concise deeper statistical mechanics or next practical action "
            "grounded in previous_explanation and the active numbers."
        )
    elif payload.comprehension_tier == "partial":
        directives.append(
            "COMPREHENSION TIER (PARTIAL): The learner understood part of the explanation. Keep "
            "the core idea, replace confusing terms with plain language, and add one concrete "
            "everyday analogy anchored to the active averages."
        )
    elif payload.comprehension_tier == "confused":
        directives.append(
            "COMPREHENSION TIER (CONFUSED): The learner did not understand. Rewrite completely "
            "in plain everyday English with zero technical jargon, very short sentences, and a "
            "simple real-world comparison."
        )

    if is_simplifying and not is_eli5:
        directives.append(FORBIDDEN_SIMPLE_JARGON_RULE)

    if payload.refinement_direction == "simpler":
        directives.append(
            f"REFINEMENT DIRECTION (SIMPLER, revision_step={payload.revision_step}): "
            "Step down noticeably further in simplicity than previous_explanation. "
            "Keep the entire reply under 45 words and use a fresh everyday analogy."
        )

    if payload.refinement_direction == "technical" and is_descriptives:
        directives.append(
            f"REFINEMENT DIRECTION (TECHNICAL, revision_step={payload.revision_step}): "
            "Step up in technical precision beyond previous_explanation. Include the exact "
            "definition or formula of the clicked statistic, its sensitivity to outliers and "
            "skew, and how sample size affects it, using the JSON."
        )
    elif payload.refinement_direction == "technical" and is_paired:
        directives.append(
            f"REFINEMENT DIRECTION (TECHNICAL, revision_step={payload.revision_step}): "
            "Step up in technical precision beyond previous_explanation. Include the mean and "
            "standard deviation of the within-row differences, the paired degrees of freedom "
            "(n minus 1), the standard error of the mean difference, the t ratio, the 95 percent "
            "confidence interval, and Cohen's d_z."
        )
    elif payload.refinement_direction == "technical" and is_one_sample:
        directives.append(
            f"REFINEMENT DIRECTION (TECHNICAL, revision_step={payload.revision_step}): "
            "Step up in technical precision beyond previous_explanation. Include the sample "
            "mean minus the test value, the one-sample degrees of freedom (n minus 1), the "
            "standard error of the mean, the t ratio, the 95 percent confidence interval, "
            "and Cohen's d."
        )
    elif payload.refinement_direction == "technical" and is_correlation:
        directives.append(
            f"REFINEMENT DIRECTION (TECHNICAL, revision_step={payload.revision_step}): "
            "Step up in technical precision beyond previous_explanation. Explain pairwise complete "
            "deletion, Pearson linear association versus Spearman/Kendall monotonic rank "
            "association, Fisher-z 95% CI requirements (n >= 4 and |r| < 1), and correlation "
            "versus causation using the JSON."
        )
    elif payload.refinement_direction == "technical" and is_anova:
        directives.append(
            f"REFINEMENT DIRECTION (TECHNICAL, revision_step={payload.revision_step}): "
            "Step up in technical precision beyond previous_explanation. Include the F ratio's "
            "between-group and within-group mean squares, numerator and denominator degrees of "
            "freedom, eta-squared versus omega-squared bias, and Welch's F when spreads differ."
        )
    elif payload.refinement_direction == "technical":
        directives.append(
            f"REFINEMENT DIRECTION (TECHNICAL, revision_step={payload.revision_step}): "
            "Step up in technical precision beyond previous_explanation. Include exact test "
            "mechanics, assumption trade-offs, degrees of freedom (Welch-Satterthwaite vs "
            "pooled), standard error behavior, and effect-size interpretation using the JSON."
        )

    if payload.previous_explanation:
        directives.append(
            "CONTINUITY RULE: Do not repeat previous_explanation word-for-word; visibly adapt "
            "clarity or technical depth according to comprehension_tier and refinement_direction."
        )

    if (
        payload.diagnostics is not None
        and payload.diagnostics.equal_variance_violated is True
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
                f"(levene_p={payload.diagnostics.levene_p}). You MUST explicitly warn about the "
                "Levene variance violation, contrast the group standard deviations, and direct "
                "the user to Welch's t-test values from results_summary."
            )

    if (
        payload.diagnostics is not None
        and payload.diagnostics.normality_violated is True
        and is_descriptives
    ):
        if is_eli5:
            directives.append(
                "ACTIVE SHAPE NOTE (ELI5): The scores pile up lopsidedly on one side instead of "
                "making a smooth hill, so remind the child that the middle score is a safer "
                "typical pick."
            )
        elif is_simplifying:
            directives.append(
                "ACTIVE SHAPE NOTE: The scores do not form an even bell shape, so the middle "
                "score is a steadier typical value than the average."
            )
        else:
            directives.append(
                "ACTIVE NORMALITY NOTE: at least one Shapiro-Wilk result is below .05 "
                f"(shapiro_p_min={payload.diagnostics.shapiro_p_min}). When the clicked element is "
                "a Shapiro-Wilk, mean, or spread statistic, mention in plain words that the "
                "scores depart from a bell shape and the median and IQR may describe the group "
                "better."
            )
    elif (
        payload.diagnostics is not None
        and payload.diagnostics.normality_violated is True
        and is_paired
    ):
        if is_eli5:
            directives.append(
                "ACTIVE SHAPE NOTE (ELI5): The row-by-row changes pile up lopsidedly instead of "
                "making a smooth hill, so mention trusting the typical change."
            )
        else:
            directives.append(
                "ACTIVE NORMALITY NOTE: the Shapiro-Wilk result for the paired differences is "
                f"below .05 (shapiro_p={payload.diagnostics.shapiro_p_min}). Mention in plain "
                "words that the differences depart from a bell shape."
            )
    elif (
        payload.diagnostics is not None
        and payload.diagnostics.normality_violated is True
        and is_one_sample
    ):
        if is_eli5:
            directives.append(
                "ACTIVE SHAPE NOTE (ELI5): The scores pile up lopsidedly instead of making a "
                "smooth hill, so mention treating the usual score as a rough guide."
            )
        else:
            directives.append(
                "ACTIVE NORMALITY NOTE: the Shapiro-Wilk result for the sample is below .05 "
                f"(shapiro_p={payload.diagnostics.shapiro_p_min}). Mention in plain words that "
                "the values depart from a bell shape and suggest a rank-based check such as "
                "Wilcoxon signed-rank when the sample is small."
            )
    elif (
        payload.diagnostics is not None
        and payload.diagnostics.normality_violated is True
        and is_anova
    ):
        if is_eli5:
            directives.append(
                "ACTIVE SHAPE NOTE (ELI5): The scores pile up lopsidedly instead of making a "
                "smooth hill, so mention checking the team ranking without assuming a neat shape."
            )
        else:
            directives.append(
                "ACTIVE NORMALITY NOTE: at least one Shapiro-Wilk result is below .05 "
                f"(shapiro_p_min={payload.diagnostics.shapiro_p_min}). Mention in plain words "
                "that the scores depart from a bell shape and suggest a Kruskal-Wallis check as "
                "a shape-free alternative."
            )
    elif (
        payload.diagnostics is not None
        and payload.diagnostics.normality_violated is True
        and not is_correlation
    ):
        if is_eli5:
            directives.append(
                "ACTIVE SHAPE ALERT (ELI5): The scores pile up lopsidedly on one side instead of "
                "making a smooth hill, so mention trying a simple order check."
            )
        else:
            directives.append(
                "ACTIVE NORMALITY ALERT: normality_violated is TRUE "
                f"(shapiro_p_min={payload.diagnostics.shapiro_p_min}). Mention this normality "
                "departure and suggest verifying with Mann-Whitney U."
            )

    system_prompt = "\n".join(directives)

    context_json = payload.model_dump_json(exclude_none=True)
    user_prompt = (
        f"Explain the clicked UI element '{payload.target.label}' (target id: {payload.target.id}, "
        f"comprehension tier: {payload.comprehension_tier}, "
        f"refinement direction: {payload.refinement_direction}, "
        f"revision step: {payload.revision_step}) "
        f"for a {payload.user_level} learner using this structured analysis context:\n"
        f"{context_json}"
    )

    return system_prompt, user_prompt
