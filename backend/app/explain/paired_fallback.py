from __future__ import annotations

from app.explain.wilcoxon_concepts import ConceptText as _Concept
from app.explain.wilcoxon_concepts import build_wilcoxon_concepts
from app.schemas.explain import ExplainContextPayload, ExplanationDepth

_CONCEPTS: dict[str, _Concept] = {
    **build_wilcoxon_concepts("paired"),
    "t": _Concept(
        eli5=(
            "Picture weighing the same person before and after a class. This number grows when "
            "the typical change is large compared with how much the changes jump around."
        ),
        eli5_alt=(
            "Think of two measurements of the same thing. A bigger number means the usual change "
            "stands out clearly from the natural wobble in those changes."
        ),
        plain=(
            "This compares the average change between the two measurements with how much those "
            "changes vary. A larger value means the change is easier to see."
        ),
        bridge=(
            "Think of signal versus noise: the average change is the signal and the spread of "
            "the changes is the noise. More signal per unit of noise points to a steady change."
        ),
        standard=(
            "{label}{v_par} divides the mean of the within-row differences by its standard "
            "error. Larger values mean the average change is far from zero relative to its "
            "uncertainty."
        ),
        technical=(
            "{label}{v_par} is the paired t ratio with n minus 1 degrees of freedom. It assumes "
            "the within-row differences are independent and approximately normal, or a large "
            "enough pair count."
        ),
    ),
    "p": _Concept(
        eli5=(
            "This is the chance of seeing a change this big if nothing were really going on. "
            "A tiny number makes a real change more believable."
        ),
        eli5_alt=(
            "Imagine flipping the before and after answers at random. This number says how often "
            "a change this large would appear by luck."
        ),
        plain=(
            "The p value asks how often a change this large would appear if there were no real "
            "change. Smaller values count as stronger evidence against that idea."
        ),
        bridge=(
            "Think of this as a surprise meter. A very small reading means a change this large "
            "would be surprising if the two measurements were truly alike."
        ),
        standard=(
            "{label}{v_par} is the two-sided probability of a paired t statistic at least this "
            "extreme when the mean difference is zero. Compare it with .05 and report the effect "
            "size beside it."
        ),
        technical=(
            "Under the null of zero mean difference, the paired t statistic follows a t "
            "distribution with n minus 1 degrees of freedom; this is the two-tailed probability. "
            "It is not the probability that the null is true."
        ),
    ),
    "df": _Concept(
        eli5=(
            "This counts how many complete pairs of measurements you have, minus one. More pairs "
            "give the check more information."
        ),
        eli5_alt=(
            "Think of this as the number of pairs that can vary freely once the average change is "
            "fixed. It grows as you add more pairs."
        ),
        plain=(
            "The degrees of freedom here equal the number of complete pairs minus one. A larger "
            "number means a more precise estimate of the average change."
        ),
        bridge=(
            "Think of degrees of freedom as the amount of independent information in the pairs. "
            "Each extra pair sharpens the picture slightly."
        ),
        standard=(
            "{label}{v_par} equals n minus 1 for a paired design, where n is the number of rows "
            "with both measurements present."
        ),
        technical=(
            "{label}{v_par} is the degrees of freedom of the paired t distribution. It is based "
            "on complete pairs only; rows missing either measurement are dropped before the test."
        ),
    ),
    "mean_diff": _Concept(
        eli5=(
            "This is the typical change from the first measurement to the second. A positive "
            "number means the first one tends to be larger."
        ),
        eli5_alt=(
            "Picture subtracting the second score from the first for every pair, then taking the "
            "usual result. That is this number."
        ),
        plain=(
            "The mean difference is the average of first minus second across complete pairs. Its "
            "sign tells you which measurement tends to be higher."
        ),
        bridge=(
            "Think of lining up every pair and averaging the gaps. The result is the typical gap, "
            "and its sign shows the direction of the change."
        ),
        standard=(
            "{label}{v_par} is the mean of the within-row differences (first minus second) across "
            "{n_used} complete pairs."
        ),
        technical=(
            "{label}{v_par} is the sample mean of the paired differences. It is the numerator of "
            "the paired t statistic and the center of the confidence interval."
        ),
    ),
    "ci": _Concept(
        eli5=(
            "This is a range where the true typical change probably lives. If the range avoids "
            "zero, a real change is easier to believe."
        ),
        eli5_alt=(
            "Think of a net cast around the typical change. The real value is likely inside, and a "
            "net that misses zero supports a real change."
        ),
        plain=(
            "The confidence interval gives a plausible range for the true average change. A range "
            "that stays above or below zero suggests a real direction."
        ),
        bridge=(
            "Think of the interval as the estimate plus and minus its uncertainty. A narrow range "
            "means a precise estimate; one that crosses zero means the direction is unclear."
        ),
        standard=(
            "{label}{ci_par} is the 95 percent confidence interval for the mean paired "
            "difference, built from the standard error and the t critical value."
        ),
        technical=(
            "{label}{ci_par} uses the paired standard error and the 97.5th percentile of t with "
            "n minus 1 degrees of freedom. It assumes the differences are approximately normal."
        ),
    ),
    "cohens_d": _Concept(
        eli5=(
            "This says how big the typical change is compared with how much changes usually "
            "differ. Around half is moderate and around one is large."
        ),
        eli5_alt=(
            "Think of measuring the typical change in units of natural wobble. A bigger number "
            "means the change stands out more."
        ),
        plain=(
            "Cohen's d_z expresses the average change in standard deviation units. Larger values "
            "mean the change is more noticeable relative to the spread of changes."
        ),
        bridge=(
            "Think of d_z as the average gap divided by the usual scatter of gaps. It turns the "
            "change into a scale-free size you can compare across studies."
        ),
        standard=(
            "{label}{v_par} is Cohen's d_z: the mean paired difference divided by the standard "
            "deviation of the differences."
        ),
        technical=(
            "{label}{v_par} is a standardized mean difference for paired data. It divides the "
            "mean difference by the sample standard deviation of the differences (ddof equals 1)."
        ),
    ),
    "shapiro": _Concept(
        eli5=(
            "This checks whether the row-by-row changes make a smooth hill shape. A tiny number "
            "means the shape is lopsided."
        ),
        eli5_alt=(
            "Picture sorting all the changes from small to large. This check asks whether they "
            "stack into a neat hill or lean to one side."
        ),
        plain=(
            "The normality check looks at the shape of the paired differences. A low value "
            "suggests the differences are not evenly spread around their average."
        ),
        bridge=(
            "Think of the check as a shape inspector for the differences. If it flags a problem, "
            "the usual test still works well with many pairs but is less reliable with few."
        ),
        standard=(
            "{label}{v_par} is the Shapiro-Wilk p value for the paired differences. Values below "
            ".05 suggest a departure from normality."
        ),
        technical=(
            "{label}{v_par} tests the paired differences for normality. It is computed only when "
            "there are between 3 and 5000 complete pairs; constant differences return p equals 1."
        ),
    ),
    "mean": _Concept(
        eli5=(
            "This is the usual score for this measurement. It is one number that stands in for the "
            "whole column."
        ),
        eli5_alt=(
            "Think of sharing all the scores equally. This is the amount each share would get."
        ),
        plain=(
            "The mean is the arithmetic average of the scores in this measurement."
        ),
        bridge=(
            "Think of the mean as the balance point of the scores: the value where the total "
            "distance above equals the total distance below."
        ),
        standard=(
            "{label}{v_par} is the arithmetic mean of this measurement across the complete pairs "
            "used in the test."
        ),
        technical=(
            "{label}{v_par} is the sample mean of the measurement over rows with both paired "
            "values present. Missing values are excluded before averaging."
        ),
    ),
    "sd": _Concept(
        eli5=(
            "This says how much the scores usually differ from the typical score. A bigger number "
            "means they spread out more."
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
            "ruler used to judge whether a change is large."
        ),
        standard=(
            "{label}{v_par} is the sample standard deviation (ddof equals 1) of this measurement "
            "across the complete pairs."
        ),
        technical=(
            "{label}{v_par} is the square root of the unbiased sample variance over complete "
            "pairs. It feeds the standard error and the paired effect size."
        ),
    ),
    "n": _Concept(
        eli5=(
            "This is how many pairs of measurements went into the check. More pairs make the "
            "result steadier."
        ),
        eli5_alt=(
            "Think of counting the rows that have both measurements filled in. Only those pairs "
            "count."
        ),
        plain=(
            "N counts the complete pairs used in the test. Rows missing either measurement are "
            "left out."
        ),
        bridge=(
            "Think of N as the number of usable before-and-after pairs. It drives the degrees of "
            "freedom and the precision of the estimate."
        ),
        standard=(
            "{label}{v_par} is the number of complete pairs used in the paired t-test."
        ),
        technical=(
            "{label}{v_par} counts rows where both measurements are finite numbers. It determines "
            "the paired degrees of freedom (n minus 1)."
        ),
    ),
    "boxplot": _Concept(
        eli5=(
            "This picture shows the row-by-row changes sorted from small to large. The middle line "
            "is the usual change and the edges show the range."
        ),
        eli5_alt=(
            "Think of a picture of all the changes lined up. It shows where most changes sit and "
            "which ones are unusual."
        ),
        plain=(
            "The picture summarizes the paired differences: its middle marks the typical change "
            "and its ends show the spread and unusual values."
        ),
        bridge=(
            "Think of the picture as a quick shape check for the differences. A long tail or "
            "far-off dots warns that a few pairs behave differently."
        ),
        standard=(
            "{label} shows the Tukey five-number summary of the paired differences: quartiles, "
            "middle, whiskers, and flagged unusual values."
        ),
        technical=(
            "{label} plots the paired differences with quartiles, the median, 1.5 IQR whiskers, "
            "and outliers beyond the fences."
        ),
    ),
    "boxplot_median": _Concept(
        eli5=(
            "This is the middle change: half the pairs changed more and half changed less."
        ),
        eli5_alt=(
            "Imagine sorting every change and picking the one exactly in the middle. That is this "
            "line."
        ),
        plain=(
            "The middle line marks the median paired difference, the change right in the center "
            "of all the changes."
        ),
        bridge=(
            "Think of the median as the change that splits the pairs evenly. It is less affected "
            "by a few extreme changes than the average."
        ),
        standard=(
            "{label}{v_par} is the median of the paired differences shown in the picture."
        ),
        technical=(
            "{label}{v_par} is the 50th percentile of the paired differences, robust to extreme "
            "values."
        ),
    ),
    "variable_1": _Concept(
        eli5=(
            "This is the first of the two measurements being compared. Each row supplies one "
            "before-or-first value."
        ),
        eli5_alt=(
            "Think of the first column in a before-and-after pair. It is one half of each pair."
        ),
        plain=(
            "The first variable supplies one measurement from every row, paired with the second "
            "variable."
        ),
        bridge=(
            "Choose the first measurement; its row partner is the second measurement. Only rows "
            "with both values count."
        ),
        standard=(
            "The first variable is one member of each pair. It must be numeric and is subtracted "
            "from, or compared with, the second variable row by row."
        ),
        technical=(
            "The first variable is a numeric continuous or ordinal column. The test forms "
            "within-row differences of first minus second for rows where both are finite."
        ),
    ),
    "variable_2": _Concept(
        eli5=(
            "This is the second of the two measurements. Each row supplies its matching value."
        ),
        eli5_alt=(
            "Think of the after column that pairs with the before column in every row."
        ),
        plain=(
            "The second variable supplies the matching measurement from every row, paired with "
            "the first variable."
        ),
        bridge=(
            "Choose the measurement that pairs with the first one. Only rows with both values "
            "count."
        ),
        standard=(
            "The second variable is the other member of each pair. It must be numeric and is "
            "paired with the first variable row by row."
        ),
        technical=(
            "The second variable is a numeric continuous or ordinal column. Differences are "
            "computed as first minus second when both values are finite."
        ),
    ),
    "shapiro_badge": _Concept(
        "This warning badge flags lopsided changes. Try the order check beside it.",
        "Changes do not form a smooth hill shape. Try the order button beside it.",
        "Paired differences depart from a bell shape (Shapiro p = {shapiro_p}). Check Wilcoxon.",
        "Shape alert (Shapiro p = {shapiro_p}): when skewed, Wilcoxon avoids outlier bias.",
        "{label} summarizes Shapiro-Wilk at .05 (p = {shapiro_p}).{wx_suggest}",
        "{label} flags Shapiro p < .05 ({shapiro_p}); prefer Wilcoxon W (W+={wx_w}, p={wx_p}).",
    ),
    "option_cohens_d": _Concept(
        "Turns on a size meter showing how big the change is versus natural wobble.",
        "Adds a ruler for practical size so you see whether the shift is tiny or large.",
        "Adds effect size: Cohen's d_z for Student's t and Rank-Biserial r for Wilcoxon.",
        "Turns on scale-free effect size ({effect_summary}) alongside p values.",
        "{label}{v_par} shows Cohen's d_z and Rank-Biserial r ({effect_summary}).",
        "{label}{v_par} outputs d_z = mean_diff/sd_diff and Rank-Biserial r ({effect_summary}).",
    ),
}

