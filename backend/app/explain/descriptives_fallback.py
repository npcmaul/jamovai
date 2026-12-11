from __future__ import annotations

from dataclasses import dataclass

from app.schemas.explain import ExplainContextPayload, ExplanationDepth


@dataclass(frozen=True, slots=True)
class _Concept:
    eli5: str
    eli5_alt: str
    plain: str
    bridge: str
    standard: str
    technical: str


_QUARTILE = _Concept(
    eli5=(
        "Line the kids up by score and cut the line into four equal teams{v_par}. "
        "This number is the fence between two of those teams."
    ),
    eli5_alt=(
        "Think of slicing a pizza into four equal parts by score{v_par}. "
        "This marks one of the cut lines."
    ),
    plain=(
        "Sort the scores from low to high and split them into four equal parts{v_par}. "
        "This number marks one of the splits."
    ),
    bridge=(
        "Think of walking along the sorted scores and stopping a quarter or three quarters "
        "of the way{v_par}. The gap between these two stops shows where the middle half sits."
    ),
    standard=(
        "{label}{v_par} is a quartile of {var}: the first quartile has 25 percent of the "
        "observations below it and the third quartile has 75 percent below it."
    ),
    technical=(
        "{label}{v_par} uses linear-interpolation percentiles (type 7). Q3 minus Q1 is the IQR, "
        "the basis of Tukey fences at 1.5 IQR beyond the quartiles for flagging outliers."
    ),
)

