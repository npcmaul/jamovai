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


_TEST_KEYS = {"pearson", "continuity_correction", "likelihood_ratio", "fisher_exact"}
_METRICS = {"observed", "expected", "row_percent", "col_percent", "total_percent", "total"}
_OPT_MAP = {
    "chi_squared": "pearson", "continuity_correction": "continuity_correction",
    "likelihood_ratio": "likelihood_ratio", "fisher_exact": "fisher_exact",
    "phi_cramers_v": "phi_cramers_v", "contingency_coefficient": "contingency_coefficient",
    "expected_counts": "expected", "row_percentages": "row_percent",
    "col_percentages": "col_percent", "total_percentages": "total_percent",
    "bar_plot": "barplot", "bar_plot_mode": "barplot", "bar_plot_layout": "barplot",
}
_NOMINAL = {"phi": "phi_cramers_v", "cramers_v": "phi_cramers_v",
            "contingency_coefficient": "contingency_coefficient"}
_DEPTH_ATTR = {2: "bridge", 3: "standard", 4: "technical"}
_COCHRAN_SENSITIVE = _TEST_KEYS | {"cochran", "expected", "df", "p"}
_TITLES = {
    "pearson": "Pearson chi-square", "continuity_correction": "Continuity correction",
    "likelihood_ratio": "Likelihood ratio G", "fisher_exact": "Fisher's exact test",
}
_GENERIC = _Concept(
    "Think of sorting toy labels into boxes to see if two choices go hand in hand.",
    "Picture checking which sticker choices group together inside your counting grid.",
    "This item belongs to your Contingency Tables grid comparing two categorical lists.",
    "Think of {label} as part of your live category grid updated on the left.",
    "{label} belongs to the active Contingency Tables chi-square analysis.",
    "{label} reflects the active two-way contingency table across categorical columns.",
)
_CONCEPTS: dict[str, _Concept] = {
    "pearson": _Concept(
        "Think of sorting red and blue marbles into jars to see if colors pick favorites.",
        "Picture checking whether kids picking pizza also pick juice more than luck.",
        "This classic test checks whether two category labels appear unrelated or linked.",
        "Think of {label} as measuring how far actual bucket counts drift from even.",
        "{label} compares observed cell counts against expected counts under independence.",
        "Pearson chi-square sums (O - E)^2 / E under asymptotic chi2((r-1)(c-1)).",
    ),
    "continuity_correction": _Concept(
        "Imagine nudging jar counts inward so a tiny two-by-two check stays fair.",
        "Picture adding a small safety cushion before judging how yes-or-no choices split.",
        "This adjustment gently pulls counts toward neutral for small 2x2 category tables.",
        "Think of {label} as a built-in nudge softening jumps in 2x2 tables.",
        "{label} applies Yates' 0.5 continuity adjustment to 2x2 table discrepancies.",
        "Yates' correction subtracts 0.5 from |O - E| before squaring in 2x2 tables.",
    ),
    "likelihood_ratio": _Concept(
        "Picture weighing how well a real pattern predicts counts versus a random mix.",
        "Think of scoring two guesses about toy bins to see which fits the bins better.",
        "This ratio test checks how well linked categories explain counts vs independence.",
        "Think of {label} as comparing data odds under a link vs an even mix.",
        "{label} uses the G log-likelihood ratio to test association across cells.",
        "Likelihood ratio G = 2 * sum(O * ln(O / E)) converges to chi2((r-1)(c-1)).",
    ),
    "fisher_exact": _Concept(
        "Imagine dealing every card hand to see how rare your exact toy split is.",
        "Picture counting fair marble swaps by hand instead of using a shortcut.",
        "This exact check counts every possible two-by-two grid for small tables.",
        "Think of {label} as the exact check when 2x2 buckets get sparse.",
        "{label} computes exact two-sided probabilities directly for 2x2 tables.",
        "Fisher's exact evaluates hypergeometric probabilities for fixed 2x2 margins.",
    ),
    "df": _Concept(
        "Think of how many empty seats you fill before the last seat fills itself.",
        "Picture picking outfits where the last choice is forced by row totals.",
        "This table-size number reflects how many cells vary freely once totals lock.",
        "Think of {label} as the count of free cells once outer totals are fixed.",
        "{label} gives degrees of freedom equal to (rows - 1) times (columns - 1).",
        "Table degrees of freedom equal (r - 1)(c - 1) from marginal constraints.",
    ),
    "p": _Concept(
        "Think of shuffling cards to see how often luck builds a lopsided box.",
        "Imagine tossing coins to check if counts clump this tightly by accident.",
        "This surprise score shows how rarely counts line up unevenly if unrelated.",
        "Think of {label} as a luck meter: tiny scores mean the split is rarely chance.",
        "{label} reports the probability of a discrepancy this large under independence.",
        "The p-value measures tail probability under H0 of zero category association.",
    ),
    "phi_cramers_v": _Concept(
        "Think of a zero-to-one glue meter showing how tightly two label lists stick.",
        "Picture a strength gauge from zero to one showing if choices pair up.",
        "This strength score scales from zero (no link) to one (perfect label match).",
        "Think of {label} as a 0-to-1 strength meter ignoring sheer sample size.",
        "{label} quantifies nominal association strength normalized between 0 and 1.",
        "Phi = sqrt(chi2 / N) for 2x2; Cramer's V scales by min(r - 1, c - 1).",
    ),
    "contingency_coefficient": _Concept(
        "Think of a strength dial showing how closely two category lists travel.",
        "Picture a sticker score rising above zero when one label hints at another.",
        "This association index rises toward one as rows and columns align closely.",
        "Think of {label} as a gauge scaling discrepancy against total sample count.",
        "{label} summarizes chi-square association scaled by total sample size.",
        "Contingency coefficient C = sqrt(chi2 / (chi2 + N)) scales with table size.",
    ),
    "observed": _Concept(
        "This number simply counts how many real people landed inside this box.",
        "Picture counting the actual toys sitting inside one labeled corner bin.",
        "This cell shows the actual row count in this row-and-column combination.",
        "Think of {label} as the headcount measured right inside this category box.",
        "{label} is the actual cell frequency recorded for this row and column.",
        "Observed count O_ij records the empirical joint frequency in cell (i, j).",
    ),
    "expected": _Concept(
        "Think of the fair-share count this box gets if both labels mix randomly.",
        "Picture dividing snacks evenly by group sizes with zero favoritism.",
        "This benchmark shows the count expected if row and column labels were unrelated.",
        "Think of {label} as the neutral baseline count set by outer totals alone.",
        "{label} estimates the expected count under statistical independence.",
        "Expected frequency E_ij equals (row_total_i * col_total_j) / N under H0.",
    ),
    "row_percent": _Concept(
        "Imagine taking everyone in this row as one team and checking column shares.",
        "Picture slicing one row's pie to see what share chose each column bucket.",
        "This share shows what percent of this row's cases fell into this column.",
        "Think of {label} as splitting each row into 100 percent across columns.",
        "{label} gives the percentage of the row total appearing in this cell.",
        "Row percentage computes 100 * O_ij / R_i within row category i.",
    ),
    "col_percent": _Concept(
        "Imagine gathering one column and checking which row label people came from.",
        "Picture slicing one column's pie to see what share came from each row.",
        "This share shows what percent of this column's cases belong to this row.",
        "Think of {label} as splitting each column down to 100 percent across rows.",
        "{label} gives the percentage of the column total belonging to this cell.",
        "Column percentage computes 100 * O_ij / C_j within column category j.",
    ),
    "total_percent": _Concept(
        "Think of slicing one big pizza for the room and handing this box its slice.",
        "Picture sharing everyone in the table out of one hundred total coins.",
        "This share shows what percent of the whole dataset falls into this box.",
        "Think of {label} as this cell's share out of all complete rows combined.",
        "{label} expresses this cell count as a percentage of grand total N.",
        "Total percentage equals 100 * O_ij / N across all table observations.",
    ),
    "total": _Concept(
        "This adds up every real count along the line so you see the full pile.",
        "Picture counting all marbles across one shelf or the whole toy chest.",
        "This summary gives the full headcount across this row, column, or table.",
        "Think of {label} as a marginal anchor showing how many cases sit there.",
        "{label} reports the marginal or grand total count for the active table.",
        "Marginal totals R_i and C_j sum to N and fix expected counts under H0.",
    ),
    "barplot": _Concept(
        "Think of colorful block towers standing side by side or stacked by group.",
        "Picture crayon stacks across buckets so uneven bars jump right out.",
        "This bar chart draws each group's counts or row percentages across columns.",
        "Think of {label} as a quick visual skyline showing category patterns.",
        "{label} visualizes cell counts or row percentages across column levels.",
        "The Citrus bar chart plots cell frequencies or row shares in bands.",
    ),
    "bar": _Concept(
        "This colored block bar shows how tall one specific label pair grew here.",
        "Picture one LEGO tower standing for a single row-and-column team.",
        "This bar shows the count or row share for one row-and-column pair.",
        "Think of {label} as one spotlighted tower mirroring its table cell.",
        "{label} displays one cell's active metric on the bar chart.",
        "This SVG bar segment maps cell (i, j) count or row share to height.",
    ),
    "variables": _Concept(
        "Think of choosing which two sticker trays form your grid's rows and columns.",
        "Picture picking one label for side rows and another for top columns.",
        "These pickers choose which two categorical variables form rows and columns.",
        "Think of {label} as wiring which column builds rows versus columns.",
        "{label} configures the categorical row and column variables for the table.",
        "Row and column selectors set two-way factors with 2 to 20 levels.",
    ),
    "cochran": _Concept(
        "Think of checking whether any box expects too few marbles for a shortcut.",
        "Picture a warning flag whenever tiny empty bins make the quick rule shaky.",
        "This check warns when expected cell counts fall below five too often.",
        "Think of {label} as an automatic safety check for sparse expected counts.",
        "{label} verifies whether enough cells expect at least 5 cases.",
        "Cochran's rule requires no expected < 1 and at most 20% < 5 for chi2.",
    ),
}


