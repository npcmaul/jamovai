from __future__ import annotations

from app.explain.wilcoxon_concepts import ConceptText as _Concept
from app.explain.wilcoxon_concepts import build_wilcoxon_concepts
from app.schemas.explain import ExplainContextPayload, ExplanationDepth

_CONCEPTS: dict[str, _Concept] = {
    **build_wilcoxon_concepts("one_sample"),
    "t": _Concept(
        eli5=(
            "This number says how far the usual score sits from the guess, measured in steps of "
            "natural scatter. A bigger number means the gap looks real."
        ),
        eli5_alt=(
            "Picture a guess beside a pile of scores. This number grows when the usual score sits "
            "far from the guess compared with how much scores wobble."
        ),
        plain=(
            "This compares the average score with the test value, scaled by how much the scores "
            "naturally vary. A larger value means the gap is easier to see."
        ),
        bridge=(
            "Think of signal versus noise: the gap between the average and the test value is the "
            "signal, and the spread of the scores is the noise."
        ),
        standard=(
            "{label}{v_par} divides the gap between the sample mean and the test value by the "
            "standard error of the mean. Larger values mean the observed mean is farther from the "
            "test value relative to its uncertainty."
        ),
        technical=(
            "{label}{v_par} is the one-sample t ratio with n minus 1 degrees of freedom. It "
            "assumes independent observations and an approximately normal population, or a large "
            "enough sample."
        ),
    ),
    "p": _Concept(
        eli5=(
            "This is the chance of seeing a gap this big if the guess were true. A tiny number "
            "makes a real gap more believable."
        ),
        eli5_alt=(
            "Imagine pretending the guess is true and repeating the study many times. This number "
            "says how often a gap this large would appear by luck."
        ),
        plain=(
            "The p value asks how often a gap this large would appear if the true average equaled "
            "the test value. Smaller values count as stronger evidence against that idea."
        ),
        bridge=(
            "Think of this as a surprise meter. A very small reading means a gap this large would "
            "be surprising if the average really matched the test value."
        ),
        standard=(
            "{label}{v_par} is the two-sided probability of a one-sample t statistic at least this "
            "extreme when the population mean equals the test value. Compare it with .05 and "
            "report the effect size beside it."
        ),
        technical=(
            "Under the null that the population mean equals the test value, the one-sample t "
            "statistic follows a t distribution with n minus 1 degrees of freedom; this is the "
            "two-tailed probability. It is not the probability that the null is true."
        ),
    ),
    "df": _Concept(
        eli5=(
            "This counts the scores you have, minus one. More scores give the check more "
            "information."
        ),
        eli5_alt=(
            "Think of this as the number of scores that can vary freely once the average is "
            "fixed. It grows as you add more scores."
        ),
        plain=(
            "The degrees of freedom here equal the number of usable observations minus one. A "
            "larger number means a more precise estimate of the average."
        ),
        bridge=(
            "Think of degrees of freedom as the amount of independent information in the sample. "
            "Each extra score sharpens the picture slightly."
        ),
        standard=(
            "{label}{v_par} equals n minus 1 for a one-sample design, where n is the number of "
            "finite observations in the selected column."
        ),
        technical=(
            "{label}{v_par} is the degrees of freedom of the one-sample t distribution. Rows with "
            "missing or non-finite values are dropped before the test."
        ),
    ),
    "mean": _Concept(
        eli5=(
            "This is the usual score in the column. It is one number standing in for all of them."
        ),
        eli5_alt=(
            "Think of sharing all the scores equally. This is the amount each share would get."
        ),
        plain="The mean is the arithmetic average of the scores in the selected column.",
        bridge=(
            "Think of the mean as the balance point of the scores: the value where the total "
            "distance above equals the total distance below."
        ),
        standard=(
            "{label}{v_par} is the arithmetic mean of the {n_used} usable observations in the "
            "selected column."
        ),
        technical=(
            "{label}{v_par} is the sample mean over rows with a finite value. Missing values are "
            "excluded before averaging and before the test."
        ),
    ),
    "sd": _Concept(
        eli5=(
            "This says how much scores usually differ from the usual score. A bigger number means "
            "they spread out more."
        ),
        eli5_alt=(
            "Picture how far scores sit from the usual score on average. This number summarizes "
            "that distance."
        ),
        plain=(
            "The standard deviation measures the typical distance of scores from their mean. "
            "Larger values mean more spread."
        ),
        bridge=(
            "Think of the standard deviation as the natural wobble around the average. It is the "
            "ruler used to judge whether the gap is large."
        ),
        standard=(
            "{label}{v_par} is the sample standard deviation (ddof equals 1) of the selected "
            "column across the usable observations."
        ),
        technical=(
            "{label}{v_par} is the square root of the unbiased sample variance. It feeds the "
            "standard error and the one-sample effect size."
        ),
    ),
    "se": _Concept(
        eli5=(
            "This says how much the usual score would wobble if you repeated the study. Smaller "
            "means a steadier estimate."
        ),
        eli5_alt=(
            "Think of repeating the whole study many times. This number describes how much the "
            "usual score would jump around."
        ),
        plain=(
            "The standard error of the mean estimates how much the sample average would vary "
            "across repeated studies. Smaller values mean a more precise average."
        ),
        bridge=(
            "Think of the standard error as the uncertainty attached to the average. It shrinks "
            "as the sample grows or as the scores vary less."
        ),
        standard=(
            "{label}{v_par} is the standard error of the mean: the sample standard deviation "
            "divided by the square root of n."
        ),
        technical=(
            "{label}{v_par} is sd over the square root of n using the unbiased sample standard "
            "deviation. It is the denominator of the one-sample t ratio."
        ),
    ),
    "ci": _Concept(
        eli5=(
            "This is a range where the true usual score probably lives. If the range avoids the "
            "guess, a real gap is easier to believe."
        ),
        eli5_alt=(
            "Think of a net cast around the usual score. The real value is likely inside, and a "
            "net that misses the guess supports a real gap."
        ),
        plain=(
            "The confidence interval gives a plausible range for the true average. A range that "
            "stays above or below the test value suggests a real direction."
        ),
        bridge=(
            "Think of the interval as the estimate plus and minus its uncertainty. A narrow range "
            "means a precise estimate; one that crosses the test value means the direction is "
            "unclear."
        ),
        standard=(
            "{label}{ci_par} is the 95 percent confidence interval for the population mean, built "
            "from the standard error and the t critical value."
        ),
        technical=(
            "{label}{ci_par} uses the standard error of the mean and the 97.5th percentile of t "
            "with n minus 1 degrees of freedom. It assumes the observations are approximately "
            "normal."
        ),
    ),
    "cohens_d": _Concept(
        eli5=(
            "This says how big the gap is compared with how much scores usually differ. Around "
            "half is moderate, and around one is large."
        ),
        eli5_alt=(
            "Think of measuring the gap in units of natural wobble. A bigger number means the gap "
            "stands out more."
        ),
        plain=(
            "Cohen's d expresses the gap between the average and the test value in standard "
            "deviation units. Larger values mean the gap is more noticeable relative to the "
            "spread of scores."
        ),
        bridge=(
            "Think of d as the gap divided by the usual scatter. It turns the difference into a "
            "scale-free size you can compare across studies."
        ),
        standard=(
            "{label}{v_par} is Cohen's d: the gap between the sample mean and the test value "
            "divided by the sample standard deviation."
        ),
        technical=(
            "{label}{v_par} is a standardized mean difference for one sample. It divides the gap "
            "between the sample mean and the test value by the sample standard deviation (ddof "
            "equals 1)."
        ),
    ),
    "shapiro": _Concept(
        eli5=(
            "This checks whether the scores stack into a smooth hill. A tiny number means the "
            "shape is lopsided."
        ),
        eli5_alt=(
            "Picture sorting all the scores from small to large. This check asks whether they "
            "stack into a neat hill or lean to one side."
        ),
        plain=(
            "The normality check looks at the shape of the scores. A low value suggests they are "
            "not evenly spread around their average."
        ),
        bridge=(
            "Think of the check as a shape inspector for the column. If it flags a problem, the "
            "usual test still works well with many scores but is less reliable with few."
        ),
        standard=(
            "{label}{v_par} is the Shapiro-Wilk p value for the observed values. Values below .05 "
            "suggest a departure from normality."
        ),
        technical=(
            "{label}{v_par} tests the observed values for normality. It is computed only when "
            "there are between 3 and 5000 usable observations; constant columns return p equals 1."
        ),
    ),
    "n": _Concept(
        eli5=(
            "This is how many scores went into the check. More scores make the result steadier."
        ),
        eli5_alt=(
            "Think of counting the rows with a real number filled in. Only those scores count."
        ),
        plain="N counts the usable observations in the selected column. Rows with missing values "
        "are left out.",
        bridge=(
            "Think of N as the number of scores that drive the degrees of freedom and the "
            "precision of the estimate."
        ),
        standard="{label}{v_par} is the number of finite observations used in the one-sample "
        "t-test.",
        technical=(
            "{label}{v_par} counts rows where the selected column holds a finite number. It "
            "determines the degrees of freedom (n minus 1)."
        ),
    ),
    "boxplot": _Concept(
        eli5=(
            "This picture shows the scores sorted from small to large. The middle line is the "
            "usual score and the edges show the range."
        ),
        eli5_alt=(
            "Think of a picture of all the scores lined up. It shows where most scores sit and "
            "which ones are unusual."
        ),
        plain=(
            "The picture summarizes the selected column: its middle marks the typical score and "
            "its ends show the spread and unusual values."
        ),
        bridge=(
            "Think of the picture as a quick shape check for the column. A long tail or far-off "
            "dots warns that a few scores behave differently."
        ),
        standard=(
            "{label} shows the Tukey five-number summary of the selected column: quartiles, "
            "middle, whiskers, and flagged unusual values."
        ),
        technical=(
            "{label} plots the observed values with quartiles, the median, 1.5 IQR whiskers, and "
            "outliers beyond the fences."
        ),
    ),
    "boxplot_median": _Concept(
        eli5=("This is the middle score: half the scores are higher and half are lower."),
        eli5_alt=(
            "Imagine sorting every score and picking the one exactly in the middle. That is this "
            "line."
        ),
        plain=(
            "The middle line marks the median score, the value right in the center of all the "
            "scores."
        ),
        bridge=(
            "Think of the median as the score that splits the sample evenly. It is less affected "
            "by a few extreme scores than the average."
        ),
        standard="{label}{v_par} is the median of the selected column shown in the picture.",
        technical=(
            "{label}{v_par} is the 50th percentile of the observed values, robust to extreme "
            "values."
        ),
    ),
    "variable": _Concept(
        eli5=(
            "This picks the numeric column whose usual score is being compared with the guess."
        ),
        eli5_alt=(
            "Think of choosing one column of numbers to check against a target value."
        ),
        plain=(
            "The selected variable supplies the observations compared with the test value."
        ),
        bridge=(
            "Choose one numeric measurement; its average is held up against the test value."
        ),
        standard=(
            "The selected variable is the numeric column under test. It must be continuous or "
            "ordinal, and its finite values form the sample."
        ),
        technical=(
            "The selected variable is a numeric continuous or ordinal column. The test compares "
            "its sample mean with the fixed test value using rows where the value is finite."
        ),
    ),
    "test_value": _Concept(
        eli5=(
            "This is the guess the usual score is compared against, often zero. It is the "
            "reference point for the gap."
        ),
        eli5_alt=(
            "Think of a target number on a ruler. The check asks how far the usual score sits "
            "from that target."
        ),
        plain=(
            "The test value is the reference average the sample is compared with. It is often "
            "zero but can be any meaningful number."
        ),
        bridge=(
            "Think of the test value as the benchmark. The test measures whether the sample "
            "average sits far enough from this benchmark to be believable."
        ),
        standard=(
            "The test value is the fixed population mean under the null hypothesis. The t ratio "
            "uses the gap between the sample mean and this value."
        ),
        technical=(
            "The test value is the hypothesized population mean. It enters the numerator of the "
            "one-sample t statistic as the sample mean minus the test value."
        ),
    ),
    "median": _Concept(
        eli5=(
            "This is the middle score when all scores line up in order. Half sit above it and "
            "half sit below it."
        ),
        eli5_alt=(
            "Picture lining up every score from smallest to largest and picking the center one. "
            "It resists extreme values."
        ),
        plain=(
            "The median is the center score after sorting all usable values. Half of the sample "
            "is above it and half is below."
        ),
        bridge=(
            "Think of the median as the middle marker that splits the sample in half without "
            "being pulled by a few extreme scores."
        ),
        standard=(
            "{label}{v_par} is the sample median of the selected column across the {n_used} "
            "usable observations."
        ),
        technical=(
            "{label}{v_par} is the 50th percentile of the finite observations. Comparing it with "
            "the sample mean highlights skewness or outliers."
        ),
    ),
    "option_student_t": _Concept(
        eli5=(
            "Turn this on to check whether the usual score sits far from your guess. Turning it "
            "off hides the main table."
        ),
        eli5_alt=(
            "Think of this as the main check switch. It compares the usual score with the target "
            "number."
        ),
        plain=(
            "This turns on Student's one-sample check comparing the sample average with the test "
            "value."
        ),
        bridge=(
            "Keep this checked to see the main test ratio, confidence range, and surprise "
            "score comparing the mean with the test value."
        ),
        standard=(
            "Toggles Student's one-sample t-test table comparing the sample mean of {var} "
            "against {test_value}."
        ),
        technical=(
            "Enables computation and display of Student's one-sample t statistic, n minus 1 "
            "degrees of freedom, p value, mean, standard deviation, standard error, and 95 "
            "percent confidence interval."
        ),
    ),
    "shapiro_badge": _Concept(
        "This warning badge flags lopsided values. Try the order check beside it.",
        "Values do not form a smooth hill shape. Try the order button beside it.",
        "The values depart from a bell shape (Shapiro p = {shapiro_p}). Check Wilcoxon.",
        "Shape alert (Shapiro p = {shapiro_p}): when skewed, Wilcoxon avoids outlier bias.",
        "{label} summarizes Shapiro-Wilk at .05 (p = {shapiro_p}).{wx_suggest}",
        "{label} flags Shapiro p < .05 ({shapiro_p}); prefer Wilcoxon W (W+={wx_w}, p={wx_p}).",
    ),
    "option_cohens_d": _Concept(
        "Turn this on to see how big the gap looks in everyday size terms. It hides or shows "
        "that size number.",
        "Think of this switch as adding a ruler that measures how noticeable the gap is.",
        "Adds effect size: Cohen's d for Student's t and Rank-Biserial r for Wilcoxon.",
        "Turns on scale-free effect size ({effect_summary}) alongside p values.",
        "{label}{v_par} shows Cohen's d and Rank-Biserial r ({effect_summary}).",
        "{label}{v_par} outputs d = (mean - test value)/sd and Rank-Biserial r "
        "({effect_summary}).",
    ),
    "option_shapiro_wilk": _Concept(
        eli5=(
            "Turn this on to check whether the scores form a smooth hill shape. It helps spot "
            "lopsided data."
        ),
        eli5_alt=(
            "Think of this switch as a shape helper. It asks whether the scores pile evenly in "
            "the middle."
        ),
        plain=(
            "This turns on a shape check asking whether the column values look reasonably "
            "symmetric."
        ),
        bridge=(
            "Keep this checked to verify the bell-shape assumption behind the one-sample check."
        ),
        standard=(
            "Toggles the Shapiro-Wilk normality check on the usable values of {var}."
        ),
        technical=(
            "Runs Shapiro-Wilk normality testing when usable observations are between 3 and 5000, "
            "returning p equals 1 for constant columns."
        ),
    ),
    "option_descriptives": _Concept(
        eli5=(
            "Turn this on to see a quick summary table of count, usual score, and spread for the "
            "column."
        ),
        eli5_alt=(
            "Think of this switch as showing a mini summary card for the column."
        ),
        plain=(
            "This turns on the summary table showing count, mean, spread, and middle value for "
            "the column."
        ),
        bridge=(
            "Keep this checked to review the column's summary numbers beside the test results."
        ),
        standard=(
            "Toggles the descriptives table displaying N, mean, SD, SE, and median for {var}."
        ),
        technical=(
            "Controls display of the sample descriptives table for finite observations of {var}; "
            "turning it off does not prevent the plot from rendering."
        ),
    ),
    "option_boxplot": _Concept(
        eli5=(
            "Turn this on to draw a picture showing where most scores sit and which ones sit far "
            "away."
        ),
        eli5_alt=(
            "Think of this switch as adding a visual map of the column's center and spread."
        ),
        plain=(
            "This turns on a picture of the column's middle, spread, and any far-off scores."
        ),
        bridge=(
            "Keep this checked to inspect symmetry and far-off scores visually alongside the "
            "summary numbers."
        ),
        standard=(
            "Toggles the five-number summary boxplot for {var}."
        ),
        technical=(
            "Controls generation and display of the Tukey boxplot payload (quartiles, median, "
            "1.5 IQR whiskers, and outliers) for {var}."
        ),
    ),
}