_CONCEPTS: dict[str, _Concept] = {
    "n": _Concept(
        eli5=(
            "This counts how many kids are on the team{v_par}. "
            "More kids on the team means we can trust the team picture more."
        ),
        eli5_alt=(
            "Think of counting marbles in a jar{v_par}. "
            "It tells you how many scores went into the numbers next to it."
        ),
        plain=(
            "This is how many scores were counted for this group{v_par}. "
            "More scores give a steadier picture of the group."
        ),
        bridge=(
            "Think of this as the headcount behind {label}{v_par}. Every other number in the "
            "row is built from exactly these scores, so a tiny count means shakier numbers."
        ),
        standard=(
            "N is the number of valid, non-missing observations of {var} behind {label}{v_par}. "
            "Every other statistic in this row uses only these cases."
        ),
        technical=(
            "N{v_par} counts finite numeric observations of {var} after per-variable deletion of "
            "missing cells. It is the denominator of the mean, the divisor n minus 1 of the "
            "sample SD, and the square root of N shrinks the standard error."
        ),
    ),
    "missing": _Concept(
        eli5=(
            "This counts empty spots where a score should be{v_par}, like missing puzzle pieces. "
            "We skip those spots when we do the math."
        ),
        eli5_alt=(
            "Imagine empty seats in a classroom{v_par}. "
            "This counts the seats with nobody to ask, so they are left out."
        ),
        plain=(
            "This is how many blank or unreadable entries were skipped{v_par}. "
            "The other numbers use only the entries that were filled in."
        ),
        bridge=(
            "Think of missing as the pile of forms left blank{v_par}. They are ignored in every "
            "statistic of this row, so many blanks mean the summary rests on fewer people."
        ),
        standard=(
            "Missing is the number of rows with an empty or non-numeric value for {var} in this "
            "group{v_par}. These cases are dropped before every statistic is computed."
        ),
        technical=(
            "Missing{v_par} counts rows whose {var} cell is blank, a missing token, or not a "
            "finite number. Deletion is per variable and per group, so systematic missingness "
            "can bias the estimates."
        ),
    ),
    "mean": _Concept(
        eli5=(
            "If everyone shared their cookies equally, each kid would get the same amount{v_par}. "
            "That fair share is the average."
        ),
        eli5_alt=(
            "Picture piling up all the scores and dealing them out evenly{v_par}. "
            "Each person's even share is the average."
        ),
        plain=(
            "The average adds up all the scores and divides by how many there are{v_par}. "
            "It shows the typical level of the group."
        ),
        bridge=(
            "Think of the average as the balance point of a seesaw{v_par}: high and low scores "
            "pull on it until it sits level. One extreme score can drag it to one side."
        ),
        standard=(
            "The mean of {var}{v_par} is the sum of the valid observations divided by N. "
            "It is sensitive to extreme values, so compare it with the median."
        ),
        technical=(
            "The arithmetic mean{v_par} is the least-squares center of {var}: it minimizes the "
            "sum of squared deviations. A mean far from the median signals skew or outlier "
            "leverage."
        ),
    ),
    "median": _Concept(
        eli5=(
            "Line everybody up from smallest to biggest score and pick the kid in the exact "
            "middle{v_par}. Half the kids are below and half are above."
        ),
        eli5_alt=(
            "Think of kids standing in a line sorted by score{v_par}. "
            "The one in the middle shows what is typical, even if one kid is super tall."
        ),
        plain=(
            "This is the middle score when all scores are lined up from low to high{v_par}. "
            "Half the group scored lower and half scored higher."
        ),
        bridge=(
            "Imagine sorting every score and walking to the exact center{v_par}. Unlike the "
            "average, one giant or tiny score barely moves it, so it is a steadier typical value."
        ),
        standard=(
            "The median of {var}{v_par} is the 50th percentile: half of the observations fall at "
            "or below it. It resists outliers, so compare it with the mean to spot skew."
        ),
        technical=(
            "The median{v_par} is the 0.5 sample quantile (linear interpolation). Its breakdown "
            "point is 50 percent; a mean above the median suggests right skew and a mean below "
            "it suggests left skew."
        ),
    ),
    "sd": _Concept(
        eli5=(
            "This tells how far scores wander from the team's average{v_par}. A small number "
            "means everyone scored almost the same; a big one means scores are all over."
        ),
        eli5_alt=(
            "Picture darts on a board{v_par}. If they land close together the number is small; "
            "if darts fly everywhere the number is big."
        ),
        plain=(
            "This shows how spread out the scores are around the average{v_par}. "
            "A bigger number means scores differ more from one person to the next."
        ),
        bridge=(
            "Think of it as the typical distance between a score and the group average{v_par}. "
            "Two groups can share the same average while one is far more spread out."
        ),
        standard=(
            "The standard deviation of {var}{v_par} measures the typical distance of "
            "observations from the mean, using N minus 1. For bell-shaped data about two thirds "
            "of scores fall within one SD of the mean."
        ),
        technical=(
            "The sample SD{v_par} is the square root of the unbiased variance estimate (divisor "
            "N minus 1). Comparing SDs across groups previews homogeneity of variance, and SD "
            "over the square root of N gives the standard error of the mean."
        ),
    ),
    "se": _Concept(
        eli5=(
            "This tells how much the team's average might wobble if we asked a different bunch "
            "of kids{v_par}. A small wobble means the average is steady."
        ),
        eli5_alt=(
            "Imagine guessing the candies in a jar{v_par}. "
            "This says how far off your guess might be; smaller means a better guess."
        ),
        plain=(
            "This estimates how much the average could change if you collected the data "
            "again{v_par}. Smaller means the average is pinned down more tightly."
        ),
        bridge=(
            "Think of it as the wiggle room around the average{v_par}. It shrinks as you add "
            "more people, even when the scores themselves stay just as spread out."
        ),
        standard=(
            "The standard error of the mean for {var}{v_par} is SD divided by the square root "
            "of N. It quantifies the precision of the mean, not the spread of individual scores."
        ),
        technical=(
            "SE{v_par} equals s over the square root of n and is the SD of the sampling "
            "distribution of the mean. Halving it needs four times the sample, and it underlies "
            "the t-based 95 percent confidence interval."
        ),
    ),
    "min": _Concept(
        eli5=(
            "This is the smallest score anyone got{v_par}, like the shortest kid in the class "
            "standing against the wall."
        ),
        eli5_alt=(
            "Think of the lowest step on a staircase{v_par}. This is the smallest score in the "
            "group."
        ),
        plain="The lowest score in this group{v_par}. It marks the bottom edge of the scores.",
        bridge=(
            "The minimum is the floor of your scores{v_par}. Together with the maximum it frames "
            "the full range, but one odd score can stretch it a lot."
        ),
        standard=(
            "The minimum of {var}{v_par} is the smallest valid observation. Check it against "
            "plausible limits to catch typos or sensor errors."
        ),
        technical=(
            "The sample minimum{v_par} is the first order statistic and is maximally sensitive "
            "to outliers and entry errors; compare it with the lower Tukey fence Q1 minus 1.5 "
            "IQR."
        ),
    ),
    "max": _Concept(
        eli5=(
            "This is the biggest score anyone got{v_par}, like the tallest kid in the class "
            "standing against the wall."
        ),
        eli5_alt=(
            "Think of the top step on a staircase{v_par}. This is the biggest score in the group."
        ),
        plain="The highest score in this group{v_par}. It marks the top edge of the scores.",
        bridge=(
            "The maximum is the ceiling of your scores{v_par}. Together with the minimum it "
            "frames the full range, but one odd score can stretch it a lot."
        ),
        standard=(
            "The maximum of {var}{v_par} is the largest valid observation. Check it against "
            "plausible limits to catch typos or sensor errors."
        ),
        technical=(
            "The sample maximum{v_par} is the last order statistic and is maximally sensitive "
            "to outliers and entry errors; compare it with the upper Tukey fence Q3 plus 1.5 "
            "IQR."
        ),
    ),
    "quartile": _QUARTILE,
    "iqr": _Concept(
        eli5=(
            "Line the kids up by score. This shows how wide the middle half of the line is{v_par}. "
            "A wide number means the middle kids scored very differently."
        ),
        eli5_alt=(
            "Think of the middle section of a long train{v_par}. "
            "A long section means the scores in the middle are far apart."
        ),
        plain=(
            "This is the width of the span holding the middle half of the scores{v_par}. "
            "A larger number means the typical scores are more spread out."
        ),
        bridge=(
            "Think of fencing off the middle half of the sorted scores{v_par}. The fence width "
            "ignores the very top and bottom, so a few odd scores cannot stretch it."
        ),
        standard=(
            "The interquartile range of {var}{v_par} is Q3 minus Q1, the spread of the middle "
            "50 percent. It is a robust alternative to the standard deviation."
        ),
        technical=(
            "The IQR{v_par} is Q3 minus Q1 and has a 25 percent breakdown point. Tukey fences "
            "sit 1.5 IQR beyond the quartiles; for normal data IQR over 1.349 estimates the SD."
        ),
    ),
    "shapiro_w": _Concept(
        eli5=(
            "This asks how close the pile of scores is to a smooth hill{v_par}. "
            "Numbers right near 1 mean a very smooth hill."
        ),
        eli5_alt=(
            "Think of checking whether poured sand makes an even hill{v_par}. "
            "Numbers close to 1 mean a smooth, even pile."
        ),
        plain=(
            "This scores how closely the data matches a smooth bell shape, from 0 to 1{v_par}. "
            "Values close to 1 mean a good match; check the p column to see if it flags a mismatch."
        ),
        bridge=(
            "Think of grading how well your scores match a perfect bell shape on a 0-to-1 scale"
            "{v_par}. Scores near 1 match well, while lower scores warn of skew or odd bumps."
        ),
        standard=(
            "Shapiro-Wilk W{v_par} measures how closely {var} matches a normal curve on a 0-to-1 "
            "scale. Values near 1 fit normality well; read the p column (< .05) to test the "
            "departure."
        ),
        technical=(
            "Shapiro-Wilk W{v_par} is the squared correlation between ordered sample values and "
            "expected normal order statistics (max 1.0). Lower W indicates departure from "
            "normality, assessed formally via the accompanying p-value."
        ),
    ),
    "shapiro_p": _Concept(
        eli5=(
            "This asks whether the scores pile up like a smooth hill, with most kids in the "
            "middle{v_par}. A tiny number means the pile looks lopsided."
        ),
        eli5_alt=(
            "Think of pouring sand into a pile{v_par}. This checks whether it makes a smooth "
            "hill or lumps up on one side."
        ),
        plain=(
            "This checks whether the scores look like the familiar bell shape, with most in the "
            "middle{v_par}. A small value, below .05, says they do not."
        ),
        bridge=(
            "Think of laying your scores next to a perfect bell shape{v_par} and asking whether "
            "they match. A value below .05 means the match is poor, which matters most when "
            "you plan to run tests that expect bell-shaped data."
        ),
        standard=(
            "The Shapiro-Wilk p-value{v_par} tests whether {var} could come from a normal "
            "population. A p-value below .05 suggests a departure from normality; with few "
            "observations the test has little power."
        ),
        technical=(
            "The Shapiro-Wilk p-value{v_par} tests the null hypothesis of normality using W for "
            "3 to 5000 observations. It loses power at small n and flags trivial departures at "
            "large n, so pair it with a plot."
        ),
    ),
    "boxplot": _Concept(
        eli5=(
            "Each painted box holds the middle half of a team's scores. "
            "A tall box means scores spread wide; a short box means they are close together."
        ),
        eli5_alt=(
            "Think of a height chart on a doorway for each team. "
            "A tall stretched box means the scores jump from low to high."
        ),
        plain=(
            "This picture shows each group's middle score, the box holding the middle half, and "
            "any odd scores far away. Taller boxes mean more spread."
        ),
        bridge=(
            "Picture squeezing each group's scores into a compact box with a line at the halfway "
            "score. Lines reach out to the usual extremes and dots mark unusual scores worth "
            "checking."
        ),
        standard=(
            "The boxplot of {var} draws the median line, a box from the first to the third "
            "quartile, whiskers to the most extreme values within 1.5 IQR, and dots for outliers."
        ),
        technical=(
            "Tukey boxplot: the box spans Q1 to Q3, the center line is the median, whiskers reach "
            "the furthest observations inside Q1 minus 1.5 IQR and Q3 plus 1.5 IQR, and points "
            "beyond are flagged. Compare box heights across groups for unequal spread and the "
            "median-versus-mean marker for skew."
        ),
    ),
    "boxplot_median": _Concept(
        eli5=(
            "This thick line marks the kid standing in the exact middle of the line-up{v_par}. "
            "Half the scores sit above it and half below."
        ),
        eli5_alt=(
            "Think of the line that cuts a sandwich into two equal halves{v_par}. "
            "Half of the scores are on each side."
        ),
        plain=(
            "The thick line inside the box is the middle score{v_par}. "
            "Half the scores sit above it and half below."
        ),
        bridge=(
            "The thick line is the halfway score{v_par}. If it sits off-center inside its box, "
            "the scores bunch up more on one side."
        ),
        standard=(
            "The line inside the box marks the median of {var}{v_par}. A line closer to one end "
            "of the box indicates skew within the middle half of the data."
        ),
        technical=(
            "The center line is the sample median{v_par}. Its offset from the box center and its "
            "gap to the mean marker indicate skew and outlier pull."
        ),
    ),
    "split_by": _Concept(
        eli5=(
            "This lets you make a separate scoreboard for each team, "
            "so you can see every team on its own."
        ),
        eli5_alt=(
            "Think of sorting toys into bins by color. Each bin gets its own set of numbers."
        ),
        plain=(
            "Pick a column to see the same numbers for each group separately, "
            "like one row of results per team."
        ),
        bridge=(
            "Think of splitting a class into teams and keeping a scoreboard per team. "
            "Comparing the rows shows whether the groups differ before you run any test."
        ),
        standard=(
            "Split by repeats every statistic for each level of the chosen grouping variable"
            "{split_phrase}. Rows with a blank group value are left out."
        ),
        technical=(
            "Splitting stratifies the sample by the levels of the grouping variable (at most 20) "
            "and computes every statistic and normality test within each stratum, so a small "
            "group N can make SD and Shapiro-Wilk unavailable."
        ),
    ),
    "variables": _Concept(
        eli5=(
            "Here you pick which scores to look at, like choosing which game's scoreboard to "
            "read."
        ),
        eli5_alt=(
            "Think of choosing which toys to put on the table. "
            "Only the ones you pick get their numbers."
        ),
        plain=(
            "Choose which number columns to summarize. Each chosen column gets its own rows of "
            "results."
        ),
        bridge=(
            "Think of ticking the columns you care about. Every ticked column gets a full "
            "summary, so you can scan several measures at once."
        ),
        standard=(
            "Variables lists the numeric columns to summarize. Each selected variable gets one "
            "row per group with N, missing, and the chosen statistics."
        ),
        technical=(
            "Only numeric columns are eligible. Each variable is processed independently with "
            "per-variable deletion of missing values, so N can differ between variables."
        ),
    ),
}