def _resolve_key(target_id: str) -> str | None:
    p = target_id.split(".")
    if len(p) == 4 and p[:2] == ["chi_square", "tests"] and p[3] == "p" and p[2] in _TEST_KEYS:
        return "p"
    if len(p) != 3 or p[0] != "chi_square":
        return None
    s, k = p[1], p[2]
    if s == "option":
        return _OPT_MAP.get(k)
    if s == "control" and k in {"rows", "columns", "swap"}:
        return "variables"
    if s == "results" and k in _METRICS:
        return k
    if s == "tests" and (k in _TEST_KEYS or k == "df"):
        return k
    if s == "nominal":
        return _NOMINAL.get(k)
    if s == "plot" and k in {"barplot", "bar"}:
        return k
    return "cochran" if s == "diagnostics" and k == "cochran" else None


def _p_phrase(val: float | None) -> str:
    return "p is not available" if val is None else (
        "p < .001" if val < 0.001 else f"p = {val:.3f}"
    )


def _cochran_guidance(payload: ExplainContextPayload, is_2x2: bool) -> str:
    diag, res = payload.diagnostics, payload.results_summary
    if diag is None or diag.chi_cochran_violated is not True:
        return ""
    min_t = f"{diag.chi_min_expected:.2f}" if diag.chi_min_expected is not None else "below 1.00"
    lead = (
        f" Cochran's rule failed: {diag.chi_cells_below_5 or 0} of {diag.chi_total_cells or 0} "
        f"cells have expected count below 5 (min expected = {min_t})."
    )
    if not is_2x2:
        return f"{lead} Asymptotic chi-square approximation may be unreliable on this table."
    fp = res.chi_fisher_p if res else None
    if res and res.chi_test_key == "fisher_exact" and fp is not None:
        return f"{lead} Fisher's exact test ({_p_phrase(fp)}) is the preferred 2x2 check."
    if fp is not None:
        return f"{lead} Read Fisher's exact test instead ({_p_phrase(fp)}) for this 2x2 table."
    return f"{lead} Enable Fisher's exact test in the left panel for an exact 2x2 p-value."