_GENERIC = _Concept(
    eli5=(
        "This spot belongs to the one-column comparison. Change a switch on the left and it "
        "updates right away."
    ),
    eli5_alt=(
        "Think of this as a signpost on the scoreboard. It refreshes whenever you change a "
        "setting."
    ),
    plain=(
        "{label} belongs to the one-sample comparison of {var} against {test_value}. Changing a "
        "control updates it immediately."
    ),
    bridge=(
        "Think of {label} as one part of the one-sample sheet for {var}. It helps you read the "
        "gap between the average and the test value."
    ),
    standard=(
        "{label} belongs to {parent}, comparing {var} against the test value {test_value} across "
        "{n_used} observations."
    ),
    technical=(
        "{label} belongs to {parent} for a one-sample t-test of {var} against {test_value}; the "
        "test runs locally and never sends raw rows off this machine."
    ),
)

_FIXED_KEYS = {
    "one_sample.results.t": "t",
    "one_sample.results.p": "p",
    "one_sample.results.df": "df",
    "one_sample.results.mean": "mean",
    "one_sample.results.sd": "sd",
    "one_sample.results.se": "se",
    "one_sample.results.ci": "ci",
    "one_sample.results.cohens_d": "cohens_d",
    "one_sample.results.wilcoxon.w": "wilcoxon_w",
    "one_sample.results.wilcoxon.p": "wilcoxon_p",
    "one_sample.results.wilcoxon.hl_diff": "wilcoxon_hl",
    "one_sample.results.wilcoxon.ci": "wilcoxon_ci",
    "one_sample.results.wilcoxon.rank_biserial_r": "wilcoxon_r",
    "one_sample.assumptions.shapiro": "shapiro",
    "one_sample.assumptions.shapiro.badge": "shapiro_badge",
    "one_sample.descriptives.n": "n",
    "one_sample.descriptives.mean": "mean",
    "one_sample.descriptives.sd": "sd",
    "one_sample.descriptives.se": "se",
    "one_sample.descriptives.median": "median",
    "one_sample.plot.boxplot": "boxplot",
    "one_sample.plot.boxplot.median": "boxplot_median",
    "one_sample.control.variable": "variable",
    "one_sample.control.test_value": "test_value",
}

