"""Context-aware progressive-depth local explainer reading ONLY ExplainContextPayload."""

from __future__ import annotations

from app.explain.anova_fallback import build_anova_fallback
from app.explain.cache import SEED_STATIC_CONCEPTS
from app.explain.chi_square_fallback import build_chi_square_fallback
from app.explain.correlation_fallback import build_correlation_fallback
from app.explain.descriptives_fallback import build_descriptives_fallback
from app.explain.one_sample_fallback import build_one_sample_fallback
from app.explain.paired_fallback import build_paired_fallback
from app.schemas.explain import ExplainContextPayload, ExplanationDepth


def _fmt_p(val: float | None) -> str:
    if val is None:
        return "not computed"
    if val < 0.001:
        return "less than 0.001"
    return f"{val:.3f}"


def _fmt_num(val: float | None, digits: int = 2) -> str:
    if val is None:
        return "not computed"
    return f"{val:.{digits}f}"


def resolve_explanation_depth(payload: ExplainContextPayload) -> ExplanationDepth:
    """Map (user_level, comprehension_tier, refinement_direction, revision_step) to depth 0..4.

    0 = True ELI5 (<= 45 words, kid-friendly analogy, zero statistical jargon)
    1 = Plain everyday (short plain intuition, zero dense jargon)
    2 = Guided plain bridge (everyday analogy + plain summaries, zero dense jargon)
    3 = Standard statistical (concise Jamovi interpretation with live numbers)
    4 = Deep technical (exact statistical mechanics, assumptions, and sensitivity notes)
    """
    tier = payload.comprehension_tier
    direction = payload.refinement_direction
    step = payload.revision_step

    if direction == "simpler":
        if tier == "confused":
            return ExplanationDepth.ELI5
        if tier == "partial":
            return ExplanationDepth.PLAIN
        return ExplanationDepth.BRIDGE

    if direction == "technical":
        if tier == "understand":
            return ExplanationDepth.TECHNICAL
        if tier == "partial":
            return ExplanationDepth.STANDARD
        return ExplanationDepth.BRIDGE

    if tier == "confused":
        return ExplanationDepth.ELI5 if step >= 2 else ExplanationDepth.PLAIN
    if tier == "partial":
        return ExplanationDepth.BRIDGE
    if tier == "understand":
        return ExplanationDepth.TECHNICAL
    if payload.user_level == "beginner":
        return ExplanationDepth.STANDARD
    return ExplanationDepth.TECHNICAL


def _is_alt_eli5(payload: ExplainContextPayload) -> bool:
    """Alternate between two vivid ELI5 analogies on odd vs even revision steps."""
    return payload.revision_step % 2 == 1


def _plain_averages_phrase(payload: ExplainContextPayload) -> str:
    if payload.analysis is None or len(payload.analysis.groups) < 2:
        return "the two groups"
    g1, g2 = payload.analysis.groups[0], payload.analysis.groups[1]
    return f"{g1.name} (about {round(g1.mean)}) and {g2.name} (about {round(g2.mean)})"


def _plain_spread_phrase(payload: ExplainContextPayload) -> str:
    if payload.analysis is None or len(payload.analysis.groups) < 2:
        return "one group spreads out much wider than the other"
    g1, g2 = payload.analysis.groups[0], payload.analysis.groups[1]
    wider, tighter = (g1, g2) if g1.sd >= g2.sd else (g2, g1)
    return f"{wider.name} scores bounce around much more widely than {tighter.name} scores"


def _format_groups_technical(payload: ExplainContextPayload) -> str:
    if payload.analysis is None or len(payload.analysis.groups) < 2:
        return ""
    g1, g2 = payload.analysis.groups[0], payload.analysis.groups[1]
    return (
        f"{g1.name} averages {g1.mean:.2f} with SD {g1.sd:.2f} (n equals {g1.n}), "
        f"while {g2.name} averages {g2.mean:.2f} with SD {g2.sd:.2f} (n equals {g2.n})"
    )


def _dataset_not_loaded_text(payload: ExplainContextPayload, depth: int) -> str:
    label = payload.target.label
    seed = SEED_STATIC_CONCEPTS.get(payload.target.id)

    if depth == 0:
        if _is_alt_eli5(payload):
            return (
                "Think of this spot like an empty toy basket waiting for your blocks. "
                "Pick or drop in a file on the left to fill it up."
            )
        return (
            "No numbers are loaded yet, like a scoreboard before the game starts. "
            "Pick or upload a file on the left to fill this in."
        )
    if depth == 1:
        return (
            "No dataset is loaded right now, so there are no live numbers to show here yet. "
            "Once you pick or upload a file on the left, this area updates right away."
        )
    if depth == 2:
        return (
            "The dataset has not been loaded yet, so live results cannot appear here yet. "
            "Think of this panel like a car dashboard before you turn the key—load a file on "
            "the left to compare two groups."
        )
    if depth == 4:
        return (
            f"No dataset is loaded yet, so {label} has no active estimates to evaluate. Once a "
            "two-group dataset is loaded, inspect Levene's homogeneity test and Shapiro-Wilk "
            "normality checks first to verify whether Student's or Welch's t-test is valid."
        )
    purpose = (
        seed
        if seed is not None
        else f"Once you load a dataset, {label} updates reactively for your selected variables."
    )
    return f"The dataset has not been loaded yet, so {label} cannot be displayed. {purpose}"