def _table_test_summary(payload: ExplainContextPayload) -> str:
    res = payload.results_summary
    if res is None:
        return ""
    tkey, is_2x2 = res.chi_test_key, res.chi_n_rows == 2 and res.chi_n_cols == 2
    if tkey in {"continuity_correction", "fisher_exact"} and not is_2x2 and res.chi_p is None:
        return f" {_TITLES[tkey]} applies only to 2x2 tables ({res.chi_n_rows}x{res.chi_n_cols})."
    if tkey == "fisher_exact" and res.chi_p is not None:
        return f" Fisher's exact test gives {_p_phrase(res.chi_p)}."
    if res.chi_stat is None and res.chi_p is None:
        return " No chi-square hypothesis test is currently enabled."
    name = _TITLES.get(tkey or "pearson", "Pearson chi-square")
    stat = f"{res.chi_stat:.3f}" if res.chi_stat is not None else "not available"
    df_t = f", df = {res.chi_df}" if res.chi_df is not None else ""
    return f" {name} = {stat}{df_t}, {_p_phrase(res.chi_p)}."


def _cell_summary(payload: ExplainContextPayload, key: str, is_tech: bool) -> str:
    res = payload.results_summary
    assert res is not None and res.chi_cell_row and res.chi_cell_col
    pair = f"{res.chi_cell_row} / {res.chi_cell_col}"
    if res.chi_cell_observed is None:
        return (
            f" Individual counts for {pair} are withheld (< 2 obs).{_table_test_summary(payload)}"
        )
    obs, exp = res.chi_cell_observed, res.chi_cell_expected
    rel = "above" if exp and obs - exp > 0.05 else ("below" if exp and obs - exp < -0.05 else "at")
    exp_s = f" vs expected = {exp:.1f} ({rel} expectation)" if exp is not None else ""
    specs = (
        (key in {"row_percent", "bar"} or is_tech, res.chi_cell_row_pct, "within row"),
        (key == "col_percent" or is_tech, res.chi_cell_col_pct, "within column"),
        (key == "total_percent" or is_tech, res.chi_cell_total_pct, "of total"),
    )
    pcts = [f"{v:.1f}% {lbl}" for ok, v, lbl in specs if ok and v is not None]
    pct_s = f" Share: {', '.join(pcts)}." if pcts else ""
    mode, lay = res.chi_bar_mode or "counts", res.chi_bar_layout or "grouped"
    bar_s = f" Plot: {mode} ({lay})." if key == "bar" else ""
    return f" For {pair}, observed = {obs}{exp_s}.{pct_s}{bar_s}{_table_test_summary(payload)}"


