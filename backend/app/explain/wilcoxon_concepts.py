from __future__ import annotations

from dataclasses import dataclass
from typing import Literal


@dataclass(frozen=True, slots=True)
class ConceptText:
    eli5: str
    eli5_alt: str
    plain: str
    bridge: str
    standard: str
    technical: str


def build_wilcoxon_concepts(scope: Literal["paired", "one_sample"]) -> dict[str, ConceptText]:
    is_p = scope == "paired"
    item_p = "pair's change" if is_p else "score's gap from the target"
    items_p = "changes" if is_p else "gaps from the target"
    zero_w = "zero" if is_p else "the target"
    null_w = "zero shift" if is_p else "median = test value"
    scale = "within-row differences" if is_p else "scores relative to test value"
    hl_d = "median Walsh average" if is_p else "median Walsh gap from test value"
    r_lbl = "Matched-Pairs Rank-Biserial r" if is_p else "Rank-Biserial r"
    t_lbl = "paired t-test" if is_p else "one-sample t-test"
    return {
        "option_wilcoxon": ConceptText(
            f"Line up {items_p} small to big instead of averaging. Fair with huge jumps.",
            f"Rank each {item_p} small to big without needing a hill shape. Stays fair.",
            f"Wilcoxon signed-rank is the order alternative to the {t_lbl}; resists skew.",
            f"Sorts {items_p} by size regardless of sign and sums positive ranks.",
            "{label} runs Wilcoxon signed-rank on " + f"{scale}{{wx_status}}; prefer if skewed.",
            "Wilcoxon drops zeros, ranks |d|, gives W+, p, HL, 95% CI, and r{wx_status}.",
        ),
        "wilcoxon_w": ConceptText(
            f"Add order spots above {zero_w}. A lopsided sum means most lean one way.",
            "Give bigger order points to larger shifts. Totals all points leaning upward.",
            f"Wilcoxon W sums ranks above {zero_w}; extreme sums show a steady lead.",
            "Rank points awarded to each non-zero shift: W+={wx_w} counts the upward side.",
            "{label}{v_par} is Wilcoxon W+, positive signed-rank sum (p = {wx_p}).",
            "{label}{v_par} equals sum(rank(|d|)[d > 0]) without zeros (p = {wx_p}).",
        ),
        "wilcoxon_p": ConceptText(
            "Flip plus and minus signs by luck to see if this lopsided order is real.",
            "Checks how often this order lead appears by accident. Tiny means real shift.",
            f"Wilcoxon p tells how often this rank balance occurs by luck around {zero_w}.",
            "Shuffling signs by coin toss gives {wx_p} for how surprising this balance is.",
            "{label}{v_par} is two-sided Wilcoxon p (W+ = {wx_w}, shift = {wx_hl}).",
            "{label}{v_par} is two-sided Wilcoxon p (" + f"{null_w}; W+={{wx_w}}, r={{wx_r}}).",
        ),
        "wilcoxon_hl": ConceptText(
            "Pair up shifts and pick the middle typical change. Calm under wild jumps.",
            "Finds the typical shift without letting one or two wild jumps pull it.",
            f"Hodges-Lehmann shift finds the typical change from pair averages of {items_p}.",
            f"Averages pairs of {items_p} and picks center ({{wx_hl}}); resists extremes.",
            "{label}{v_par} is the Hodges-Lehmann pseudomedian (" + f"{hl_d}), safe from skew.",
            "{label}{v_par} is exact Walsh Hodges-Lehmann over non-zero d{wx_ci_par}.",
        ),
        "wilcoxon_ci": ConceptText(
            "Two guardrails around the typical shift. If zero stays out, shift is real.",
            "A safe bracket around the typical shift. Narrow brackets show steady data.",
            "Shape-free 95% bracket for the shift; needs 6+ non-zero pairs.",
            "Rank guardrails{wx_ci_par} around {wx_hl}; missing zero backs a shift.",
            "{label}{wx_ci_par} is the 95% CI around shift {wx_hl} (needs m >= 6).",
            "{label}{wx_ci_par} inverts Wilcoxon signed-rank via Walsh order stats (needs m >= 6).",
        ),
        "wilcoxon_r": ConceptText(
            "Tug-of-war meter from minus one to plus one. Ends mean all lean one way.",
            "Balance bar from minus one to plus one; zero is even, ends are one-sided.",
            "Rank-Biserial r effect size (-1 to +1): 0.1 small, 0.3 med, 0.5+ large.",
            f"{r_lbl} ({{wx_r}}) shows net rank share favoring one side.",
            "{label}{v_par} is Rank-Biserial r = (2*W+/S) - 1 (0.1/0.3/0.5).",
            "{label}{v_par} is Kerby r = (W+ - W-) / (m(m+1)/2) over non-zero d (p={wx_p}).",
        ),
    }