def _explain_student_option(payload: ExplainContextPayload, depth: int) -> str:
    analysis = payload.analysis
    assert analysis is not None
    diag = payload.diagnostics
    res = payload.results_summary
    violated = bool(diag and diag.equal_variance_violated)
    avgs = _plain_averages_phrase(payload)
    st_p = _fmt_p(res.student_p if res else None)
    w_p = _fmt_p(res.welch_p if res else None)
    lev_p = _fmt_p(diag.levene_p if diag else None)

    if depth == 0:
        if _is_alt_eli5(payload):
            return (
                f"Think of two teams playing basketball: {avgs}. This switch checks who really "
                "scored higher, as long as both teams play with similar steadiness."
            )
        return (
            f"This switch compares two groups, like {avgs}, as if both groups tossed beanbags "
            "into equally wide hoops."
        )
    if depth == 1:
        spread = _plain_spread_phrase(payload)
        extra = (
            f" Right now {spread}, so the second fair switch below fits better."
            if violated
            else " Right now both groups spread out similarly, so this classic switch is fair."
        )
        return (
            f"This checkbox runs the standard two-group average check on {analysis.dependent_var} "
            f"for {avgs}.{extra}"
        )
    if depth == 2:
        caveat = (
            f"Here {_plain_spread_phrase(payload)}, so think of Welch's option below as the safer "
            "ruler for your current scores."
            if violated
            else "Both groups have similar score spreads here, so this standard comparison fits."
        )
        return (
            f"Student's t compares the average {analysis.dependent_var} across {avgs} assuming "
            f"both groups have matching variability. {caveat}"
        )
    if depth == 4:
        return (
            f"Student's independent t-test pools both group variances into one standard error "
            f"(student_p equals {st_p}, df equals {_fmt_num(res.student_df if res else None, 0)}). "
            + (
                f"Because Levene's test failed at p equals {lev_p}, pooled standard errors can "
                f"distort Type I error; rely on Welch's row (p equals {w_p}) instead."
                if violated
                else f"With Levene's p equals {lev_p}, equal variance is plausible and Student's "
                "pooled estimator is maximally efficient."
            )
        )
    return (
        f"Student's t compares the mean {analysis.dependent_var} of {analysis.grouping_var} "
        f"groups assuming equal variances (currently p equals {st_p}). "
        + (
            f"Because Levene's test flagged unequal spreads at p equals {lev_p}, prefer Welch's "
            f"t-test (p equals {w_p})."
            if violated
            else f"Levene's p equals {lev_p}, so equal variances look plausible here."
        )
    )


def _explain_welch_option(payload: ExplainContextPayload, depth: int) -> str:
    analysis = payload.analysis
    assert analysis is not None
    res = payload.results_summary
    avgs = _plain_averages_phrase(payload)
    w_p = _fmt_p(res.welch_p if res else None)
    w_df = _fmt_num(res.welch_df if res else None, 2)

    if depth == 0:
        if _is_alt_eli5(payload):
            return (
                f"Imagine one steady team and one wild team tossing beanbags ({avgs}). "
                "This fair switch compares them without getting tricked by the wild bounces."
            )
        return (
            f"This fair switch compares {avgs} like a smart referee who keeps the game fair "
            "even when one team's scores jump around wildly."
        )
    if depth == 1:
        return (
            f"This switch checks if {avgs} have truly different averages without forcing "
            "both groups to have the same spread. It is the safest everyday default."
        )
    if depth == 2:
        spread = _plain_spread_phrase(payload)
        return (
            f"Think of Welch's test like giving a fair handicap when {spread}. "
            f"For {analysis.dependent_var}, it currently gives a chance score of {w_p}."
        )
    if depth == 4:
        return (
            f"Welch's t-test computes unpooled group variances and adjusts degrees of freedom via "
            f"the Welch-Satterthwaite equation (df equals {w_df}, p equals {w_p}), preserving "
            "nominal Type I error under heteroscedasticity."
        )
    return (
        f"Welch's t compares mean {analysis.dependent_var} across {analysis.grouping_var} "
        f"without assuming equal group variances, yielding p equals {w_p} and adjusted df equals "
        f"{w_df}."
    )