def build_chi_square_fallback(payload: ExplainContextPayload, depth: ExplanationDepth) -> str:
    analysis = payload.analysis
    assert analysis is not None
    key = _resolve_key(payload.target.id)
    concept = _CONCEPTS.get(key, _GENERIC) if key is not None else _GENERIC
    if depth == ExplanationDepth.ELI5:
        return concept.eli5_alt if payload.revision_step % 2 == 1 else concept.eli5
    res, diag = payload.results_summary, payload.diagnostics
    base = getattr(concept, _DEPTH_ATTR.get(int(depth), "plain")).format(label=payload.target.label)
    has_cell = bool(res and res.chi_cell_row and res.chi_cell_col)
    is_2x2 = bool(res and res.chi_n_rows == 2 and res.chi_n_cols == 2)
    if depth == ExplanationDepth.PLAIN:
        pair = (
            f"{res.chi_cell_row} with {res.chi_cell_col}"
            if has_cell and res
            else f"{analysis.dependent_var} vs {analysis.grouping_var}"
        )
        return f"{base} Checking {pair}."
    if depth == ExplanationDepth.BRIDGE:
        if has_cell and res:
            return f"{base} Focusing on {res.chi_cell_row} by {res.chi_cell_col}."
        if diag and diag.chi_cochran_violated and key in _COCHRAN_SENSITIVE:
            msg = "use exact 2x2 check." if is_2x2 else "treat chi2 cautiously."
            return f"{base} Small expected counts: {msg}"
        dims = f"{res.chi_n_rows}x{res.chi_n_cols}" if res and res.chi_n_rows else "this"
        return f"{base} Active {dims} table spans {analysis.n_used} cases."
    is_tech = depth == ExplanationDepth.TECHNICAL
    detail = (
        _cell_summary(payload, key or "", is_tech) if has_cell else _table_test_summary(payload)
    )
    if not has_cell and key in {"phi_cramers_v", "contingency_coefficient"} and res is not None:
        eff: list[str] = []
        if res.chi_phi is not None:
            eff.append(f"Phi = {res.chi_phi:.3f}")
        elif not is_2x2 and payload.target.id == "chi_square.nominal.phi":
            eff.append("Phi is 2x2 only")
        if res.chi_cramers_v is not None:
            eff.append(f"Cramer's V = {res.chi_cramers_v:.3f}")
        if res.chi_contingency_c is not None:
            eff.append(f"Contingency C = {res.chi_contingency_c:.3f}")
        if eff:
            detail = f" Nominal association: {', '.join(eff)}.{detail}"
    elif not has_cell and key == "barplot" and res is not None:
        mode = "% within row" if res.chi_bar_mode == "row_percent" else "Counts"
        detail = f" Active plot: {mode} in {res.chi_bar_layout or 'grouped'} layout.{detail}"
    elif not has_cell and key == "cochran" and diag and diag.chi_cochran_violated is False:
        if diag.chi_min_expected is not None:
            detail = f" Cochran's rule passed (min expected = {diag.chi_min_expected:.2f}).{detail}"
    cochran = _cochran_guidance(payload, is_2x2) if key in _COCHRAN_SENSITIVE or has_cell else ""
    tail = (
        f" Table df = (r - 1)(c - 1), N = {analysis.n_used}; association is not causation."
        if is_tech
        else ""
    )
    return f"{base}{detail}{cochran}{tail}"