_GENERIC = _Concept(
    eli5=(
        "This spot belongs to your before-and-after comparison. Change a switch on the left and "
        "it updates right away."
    ),
    eli5_alt=(
        "Think of this as a signpost on the change scoreboard. It refreshes whenever you change a "
        "setting."
    ),
    plain=(
        "{label} belongs to the paired comparison of {var1} and {var2}. Changing a control "
        "updates it immediately."
    ),
    bridge=(
        "Think of {label} as one part of the paired comparison sheet for {var1} and {var2}. It "
        "helps you read the typical change."
    ),
    standard=(
        "{label} belongs to {parent}, comparing {var1} and {var2} across {n_used} complete pairs."
    ),
    technical=(
        "{label} belongs to {parent} for a paired-samples t-test of {var1} versus {var2}; the "
        "test uses within-row differences and never sends raw rows off this machine."
    ),
)

_FIXED_KEYS = {
    "paired.results.student.t": "t",
    "paired.results.student.p": "p",
    "paired.results.student.df": "df",
    "paired.results.mean_diff": "mean_diff",
    "paired.results.ci": "ci",
    "paired.results.cohens_d": "cohens_d",
    "paired.results.wilcoxon.w": "wilcoxon_w",
    "paired.results.wilcoxon.p": "wilcoxon_p",
    "paired.results.wilcoxon.hl_diff": "wilcoxon_hl",
    "paired.results.wilcoxon.ci": "wilcoxon_ci",
    "paired.results.wilcoxon.rank_biserial_r": "wilcoxon_r",
    "paired.assumptions.shapiro": "shapiro",
    "paired.assumptions.shapiro.badge": "shapiro_badge",
    "paired.descriptives.mean": "mean",
    "paired.descriptives.sd": "sd",
    "paired.descriptives.n": "n",
    "paired.plot.boxplot": "boxplot",
    "paired.plot.boxplot.median": "boxplot_median",
    "paired.control.variable_1": "variable_1",
    "paired.control.variable_2": "variable_2",
}