def _explain_student_result(payload: ExplainContextPayload, depth: int) -> str:
    analysis = payload.analysis
    assert analysis is not None
    diag = payload.diagnostics
    res = payload.results_summary
    st_p = _fmt_p(res.student_p if res else None)
    w_p = _fmt_p(res.welch_p if res else None)
    w_df = _fmt_num(res.welch_df if res else None, 2)
    lev_p = _fmt_p(diag.levene_p if diag else None)
    violated = bool(diag and diag.equal_variance_violated)
    avgs = _plain_averages_phrase(payload)
    groups_tech = _format_groups_technical(payload)

    if violated:
        if depth == 0:
            if _is_alt_eli5(payload):
                return (
                    f"Picture one team on a bouncy trampoline and one on solid ground ({avgs}). "
                    "This top row can fool you, so trust the fairer second row below instead."
                )
            return (
                "One team's scores bounce around wildly while the other stays steady, like "
                "racing on two different tracks. Trust the fairer second row below instead."
            )
        if depth == 1:
            return (
                f"Right now {_plain_spread_phrase(payload)}, so this classic row can mislead you. "
                f"Read Welch's row right below it ({w_p}), which stays fair when spreads differ."
            )
        if depth == 2:
            return (
                f"Comparing {avgs} with the classic test assumes both groups spread out alike. "
                f"Because {_plain_spread_phrase(payload)}, read Welch's row ({w_p})—values below "
                "0.05 mean a gap this big is unlikely by pure luck."
            )
        if depth == 4:
            return (
                f"Because Levene's test failed at p equals {lev_p} ({groups_tech}), Student's "
                f"pooled standard error is biased under unequal variances. Report Welch's t with "
                f"Welch-Satterthwaite df equals {w_df}, p equals {w_p}, and Cohen's d equals "
                f"{_fmt_num(res.cohens_d if res else None, 3)}."
            )
        return (
            f"Student's t shows p equals {st_p} for {analysis.dependent_var} across "
            f"{analysis.grouping_var}, but watch out because Levene's test failed at "
            f"p equals {lev_p} ({groups_tech}). Read Welch's row instead at p equals {w_p} "
            f"with df equals {w_df}, which stays accurate when variances differ."
        )

    if depth == 0:
        if _is_alt_eli5(payload):
            return (
                f"Imagine flipping a coin to see if {avgs} just got lucky. "
                "A tiny number here means the winner probably won for real, not by luck."
            )
        return (
            f"This checks if the score gap between {avgs} is real or just lucky guessing. "
            "Small numbers mean luck alone almost never makes this gap."
        )
    if depth == 1:
        return (
            f"This number checks whether the average {analysis.dependent_var} truly differs "
            f"between {avgs}. Values under 0.05 mean random luck rarely creates a gap this large."
        )
    if depth == 2:
        return (
            f"Think of this row like weighing a real pattern against background noise for {avgs}. "
            f"A result of {st_p} tells you how surprising this gap is if both groups were equal."
        )
    if depth == 4:
        d_str = _fmt_num(res.cohens_d if res else None, 3)
        return (
            f"With equal variances plausible, Student's t (p equals {st_p}, df equals "
            f"{_fmt_num(res.student_df if res else None, 0)}) uses the pooled standard error "
            f"efficiently. Pair it with Cohen's d equals {d_str} for practical magnitude."
        )
    return (
        f"Student's t yields p equals {st_p} on {analysis.dependent_var} by "
        f"{analysis.grouping_var} ({groups_tech})."
    )


def _explain_welch_result(payload: ExplainContextPayload, depth: int) -> str:
    analysis = payload.analysis
    assert analysis is not None
    diag = payload.diagnostics
    res = payload.results_summary
    w_t = _fmt_num(res.welch_t if res else None, 3)
    w_df = _fmt_num(res.welch_df if res else None, 2)
    w_p = _fmt_p(res.welch_p if res else None)
    avgs = _plain_averages_phrase(payload)
    groups_tech = _format_groups_technical(payload)

    if depth == 0:
        if _is_alt_eli5(payload):
            return (
                f"Think of a fair referee checking two teams ({avgs}) even when one team "
                "bounces around more. This small number says the winner did not win by luck."
            )
        return (
            f"This fair check compares {avgs} without needing matching spreads. "
            "Because the chance score is tiny, pure coin-flip luck rarely makes this gap."
        )
    if depth == 1:
        spread = _plain_spread_phrase(payload)
        return (
            f"This row checks whether {avgs} have genuinely different averages even when "
            f"{spread}. A value below 0.05 (here {w_p}) points to a real gap."
        )
    if depth == 2:
        return (
            f"Like adjusting a sports handicap for uneven teams, Welch's row trims its confidence "
            f"slightly when one group is more spread out. For {avgs}, it still finds {w_p}."
        )
    if depth == 4:
        return (
            f"Welch's t (t equals {w_t}, Welch-Satterthwaite df equals {w_df}, p equals {w_p}) "
            "preserves nominal Type I error under heteroscedasticity. Cross-check Shapiro-Wilk "
            f"(p min equals {_fmt_p(diag.shapiro_p_min if diag else None)}) for residual normality."
        )
    return (
        f"Welch's t reports t equals {w_t} with adjusted df equals {w_df} and p equals {w_p} "
        f"for {analysis.dependent_var} ({groups_tech})."
    )