_STAT_KEY_ALIASES: dict[str, str] = {
    "q1": "quartile",
    "q3": "quartile",
    "quartiles": "quartile",
    "minimum": "min",
    "maximum": "max",
    "shapiro_wilk": "shapiro_p",
}


def _fmt_value(value: str | int | float | bool | None, *, is_p_value: bool = False) -> str | None:
    if value is None or isinstance(value, bool) or isinstance(value, str):
        return None
    if isinstance(value, int):
        return str(value)
    if is_p_value and 0.0 < value < 0.001:
        return "less than 0.001"
    if 0.0 < abs(value) < 0.0001:
        return f"{value:.2e}"
    if abs(value) < 0.001:
        return f"{value:.4f}"
    if abs(value) < 0.1:
        return f"{value:.3f}"
    return f"{value:.2f}"


def _resolve_concept_key(target_id: str) -> str | None:
    parts = target_id.split(".")
    if len(parts) < 3 or parts[0] != "descriptives":
        return None
    kind = parts[1]
    leaf = parts[2]
    if kind == "plot":
        return "boxplot_median" if len(parts) > 3 and parts[3] == "median" else "boxplot"
    if kind == "shapiro":
        if leaf == "w":
            return "shapiro_w"
        if leaf == "p":
            return "shapiro_p"
        return None
    if kind == "control":
        return leaf if leaf in {"split_by", "variables"} else None
    if kind in {"stat", "option"}:
        key = _STAT_KEY_ALIASES.get(leaf, leaf)
        if kind == "option" and leaf == "boxplot":
            return "boxplot"
        return key if key in _CONCEPTS else None
    return None