_OPTION_KEYS = {"student_t", "wilcoxon", "cohens_d", "shapiro_wilk", "descriptives", "boxplot"}

_P_VALUE_KEYS = {"p", "shapiro", "shapiro_badge", "wilcoxon_p"}


def _fmt_value(value: str | int | float | bool | None, *, is_p_value: bool = False) -> str | None:
    if value is None or isinstance(value, bool) or isinstance(value, str):
        return None
    if is_p_value and 0.0 <= value < 0.001:
        return "less than 0.001"
    if value == 0.0:
        return "0"
    if 0.0 < abs(value) < 0.0001:
        return f"{value:.2e}"
    if abs(value) < 0.001:
        return f"{value:.4f}"
    if abs(value) < 0.1:
        return f"{value:.3f}"
    return f"{value:.2f}"


def _resolve_key(target_id: str) -> str | None:
    if target_id in _FIXED_KEYS:
        return _FIXED_KEYS[target_id]
    parts = target_id.split(".")
    if len(parts) == 3 and parts[0] == "one_sample" and parts[1] == "option":
        return f"option_{parts[2]}" if parts[2] in _OPTION_KEYS else None
    return None


def build_one_sample_fallback(payload: ExplainContextPayload, depth: ExplanationDepth) -> str:
    analysis = payload.analysis
    assert analysis is not None
    key = _resolve_key(payload.target.id)
    concept = _CONCEPTS.get(key, _GENERIC) if key is not None else _GENERIC
    is_p_value = key in _P_VALUE_KEYS
    value = _fmt_value(payload.target.value, is_p_value=is_p_value)
    diag = payload.diagnostics
    res = payload.results_summary

    if depth == ExplanationDepth.ELI5:
        template = concept.eli5_alt if payload.revision_step % 2 == 1 else concept.eli5
    elif depth == ExplanationDepth.PLAIN:
        template = concept.plain
    elif depth == ExplanationDepth.BRIDGE:
        template = concept.bridge
    elif depth == ExplanationDepth.TECHNICAL:
        template = concept.technical
    else:
        template = concept.standard

    test_value = _fmt_value(res.one_sample_test_value if res else None)

    wx_w = _fmt_value(res.wilcoxon_w if res else None)
    wx_p = _fmt_value(res.wilcoxon_p if res else None, is_p_value=True)
    wx_hl = _fmt_value(res.wilcoxon_hl if res else None)
    wx_r = _fmt_value(res.rank_biserial_r if res else None)
    d_str = _fmt_value(res.one_sample_d if res else None)
    opts = set(analysis.options_enabled)
    if "wilcoxon" in opts and "student_t" not in opts:
        effect_summary = f"Rank-Biserial r is {wx_r or 'not computed'}"
    elif "wilcoxon" in opts and "student_t" in opts:
        effect_summary = f"d={d_str or 'not computed'}, r={wx_r or 'not computed'}"
    else:
        effect_summary = f"Cohen's d is {d_str or 'not computed'}"

    context = {
        "label": payload.target.label,
        "var": analysis.dependent_var,
        "parent": payload.target.parent_component,
        "n_used": analysis.n_used,
        "value": value or "not available",
        "v_par": f" (here {value})" if value is not None else "",
        "ci_par": "",
        "wx_ci_par": "",
        "test_value": test_value or "not available",
        "shapiro_p": _fmt_value(diag.shapiro_p_min if diag else None, is_p_value=True)
        or "not computed",
        "t": _fmt_value(res.one_sample_t if res else None) or "not computed",
        "p": _fmt_value(res.one_sample_p if res else None, is_p_value=True) or "not computed",
        "mean": _fmt_value(res.one_sample_mean if res else None) or "not computed",
        "sd": _fmt_value(res.one_sample_sd if res else None) or "not computed",
        "se": _fmt_value(res.one_sample_se if res else None) or "not computed",
        "d": d_str or "not computed",
        "wx_w": wx_w or "not computed",
        "wx_p": wx_p or "not computed",
        "wx_hl": wx_hl or "not computed",
        "wx_r": wx_r or "not computed",
        "wx_status": f" (W+ = {wx_w}, p = {wx_p})" if wx_w and wx_p else " (enable to run)",
        "wx_suggest": f" Check Wilcoxon W (p = {wx_p})." if wx_p else " Enable Wilcoxon rank.",
        "effect_summary": effect_summary,
    }
    ci_low = _fmt_value(res.one_sample_ci_low if res else None)
    ci_high = _fmt_value(res.one_sample_ci_high if res else None)
    if ci_low is not None and ci_high is not None:
        context["ci_par"] = f" (here [{ci_low}, {ci_high}])"
    wx_lo = _fmt_value(res.wilcoxon_ci_low if res else None)
    wx_hi = _fmt_value(res.wilcoxon_ci_high if res else None)
    if wx_lo is not None and wx_hi is not None:
        context["wx_ci_par"] = f" (here [{wx_lo}, {wx_hi}])"
    text = template.format(**context)

    normal_bad = diag is not None and diag.normality_violated is True
    if normal_bad and key in {"t", "p", "shapiro", "ci", "mean"}:
        if depth == ExplanationDepth.ELI5:
            text = f"{text} The values lean to one side, so treat this as a rough guide."
        elif depth in {ExplanationDepth.PLAIN, ExplanationDepth.BRIDGE}:
            text = (
                f"{text} The values depart from a bell shape, so the result is a rough guide."
            )
        else:
            wx_msg = (
                f"Wilcoxon W gives p = {wx_p}"
                if wx_p
                else "enable Wilcoxon rank to cross-check without assuming normality"
            )
            text = (
                f"{text} Shapiro-Wilk p = {context['shapiro_p']}; {wx_msg}."
            )
    return text