def _explain_mann_whitney(payload: ExplainContextPayload, depth: int) -> str:
    a, diag, res = payload.analysis, payload.diagnostics, payload.results_summary
    assert a is not None
    avgs = _plain_averages_phrase(payload)
    g1 = a.group_order[0] if len(a.group_order) > 0 else "group 1"
    g2 = a.group_order[1] if len(a.group_order) > 1 else "group 2"
    tid = payload.target.id
    raw = "option" if tid == "ttest.option.mann_whitney" else tid.rsplit(".", 1)[-1]
    key = raw if raw in {"option", "u", "p", "hl_diff", "ci", "rank_biserial_r"} else (
        "rank_biserial_r" if "rank" in payload.target.label.lower() else "p"
    )
    u_s = _fmt_num(res.mann_whitney_u if res else None, 1)
    p_s = _fmt_p(res.mann_whitney_p if res else None)
    hl_s = _fmt_num(res.mann_whitney_hl_diff if res else None, 3)
    c_lo, c_hi = (res.mann_whitney_ci_low, res.mann_whitney_ci_high) if res else (None, None)
    ci_ok = c_lo is not None and c_hi is not None
    ci_s = f"[{c_lo:.2f}, {c_hi:.2f}]" if ci_ok else "unavailable (small N)"
    r_v = res.rank_biserial_r if res else None
    r_s = _fmt_num(r_v, 3)
    ar = abs(r_v) if r_v is not None else 0.0
    mag = "large" if ar >= 0.5 else "medium" if ar >= 0.3 else "small"
    norm_bad = bool(diag and diag.normality_violated)
    active = res is not None and res.mann_whitney_p is not None
    dep, grp, sh_p = a.dependent_var, a.grouping_var, _fmt_p(diag.shapiro_p_min if diag else None)
    opt_b = "safer when skewed." if norm_bad else "confirms gap without a bell curve."
    opt_s = (f" (U equals {u_s}, p equals {p_s})." if active else " (enable to run).") + (
        " Prefer it here." if norm_bad else ""
    )
    opt_t = (
        f"U equals {u_s}, p equals {p_s}, shift {hl_s}, Rank-Biserial r equals {r_s}."
        if active
        else "computes U, Hodges-Lehmann shift, 95% CI, and Rank-Biserial r."
    )
    ci_msgs = (
        f"Range {ci_s} marks plausible typical gaps between {avgs}.",
        f"Bracket {ci_s} frames the {hl_s} shift between {g1} and {g2}.",
        f"Distribution-free 95% CI is {ci_s} around shift {hl_s}.",
        f"95% CI is {ci_s} around {hl_s}, inverted from Mann-Whitney ranks.",
    ) if ci_ok else (
        f"Groups are too small for a 95% range around {hl_s}.",
        f"Too few pairs to bracket {hl_s} between {g1} and {g2}.",
        f"No 95% CI shown: sample too small around shift {hl_s}.",
        f"95% CI unavailable: too few pairs for 95% coverage (shift {hl_s}).",
    )
    tbl = {
        "option": (
            f"Line up cards low to high across {avgs}. Order picks the fair winner.",
            f"Rank every player first to last for {avgs} instead of adding scores.",
            f"Ranks {dep} low to high across {avgs}, staying fair when lopsided.",
            f"Sorts {avgs} into one leaderboard; {opt_b}",
            f"Mann-Whitney U compares {dep} ranks across {grp}{opt_s}",
            f"Ranks pooled scores across {grp} (Shapiro p equals {sh_p}); {opt_t}",
        ),
        "u": (
            f"Pair players from {avgs} head to head; counts how often one team wins.",
            f"Counts order wins between {avgs}; lopsided tallies show a clear lead.",
            f"This tally ({u_s}) counts how often one group outranks {avgs}.",
            f"Sorting {avgs} gives Mann-Whitney U equals {u_s} for rank separation.",
            f"Mann-Whitney U equals {u_s} (p equals {p_s}) across {g1} and {g2}.",
            f"U equals {u_s} (smaller of U1, U2 for {g1} vs {g2}), p equals {p_s}.",
        ),
        "p": (
            f"Shuffle spots in a hat for {avgs}; tiny numbers mean luck rarely wins.",
            f"Checks if the order lead between {avgs} is real; tiny beats luck.",
            f"Checks if rank gap on {dep} across {avgs} is luck (currently {p_s}).",
            f"Like shuffled rankings across {avgs}, {p_s} gauges the {dep} rank gap.",
            f"Mann-Whitney U gives p equals {p_s} (U equals {u_s}, shift {hl_s}).",
            f"Two-sided Mann-Whitney U gives p equals {p_s} (Shapiro p equals {sh_p}).",
        ),
        "hl_diff": (
            f"Compare every pair across {avgs}; picks the middle gap between them.",
            f"Shows the typical gap between pairs from {avgs}, ignoring extremes.",
            f"Shows typical middle gap ({hl_s}) across {avgs}, resisting extremes.",
            f"Pairing {g1} vs {g2} gives {hl_s} as the middle shift, safe from skew.",
            f"Hodges-Lehmann shift is {hl_s} ({g1} minus {g2}), robust under skew.",
            f"Hodges-Lehmann equals {hl_s}, median pairwise diff; 95% CI {ci_s}.",
        ),
        "ci": (
            f"Chalk guardrails around the typical gap for {avgs}; true shift sits inside.",
            f"Two guardrails framing the likely typical gap between {avgs}.",
            *ci_msgs,
        ),
        "rank_biserial_r": (
            f"Tug-of-war meter from minus one to plus one for {avgs}; ends dominate.",
            f"Win-rate ruler across {avgs}; near zero is even, near one is a sweep.",
            f"Measures rank win-rate gap for {avgs}: {r_s} shows a {mag} gap.",
            f"Rank-Biserial r ({r_s}) acts as a minus 1 to 1 scoreboard for {g1} vs {g2}.",
            f"Rank-Biserial r is {r_s} ({mag} effect, {g1} minus {g2}; p equals {p_s}).",
            f"Rank-Biserial r equals {r_s} ({mag}: 0.1, 0.3, 0.5) as 2 times U1 over "
            f"n1 times n2 minus 1.",
        ),
    }
    row = tbl[key]
    return row[0 if _is_alt_eli5(payload) else 1] if depth == 0 else row[depth + 1]


