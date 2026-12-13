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


_METHODS = {"pearson", "spearman", "kendall"}
_M_LABELS = {"pearson": "Pearson's r", "spearman": "Spearman's rho", "kendall": "Kendall's tau-b"}
_CONCEPTS: dict[str, _Concept] = {
    "pearson": _Concept(
        "Think of walking a dog on a short leash. Both speed up together in a neat straight line.",
        "Picture two kids climbing a slide ladder together, moving up rung by rung at once.",
        "This straight-line score from -1 to +1 shows if two lists move together or opposite.",
        "Think of fitting a straight line through points: near +1 they climb tightly together.",
        "{label} measures the strength and direction of linear association from -1 to +1.",
        "Pearson's r divides pairwise covariance by sample SD products (ddof=1) for linear fit.",
    ),
    "spearman": _Concept(
        "Imagine lining up runners from first to last in two races to see if the order matches.",
        "Think of stacking books from tallest to shortest on two shelves in the same order.",
        "This rank-order score checks if higher values on one list match higher values on another.",
        "Think of turning raw scores into race places from first to last and comparing ranks.",
        "{label} measures monotonic association by correlating average-tied column ranks.",
        "Spearman's rho applies Pearson's formula to pairwise average ranks, resisting outliers.",
    ),
    "kendall": _Concept(
        "Picture picking two friends and checking who ran faster in both games to count matches.",
        "Think of comparing every toy duo in two contests and counting how often both lists agree.",
        "This pair-agreement score checks whether pairs keep the same order across both columns.",
        "Think of polling every duo: pairs keeping the same order push the score up cleanly.",
        "{label} quantifies rank concordance across pairs while adjusting for tied values.",
        "Kendall's tau-b scales (concordant - discordant) pairs by tie-adjusted pair totals.",
    ),
    "p": _Concept(
        "Think of shuffling cards for fun to see how often luck alone draws a match this tight.",
        "Imagine tossing coins to guess if two lists move together; tiny numbers mean rare luck.",
        "This surprise score shows how often a link this strong appears if no real link exists.",
        "Think of a surprise meter for random luck: very small values mean rare coincidence.",
        "{label} is the two-sided p-value testing zero association; below .05 is significant.",
        "Two-tailed probability under H0: association = 0 via t(n - 2) or tau-b variance.",
    ),
    "flag": _Concept(
        "Picture sticking gold stars beside matches too clear to be a lucky accident.",
        "Think of bright star stickers marking pairs that stand out far beyond plain guesswork.",
        "Stars give a quick tag beside stronger matches so you can scan large tables easily.",
        "Think of one to three star stickers marking stricter surprise thresholds at a glance.",
        "{label} marks estimates with *, **, or *** when two-sided p < .05, .01, or .001.",
        "Stars mark p < .05 (*), .01 (**), .001 (***) without multiple-testing correction.",
    ),
    "n": _Concept(
        "This counts how many people wrote down both answers in a pair for this team check.",
        "Think of counting kids who brought both a hat and gloves so both match together.",
        "This count shows how many rows had usable numbers for both variables in the pair.",
        "Think of pairwise attendance: only rows with both scores join that pair's calculation.",
        "{label} reports the pairwise complete count used for that pair without listwise drops.",
        "Pairwise deletion keeps every row where both (X, Y) values are finite numbers.",
    ),
    "ci": _Concept(
        "Think of drawing a chalk box around your best guess to show where the true link lives.",
        "Picture a safe fence around a target showing the likely zone for the real match strength.",
        "These two numbers bracket a plausible range for the true straight-line strength.",
        "Think of a precision bracket: tighter bounds mean steadier certainty from larger counts.",
        "{label} gives the 95% confidence interval for Pearson's r in the population.",
        "Fisher-z arctanh(r) +/- 1.96/sqrt(n - 3) back-transformed via tanh (n>=4, |r|<1).",
    ),
    "heatmap": _Concept(
        "Think of a color quilt where bold tiles shout strong matches and pale tiles whisper zero.",
        "Picture painted blocks where blue climbs together and deep indigo moves opposite ways.",
        "This color map shades positive links blue, negative deep indigo, and near zero white.",
        "Think of a visual shortcut: bold colors spotlight strong pairs before reading decimals.",
        "{label} draws a lower-triangle diverging scale from Deep Indigo (-1) to Cerulean (+1).",
        "SVG palette maps |r| linearly across Pearson, Spearman, or Kendall priority.",
    ),
    "cell": _Concept(
        "This colored square badges one pair: blue climbs together, deep indigo goes opposite.",
        "Think of one quilt tile: bold color means a tight link, pale or gray means weak.",
        "This tile shows one pair at a glance: bold tint means strong link, gray means NA.",
        "Think of zooming into one quilt square: its shade mirrors the exact row in the table.",
        "{label} visualizes the active pairwise estimate on the diverging Citrus color scale.",
        "SVG tile encodes one lower-triangle pair via RGB |r| blending and luminance ink.",
    ),
}
_GENERIC = _Concept(
    "Think of checking which puzzle pieces rise or fall together side by side.",
    "This panel helps check how number lists move together; flip switches anytime.",
    "This item belongs to your correlation grid, which checks how numeric pairs move together.",
    "Think of {label} as part of your live pairwise grid updated by checkboxes on the left.",
    "{label} belongs to the active Correlation Matrix analysis across numeric variables.",
    "{label} reflects the active Correlation Matrix model using pairwise complete cases.",
)
_ALIASES = {"report_significance": "p", "flag_significant": "flag", "report_n": "n"}
_METHODS = {"pearson", "spearman", "kendall"}
_OPT_DIRECT = _METHODS | {"ci", "heatmap"}
_DEPTH_ATTR = {2: "bridge", 3: "standard", 4: "technical"}