def _generic_text(payload: ExplainContextPayload, depth: ExplanationDepth) -> str:
    analysis = payload.analysis
    assert analysis is not None
    label = payload.target.label
    var = analysis.dependent_var
    if depth == ExplanationDepth.ELI5:
        if payload.revision_step % 2 == 1:
            return (
                "Think of this spot like a signpost on a game board. "
                "Change any switch on the left and it updates right away."
            )
        return (
            "This spot is part of your score summary, like a scoreboard for your data. "
            "It updates right away when you change a switch."
        )
    if depth == ExplanationDepth.PLAIN:
        return (
            f"{label} belongs to your summary of {var}. "
            "Changing any setting on the left updates it right away."
        )
    if depth == ExplanationDepth.BRIDGE:
        return (
            f"Think of {label} as one label on the summary sheet for {var}. "
            "It helps you read the numbers beside it."
        )
    if depth == ExplanationDepth.TECHNICAL:
        return (
            f"{label} belongs to {payload.target.parent_component}, summarizing {var} from "
            f"{analysis.n_used} valid observations with per-variable deletion of missing cells."
        )
    return (
        f"{label} is part of the Descriptives summary of {var} "
        f"({analysis.n_used} valid observations)."
    )


def build_descriptives_fallback(payload: ExplainContextPayload, depth: ExplanationDepth) -> str:
    analysis = payload.analysis
    assert analysis is not None

    key = _resolve_concept_key(payload.target.id)
    if key is None:
        return _generic_text(payload, depth)

    concept = _CONCEPTS[key]
    value = _fmt_value(payload.target.value, is_p_value=key == "shapiro_p")
    context = {
        "label": payload.target.label,
        "var": analysis.dependent_var,
        "v_par": f" (here {value})" if value is not None else "",
        "split_phrase": f" ({analysis.grouping_var})" if analysis.grouping_var else "",
    }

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
    return template.format(**context)