def _explain_levene(payload: ExplainContextPayload, depth: int) -> str:
    analysis = payload.analysis
    assert analysis is not None
    diag = payload.diagnostics
    res = payload.results_summary
    lev_p = _fmt_p(diag.levene_p if diag else None)
    violated = bool(diag and diag.equal_variance_violated)

    if depth == 0:
        if violated:
            if _is_alt_eli5(payload):
                return (
                    "Imagine tossing beanbags: one team's bags land everywhere while the other "
                    "lands in a tight pile. Because they differ, trust the fairer second row."
                )
            return (
                "This checks if both teams have equally wide score spreads. One team jumps "
                "around much wider here, so trust the fairer second row instead."
            )
        if _is_alt_eli5(payload):
            return (
                "Like two kids tossing beanbags into equally wide circles, both teams spread "
                "out the same way here, so the classic check stays fair."
            )
        return (
            "This checks if both groups spread out by a similar width. Both groups match well "
            "enough here for the classic comparison."
        )
    if depth == 1:
        verdict_plain = (
            "They do not match well here, so read the fairer second row instead of the classic row."
            if violated
            else "They spread out similarly here, so either test row works fine."
        )
        return (
            f"This check asks whether both {analysis.grouping_var} groups fan out by roughly the "
            f"same width around their averages. {verdict_plain}"
        )
    if depth == 2:
        verdict_bridge = (
            f"At {lev_p} (below 0.05), {_plain_spread_phrase(payload)}, which is why JamovAI "
            "flags Welch's row as the fairer choice."
            if violated
            else f"At {lev_p} (0.05 or above), both spreads look close enough to treat as equal."
        )
        return (
            "Imagine measuring how wide each group's scores fan out from low to high. "
            f"{verdict_bridge}"
        )
    if depth == 4:
        return (
            f"Classic mean-centered Levene's test gives p equals {lev_p}, "
            + (
                "rejecting homogeneity of variance and explaining why Welch-Satterthwaite df "
                f"drops to {_fmt_num(res.welch_df if res else None, 2)}."
                if violated
                else (
                    "supporting homogeneity of variance so Student's pooled standard error "
                    "stays valid."
                )
            )
        )
    verdict = (
        "is below 0.05, so equal variance is violated and you should use Welch's t"
        if violated
        else "is at least 0.05, so equal variances are plausible"
    )
    return f"Levene's test for {analysis.dependent_var} gives p equals {lev_p}, which {verdict}."


def _explain_shapiro(payload: ExplainContextPayload, depth: int) -> str:
    analysis = payload.analysis
    assert analysis is not None
    diag, res = payload.diagnostics, payload.results_summary
    sh_p = _fmt_p(diag.shapiro_p_min if diag else None)
    violated = bool(diag and diag.normality_violated)
    has_mw = bool(res and res.mann_whitney_p is not None)

    if depth == 0:
        if violated:
            if _is_alt_eli5(payload):
                return (
                    "Picture stacking toy blocks by score: your pile leans sharply to one side "
                    "instead of making a smooth hill, so a simple order check is safer."
                )
            return (
                "This checks if scores stack into a smooth hill. Your pile looks lopsided here, "
                "so a simpler order check is safer."
            )
        if _is_alt_eli5(payload):
            return (
                "Imagine stacking toy blocks by score: most land in the middle like a smooth "
                "hill, so comparing team averages works great here."
            )
        return (
            "This checks if scores form a smooth hill in the middle. Your scores look nicely "
            "balanced, so comparing averages is fine."
        )
    if depth == 1:
        verdict_plain = (
            "Your scores lean away from a bell shape, so double-check with a rank-based test."
            if violated
            else "Your scores look close enough to a bell shape for this average comparison."
        )
        return (
            f"This check looks at whether {analysis.dependent_var} scores pile up cleanly in the "
            f"middle like a bell. {verdict_plain}"
        )
    if depth == 2:
        verdict_bridge = (
            f"Here the lowest value is {sh_p} (below 0.05), signaling noticeable skew."
            if violated
            else (
                f"Here the lowest value is {sh_p} (0.05 or higher), so the bell-shape "
                "assumption holds."
            )
        )
        return (
            "Think of this as a quick shape check on each group's scores after lining up their "
            f"centers. {verdict_bridge}"
        )
    if depth == 4:
        verdict = (
            (
                f"suggests non-normality; active Mann-Whitney U reports U equals "
                f"{_fmt_num(res.mann_whitney_u if res else None, 1)} and p equals "
                f"{_fmt_p(res.mann_whitney_p if res else None)}"
                if has_mw
                else "suggests a departure from normality; verify with Mann-Whitney U"
            )
            if violated
            else "indicates residual and within-group normality are plausible"
        )
        return (
            f"The minimum Shapiro-Wilk p-value across pooled residuals and groups is {sh_p}, "
            f"which {verdict}. Note that two-sample t-tests also retain robustness to mild skew "
            f"at n equals {analysis.n_used}."
        )
    verdict = (
        (
            f"is below 0.05, suggesting non-normality; active Mann-Whitney U gives "
            f"p equals {_fmt_p(res.mann_whitney_p if res else None)}"
            if has_mw
            else "is below 0.05, suggesting a departure from normality so consider Mann-Whitney U"
        )
        if violated
        else "is at least 0.05, suggesting normality is plausible for this t-test"
    )
    return (
        f"The Shapiro-Wilk test for {analysis.dependent_var} shows minimum p equals {sh_p}, "
        f"which {verdict}."
    )