def _resolve_key(target_id: str) -> str | None:
    parts = target_id.split(".")
    if len(parts) == 3 and parts[0] == "correlation":
        if parts[1] == "option":
            return parts[2] if parts[2] in _OPT_DIRECT else _ALIASES.get(parts[2])
        if parts[1] == "results":
            return parts[2] if parts[2] in (_METHODS | {"ci", "n"}) else None
        if parts[1] == "plot" and parts[2] in {"heatmap", "cell"}:
            return parts[2]
    if len(parts) == 4 and parts[:2] == ["correlation", "results"] and parts[3] == "p":
        return "p" if parts[2] in _METHODS else None
    return None


def _fmt_signed(val: float | None) -> str | None:
    if val is None:
        return None
    txt = f"{0.0 if val == 0.0 else val:.3f}"
    return txt[1:] if txt.startswith("-") and all(c in "-0." for c in txt) else txt


def _tile_tint(est: float | None) -> str:
    if est is None:
        return "a gray NA tile (too few complete pairs or a constant variable)"
    if abs(est) < 0.1:
        return "a near-white tile near zero"
    return "a Cerulean blue tile (positive)" if est > 0 else "a Deep Indigo tile (negative)"


def build_correlation_fallback(payload: ExplainContextPayload, depth: ExplanationDepth) -> str:
    analysis = payload.analysis
    assert analysis is not None
    key = _resolve_key(payload.target.id)
    concept = _CONCEPTS.get(key, _GENERIC) if key is not None else _GENERIC
    if depth == ExplanationDepth.ELI5:
        return concept.eli5_alt if payload.revision_step % 2 == 1 else concept.eli5
    var_x, var_y = analysis.dependent_var, analysis.grouping_var
    base = getattr(concept, _DEPTH_ATTR.get(int(depth), "plain")).format(label=payload.target.label)
    if depth in {ExplanationDepth.PLAIN, ExplanationDepth.BRIDGE}:
        if var_y:
            return f"{base} Here you are checking {var_x} alongside {var_y}."
        return f"{base} Right now you are checking {len(analysis.group_order)} numeric columns."
    res = payload.results_summary
    is_tech = depth == ExplanationDepth.TECHNICAL
    if var_y:
        method = _M_LABELS.get((res.corr_method if res else None) or "", "Correlation")
        est = res.corr_estimate if res else None
        est_d = _fmt_signed(est) or "not available (too few complete pairs or constant column)"
        pv = res.corr_p if res else None
        p_d = "not available" if pv is None else ("less than 0.001" if pv < 0.001 else f"{pv:.3f}")
        n_d = str(res.corr_pair_n) if res and res.corr_pair_n is not None else "not available"
        lo = _fmt_signed(res.corr_ci_low if res else None)
        hi = _fmt_signed(res.corr_ci_high if res else None)
        ci_na = " 95% CI is not available (Fisher-z requires n >= 4 and |r| < 1)."
        ci = f" 95% CI is [{lo}, {hi}]." if lo and hi else (ci_na if key == "ci" else "")
        tint = f" It shows {_tile_tint(est)}." if key == "cell" else ""
        if is_tech:
            return (
                f"{base} For ({var_x}, {var_y}), {method} = {est_d} "
                f"(p = {p_d}, pairwise n = {n_d}).{ci}{tint} Association does not prove causation."
            )
        return (
            f"{base} For {var_x} and {var_y}, {method} is {est_d} "
            f"(p = {p_d}, N = {n_d}).{ci}{tint} Correlation does not prove causation."
        )
    pair_cnt = res.corr_pair_count if res and res.corr_pair_count is not None else 0
    sig_cnt = res.corr_sig_count if res and res.corr_sig_count is not None else 0
    best_r = _fmt_signed(res.corr_strongest_r if res else None)
    best_pair = res.corr_strongest_pair if res else None
    best = f" Strongest pair: {best_pair} ({best_r})." if best_pair and best_r else ""
    summary = (
        f"{len(analysis.group_order)} variables, {pair_cnt} pairs, "
        f"{sig_cnt} significant at p < .05.{best}"
    )
    tail = " Inference remains associative." if is_tech else ""
    return f"{base} Active matrix: {summary}{tail}"