_OPTION_KEYS = {"student_t", "wilcoxon", "cohens_d", "shapiro_wilk", "descriptives", "boxplot"}

_P_VALUE_KEYS = {"p", "shapiro", "shapiro_badge", "wilcoxon_p"}


def _fmt_value(value: str | int | float | bool | None, *, is_p_value: bool = False) -> str | None:
    if value is None or isinstance(value, bool) or isinstance(value, str):
        return None
    if is_p_value and 0.0 < value < 0.001:
        return "less than 0.001"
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
    if len(parts) == 3 and parts[0] == "paired" and parts[1] == "option":
        return f"option_{parts[2]}" if parts[2] in _OPTION_KEYS else None
    return None


def build_paired_fallback(payload: ExplainContextPayload, depth: ExplanationDepth) -> str:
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

    wx_w = _fmt_value(res.wilcoxon_w if res else None)
    wx_p = _fmt_value(res.wilcoxon_p if res else None, is_p_value=True)
    wx_hl = _fmt_value(res.wilcoxon_hl if res else None)
    wx_r = _fmt_value(res.rank_biserial_r if res else None)
    d_str = _fmt_value(res.cohens_d if res else None)
    opts = set(analysis.options_enabled)
    if "wilcoxon" in opts and "student_t" not in opts:
        effect_summary = f"Rank-Biserial r is {wx_r or 'not computed'}"
    elif "wilcoxon" in opts and "student_t" in opts:
        effect_summary = f"d_z={d_str or 'not computed'}, r={wx_r or 'not computed'}"
    else:
        effect_summary = f"Cohen's d_z is {d_str or 'not computed'}"

    context = {
        "label": payload.target.label,
        "var1": analysis.dependent_var,
        "var2": analysis.grouping_var or "the second variable",
        "parent": payload.target.parent_component,
        "n_used": analysis.n_used,
        "value": value or "not available",
        "v_par": f" (here {value})" if value is not None else "",
        "ci_par": "",
        "wx_ci_par": "",
        "shapiro_p": _fmt_value(diag.shapiro_p_min if diag else None, is_p_value=True)
        or "not computed",
        "t": _fmt_value(res.paired_t if res else None) or "not computed",
        "p": _fmt_value(res.paired_p if res else None, is_p_value=True) or "not computed",
        "diff": _fmt_value(res.paired_mean_diff if res else None) or "not computed",
        "sd_diff": _fmt_value(res.paired_sd_diff if res else None) or "not computed",
        "d": d_str or "not computed",
        "wx_w": wx_w or "not computed",
        "wx_p": wx_p or "not computed",
        "wx_hl": wx_hl or "not computed",
        "wx_r": wx_r or "not computed",
        "wx_status": f" (W+ = {wx_w}, p = {wx_p})" if wx_w and wx_p else " (enable to run)",
        "wx_suggest": f" Check Wilcoxon W (p = {wx_p})." if wx_p else " Enable Wilcoxon rank.",
        "effect_summary": effect_summary,
    }
    ci_low = _fmt_value(res.paired_ci_low if res else None)
    ci_high = _fmt_value(res.paired_ci_high if res else None)
    if ci_low is not None and ci_high is not None:
        context["ci_par"] = f" (here [{ci_low}, {ci_high}])"
    wx_lo = _fmt_value(res.wilcoxon_ci_low if res else None)
    wx_hi = _fmt_value(res.wilcoxon_ci_high if res else None)
    if wx_lo is not None and wx_hi is not None:
        context["wx_ci_par"] = f" (here [{wx_lo}, {wx_hi}])"
    text = template.format(**context)

    normal_bad = diag is not None and diag.normality_violated is True
    if normal_bad and key in {"t", "p", "shapiro"}:
        if depth == ExplanationDepth.ELI5:
            text = f"{text} Changes lean to one side, so try the simple order check."
        elif depth in {ExplanationDepth.PLAIN, ExplanationDepth.BRIDGE}:
            text = (
                f"{text} Differences depart from a bell shape, so check the rank-based row."
            )
        else:
            wx_msg = (
                f"Wilcoxon W gives p = {wx_p}"
                if wx_p
                else "enable Wilcoxon rank to cross-check without assuming normality"
            )
            text = (
                f"{text} Difference Shapiro-Wilk p = {context['shapiro_p']}; {wx_msg}."
            )
    return text