def _explain_cohens_d(payload: ExplainContextPayload, depth: int) -> str:
    analysis = payload.analysis
    assert analysis is not None
    res = payload.results_summary
    d_val = res.cohens_d if res else None
    d_str = _fmt_num(d_val, 3)
    d_abs = _fmt_num(abs(d_val), 2) if d_val is not None else "not computed"
    mag = (
        "large"
        if d_val is not None and abs(d_val) >= 0.8
        else "medium"
        if d_val is not None and abs(d_val) >= 0.5
        else "small"
    )

    if depth == 0:
        if _is_alt_eli5(payload):
            return (
                f"Think of a ruler measuring how far apart two towers stand. "
                f"Here {d_abs} shows a {mag} real-world gap you can actually notice."
            )
        return (
            f"This tells you how big the difference feels in real life, like comparing two "
            f"shoe sizes. Here {d_abs} is a {mag} everyday gap."
        )
    if depth == 1:
        return (
            f"While a chance check asks if a gap is real, this number tells you how big the gap "
            f"actually is for {analysis.dependent_var}. Around {d_abs} is a {mag} difference."
        )
    if depth == 2:
        return (
            f"Think of this number as a universal ruler that lets you compare gap sizes across "
            f"different exams or studies. Here {d_abs} points to a {mag} practical difference."
        )
    if depth == 4:
        return (
            f"Cohen's d equals {d_str} ({mag} standardized effect using pooled SD). When group "
            "variances differ sharply, check Hedges' g or Glass's delta as a sensitivity check."
        )
    return (
        f"Cohen's d is {d_str} for {analysis.dependent_var} across {analysis.grouping_var}, "
        f"indicating a {mag} standardized mean difference."
    )


def _explain_boxplot(payload: ExplainContextPayload, depth: int) -> str:
    analysis = payload.analysis
    assert analysis is not None
    diag = payload.diagnostics
    avgs = _plain_averages_phrase(payload)
    groups_tech = _format_groups_technical(payload)

    if depth == 0:
        if _is_alt_eli5(payload):
            return (
                f"Think of a height chart on a doorway for {avgs}. "
                "A taller stretched box means that team's scores jump from very low to very high."
            )
        return (
            f"Each painted box holds the middle half of a team's scores ({avgs}). "
            "A taller box means scores spread out much wider."
        )
    if depth == 1:
        return (
            f"This picture draws the middle and stretch of {analysis.dependent_var} for {avgs}. "
            f"The thick line marks the middle score, and here {_plain_spread_phrase(payload)}."
        )
    if depth == 2:
        return (
            f"Like stacking each group's scores into a compact box, the thick center line shows "
            f"the halfway score and the lines reach the outer scores. Notice how "
            f"{_plain_spread_phrase(payload)}."
        )
    if depth == 4:
        return (
            f"Comparing interquartile box heights directly visualizes the variance gap "
            f"({groups_tech}) captured by Levene's p equals "
            f"{_fmt_p(diag.levene_p if diag else None)}. Watch separation between the median "
            "line and mean diamond for skewness or outlier pull."
        )
    return (
        f"For {analysis.dependent_var}, the boxplot compares {groups_tech}. "
        "Notice how the taller box reflects wider spread and drives Levene's homogeneity test."
    )


def _explain_dataset_or_syntax(payload: ExplainContextPayload, depth: int) -> str:
    analysis = payload.analysis
    assert analysis is not None
    target_id = payload.target.id
    label = payload.target.label

    if target_id.startswith("dataset."):
        if depth == 0:
            if _is_alt_eli5(payload):
                return (
                    "This column is one drawer of numbers inside your table, and every person's "
                    "private row stays safely locked on your computer."
                )
            return (
                "This column is one ingredient in your table. Your private rows always stay "
                "right here on your own computer."
            )
        if depth == 1:
            return (
                f"{label} shows one column from your loaded table. JamovAI only reads overall "
                "group summaries, never individual rows."
            )
        if depth == 2:
            return (
                f"{label} is part of your local data preview. You can pick numeric columns as "
                "outcomes and two-level columns as groups while raw rows stay local."
            )
        if depth == 4:
            return (
                f"{label} represents a dataset schema field used locally for {analysis.n_used} "
                "complete cases. Outbound explanations transmit only aggregate statistics via "
                "strict schema validation, excluding per-row values."
            )
        return (
            f"{label} is a column in the active dataset ({analysis.n_used} usable rows). "
            "Raw individual observations never leave this machine."
        )

    if depth == 0:
        if _is_alt_eli5(payload):
            return (
                "Think of this box like a baking recipe card showing the exact computer steps "
                "used to cook up your numbers."
            )
        return (
            "This box shows the exact computer recipe behind your tables so you can rerun "
            "the same steps anytime."
        )
    if depth == 1:
        return (
            "The code drawer prints the exact Python steps matching your current checkboxes. "
            "You can copy it to repeat the same check outside this app."
        )
    dep, grp = analysis.dependent_var, analysis.grouping_var
    scope_by = f"{dep} split by {grp}" if grp else dep
    corr_scope = ", ".join(analysis.group_order) if analysis.group_order else dep
    syntax_meta: dict[str, tuple[str, str, str, str]] = {
        "descriptives": (
            "Descriptives summary", f"summarizing {scope_by}", scope_by,
            "per-variable deletion, sample SD, quantiles, Shapiro-Wilk, and Tukey summaries",
        ),
        "one_way_anova": (
            "One-Way ANOVA", f"comparing {dep} across {grp}", f"{dep} by {grp}",
            "Fisher's F, Welch's F, Levene's test, Shapiro-Wilk checks, and post-hoc tests",
        ),
        "paired_ttest": (
            "Paired Samples t-test", f"comparing {dep} vs {grp}", f"{dep} vs {grp}",
            "row-wise differences, paired t ratio (n - 1 df), 95% CI, and Cohen's d_z",
        ),
        "one_sample_ttest": (
            "One-Sample t-test", f"testing {dep}", dep,
            "complete-case filtering, Student's t (n - 1 df), 95% CI, and Cohen's d",
        ),
        "correlation_matrix": (
            "Correlation Matrix", f"correlating {corr_scope}", corr_scope,
            "pairwise deletion, Pearson's r with Fisher-z 95% CI, Spearman's rho, and tau-b",
        ),
        "chi_square": (
            "Contingency Tables chi-square test",
            f"cross-tabulating {dep} by {grp}",
            f"{dep} by {grp}",
            "Pearson chi-square, continuity correction, likelihood ratio G, Fisher's exact, and V",
        ),
        "independent_ttest": (
            "Independent Samples t-test", f"comparing {dep} across {grp}", f"{dep} by {grp}",
            "listwise deletion, mean-centered Levene, Welch-Satterthwaite df, Cohen's d"
            + (", and Mann-Whitney U" if "mann_whitney" in analysis.options_enabled else ""),
        ),
    }
    title, bridge_action, tech_scope, tech_details = syntax_meta.get(
        analysis.test_id, syntax_meta["independent_ttest"]
    )
    if depth == ExplanationDepth.BRIDGE:
        return (
            f"Think of this code panel as a reproducible recipe for {bridge_action}. "
            "Toggling checkboxes updates the script automatically."
        )
    if depth == ExplanationDepth.TECHNICAL:
        return (
            f"This generated SciPy and NumPy script mirrors your active {title} options "
            f"for {tech_scope}, including {tech_details}."
        )
    return (
        f"This Python preview reproduces the active {title} for {tech_scope} "
        "using SciPy and NumPy."
    )


def _explain_descriptives(payload: ExplainContextPayload, depth: int) -> str:
    analysis = payload.analysis
    assert analysis is not None
    avgs = _plain_averages_phrase(payload)
    groups_tech = _format_groups_technical(payload)

    if depth == 0:
        if _is_alt_eli5(payload):
            return (
                f"Think of player trading cards for {avgs} showing each team's typical score "
                "and how steady they are."
            )
        return f"This table shows quick snapshots for {avgs}, like typical score and spread."
    if depth == 1:
        return (
            f"These numbers summarize {analysis.dependent_var} for {avgs}—how high each group "
            "scored on average and how tightly scores cluster."
        )
    if depth == 2:
        return (
            f"Think of Group Descriptives as the quick player stats for {avgs} before running "
            f"the formal comparison; notice that {_plain_spread_phrase(payload)}."
        )
    if depth == 4:
        return (
            f"Group Descriptives report sample size, mean, median, SD, and SE for each level "
            f"({groups_tech}). Contrasting group SDs previews Levene's homogeneity result, while "
            "mean-median gaps preview skewness."
        )
    return (
        f"Group Descriptives summarize {analysis.dependent_var} across {analysis.grouping_var}: "
        f"{groups_tech}."
    )


def _explain_generic_ui_text(payload: ExplainContextPayload, depth: int) -> str:
    analysis = payload.analysis
    assert analysis is not None
    diag = payload.diagnostics
    res = payload.results_summary
    label = payload.target.label
    label_low = label.lower()
    avgs = _plain_averages_phrase(payload)

    if "welch" in label_low:
        return _explain_welch_result(payload, depth)
    if any(k in label_low for k in ("mann-whitney", "rank-biserial", "hodges-lehmann")):
        return _explain_mann_whitney(payload, depth)
    if "levene" in label_low or "homogeneity" in label_low or "variance" in label_low:
        return _explain_levene(payload, depth)
    if "shapiro" in label_low or "normality" in label_low:
        return _explain_shapiro(payload, depth)
    if "cohen" in label_low or "effect size" in label_low:
        return _explain_cohens_d(payload, depth)
    if "boxplot" in label_low or "median" in label_low or "iqr" in label_low:
        return _explain_boxplot(payload, depth)
    if "descriptive" in label_low:
        return _explain_descriptives(payload, depth)
    if "syntax" in label_low or "python" in label_low:
        return _explain_dataset_or_syntax(payload, depth)
    if label_low in {"sd", "standard deviation"} and depth <= 2:
        if depth == 0 and _is_alt_eli5(payload):
            return (
                f"Think of how tightly arrows cluster on a target for {avgs}. "
                "A bigger number means scores bounce farther apart."
            )
        return (
            f"This column shows how widely scores spread out around the average for {avgs}. "
            "A larger number means the scores bounce around more."
        )
    if label_low in {"df", "degrees of freedom"} and depth <= 2:
        if depth == 0 and _is_alt_eli5(payload):
            return (
                "Think of puzzle pieces helping you see the picture clearly. "
                "More players in each team give you a steadier picture."
            )
        return (
            "This number reflects how much score information goes into the comparison. "
            "More people in each group gives a steadier check."
        )

    if depth == 0:
        if _is_alt_eli5(payload):
            return (
                f"Think of this spot like a signpost on a game board comparing {avgs}. "
                "Flip any switch on the left and it updates right away."
            )
        return (
            f"This spot helps organize your live comparison of {avgs}. "
            "It updates right away whenever you change a file or switch."
        )
    if depth == 1:
        return (
            f"{label} belongs to your live comparison of {analysis.dependent_var} between "
            f"{avgs}. Changing any setting on the left updates this readout right away."
        )
    if depth == 2:
        return (
            f"Think of {label} as one label inside your {payload.target.parent_component} panel, "
            f"helping organize the comparison of {analysis.dependent_var} across {avgs}."
        )
    if depth == 4:
        return (
            f"{label} belongs to {payload.target.parent_component} for the active "
            f"{analysis.dependent_var} by {analysis.grouping_var} model (n equals "
            f"{analysis.n_used}). Cross-check active diagnostics at Levene's p equals "
            f"{_fmt_p(diag.levene_p if diag else None)} and Welch's p equals "
            f"{_fmt_p(res.welch_p if res else None)}."
        )
    return (
        f"{label} reflects the active Independent Samples t-test of "
        f"{analysis.dependent_var} by {analysis.grouping_var} ({analysis.n_used} observations; "
        f"{_format_groups_technical(payload)})."
    )


def build_context_aware_fallback(payload: ExplainContextPayload) -> str:
    """Generate a grounded, progressive spoken explanation using ONLY ExplainContextPayload."""
    depth = resolve_explanation_depth(payload)
    if not payload.dataset_loaded or payload.analysis is None:
        return _dataset_not_loaded_text(payload, depth)

    target_id = payload.target.id

    if target_id.startswith("dataset.") or target_id.startswith("syntax."):
        return _explain_dataset_or_syntax(payload, depth)

    if payload.analysis.test_id == "descriptives":
        return build_descriptives_fallback(payload, depth)

    if payload.analysis.test_id == "one_way_anova":
        return build_anova_fallback(payload, depth)

    if payload.analysis.test_id == "paired_ttest":
        return build_paired_fallback(payload, depth)

    if payload.analysis.test_id == "one_sample_ttest":
        return build_one_sample_fallback(payload, depth)

    if payload.analysis.test_id == "correlation_matrix":
        return build_correlation_fallback(payload, depth)

    if payload.analysis.test_id == "chi_square":
        return build_chi_square_fallback(payload, depth)

    if target_id == "ttest.option.student_t":
        return _explain_student_option(payload, depth)
    if target_id == "ttest.option.welch_t":
        return _explain_welch_option(payload, depth)
    if target_id == "ttest.option.mann_whitney":
        return _explain_mann_whitney(payload, depth)
    if target_id == "ttest.option.levene" or "levene" in target_id:
        return _explain_levene(payload, depth)
    if target_id == "ttest.option.shapiro_wilk" or "shapiro" in target_id:
        return _explain_shapiro(payload, depth)
    if target_id == "ttest.option.cohens_d" or "cohens_d" in target_id:
        return _explain_cohens_d(payload, depth)
    if target_id == "ttest.option.boxplot" or "boxplot" in target_id:
        return _explain_boxplot(payload, depth)

    if target_id.startswith("ttest.results.student."):
        return _explain_student_result(payload, depth)
    if target_id.startswith("ttest.results.welch."):
        return _explain_welch_result(payload, depth)
    if target_id.startswith("ttest.results.mann_whitney."):
        return _explain_mann_whitney(payload, depth)
    if target_id.startswith("ttest.results.descriptives."):
        return _explain_descriptives(payload, depth)

    return _explain_generic_ui_text(payload, depth)
