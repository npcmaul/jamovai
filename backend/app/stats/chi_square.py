from __future__ import annotations

import math
import time
from typing import Any

import numpy as np
from scipy import stats as scipy_stats

from app.schemas import chi_square as cs
from app.stats.datasets import DatasetRecord
from app.stats.primitives import canonical_group_key
from app.stats.syntax import build_syntax_metadata, generate_chi_square_syntax

ALPHA = 0.05


def _validate_and_collect(
    dataset: DatasetRecord, request: cs.ChiSquareRequest
) -> tuple[list[str], list[str], np.ndarray, int, bool, bool]:
    if request.row_var == request.col_var:
        raise ValueError("Row variable and column variable must be different columns.")
    columns = {col.name: col for col in dataset.summary.columns}
    row_col, col_col = columns.get(request.row_var), columns.get(request.col_var)
    if row_col is None:
        raise ValueError(f"Row variable '{request.row_var}' not found in dataset.")
    if col_col is None:
        raise ValueError(f"Column variable '{request.col_var}' not found in dataset.")

    counts: dict[tuple[str, str], int] = {}
    for row in dataset.rows:
        rk, ck = (
            canonical_group_key(row.get(request.row_var)),
            canonical_group_key(row.get(request.col_var)),
        )
        if rk and ck:
            counts[(rk, ck)] = counts.get((rk, ck), 0) + 1

    n_used = sum(counts.values())
    if n_used == 0:
        raise ValueError("No rows have valid non-missing values for both variables.")
    rl, cl = sorted({r for r, _ in counts}), sorted({c for _, c in counts})
    for label, name, levels in (("Row", request.row_var, rl), ("Column", request.col_var, cl)):
        if len(levels) < 2:
            raise ValueError(
                f"{label} variable '{name}' needs at least 2 distinct values (found {len(levels)})."
            )
        if len(levels) > cs.MAX_CONTINGENCY_LEVELS:
            raise ValueError(
                f"{label} variable '{name}' has {len(levels)} levels; "
                f"at most {cs.MAX_CONTINGENCY_LEVELS} are supported."
            )
    observed = np.array([[counts.get((r, c), 0) for c in cl] for r in rl], dtype=np.int64)
    return rl, cl, observed, n_used, row_col.kind == "numeric", col_col.kind == "numeric"


def _build_table(
    rl: list[str], cl: list[str], observed: np.ndarray,
    expected: np.ndarray, opts: cs.ChiSquareOptions,
) -> cs.ContingencyTable:
    row_tot, col_tot = observed.sum(axis=1), [int(v) for v in observed.sum(axis=0)]
    grand = int(observed.sum())
    plot_row = opts.bar_plot and opts.bar_plot_mode == "row_percent"
    rows = [
        cs.ContingencyRow(
            row_level=r_lvl, total=(rt := int(row_tot[ri])), total_percent=100.0 * rt / grand,
            cells=[
                cs.ContingencyCell(
                    col_level=c_lvl, observed=(obs := int(observed[ri, ci])),
                    expected=float(expected[ri, ci]) if opts.expected_counts else None,
                    row_percent=(100.0 * obs / rt) if opts.row_percentages or plot_row else None,
                    col_percent=(100.0 * obs / col_tot[ci]) if opts.col_percentages else None,
                    total_percent=(100.0 * obs / grand) if opts.total_percentages else None,
                )
                for ci, c_lvl in enumerate(cl)
            ],
        )
        for ri, r_lvl in enumerate(rl)
    ]
    return cs.ContingencyTable(
        row_levels=rl, col_levels=cl, rows=rows, col_totals=col_tot,
        col_total_percents=[100.0 * c / grand for c in col_tot], grand_total=grand,
    )


def _chi2_row(key: cs.ChiSquareTestKey, name: str, res: Any) -> cs.ChiSquareTestRow:
    return cs.ChiSquareTestRow(
        test_key=key, test_name=name,
        statistic=float(res.statistic), df=int(res.dof), p_value=float(res.pvalue),
    )


def _na_2x2(key: cs.ChiSquareTestKey, name: str, notes: list[str], msg: str) -> cs.ChiSquareTestRow:
    notes.append(msg)
    return cs.ChiSquareTestRow(
        test_key=key, test_name=name, note="Available for 2x2 tables only."
    )


def _compute_tests_and_nominal(
    observed: np.ndarray, is_2x2: bool, grand: int, opts: cs.ChiSquareOptions, notes: list[str]
) -> tuple[list[cs.ChiSquareTestRow], cs.NominalAssociation | None]:
    base = scipy_stats.chi2_contingency(observed, correction=False)
    tests: list[cs.ChiSquareTestRow] = []
    if opts.chi_squared:
        tests.append(_chi2_row("pearson", "χ²", base))
    if opts.continuity_correction:
        tests.append(
            _chi2_row(
                "continuity_correction", "χ² continuity correction",
                scipy_stats.chi2_contingency(observed, correction=True),
            )
            if is_2x2 else _na_2x2(
                "continuity_correction", "χ² continuity correction", notes,
                "Continuity correction applies only to 2x2 contingency tables.",
            )
        )
    if opts.likelihood_ratio:
        llr = scipy_stats.chi2_contingency(observed, correction=False, lambda_="log-likelihood")
        tests.append(_chi2_row("likelihood_ratio", "Likelihood ratio", llr))
    if opts.fisher_exact:
        tests.append(
            cs.ChiSquareTestRow(
                test_key="fisher_exact", test_name="Fisher's exact test",
                p_value=float(scipy_stats.fisher_exact(observed, alternative="two-sided").pvalue),
            )
            if is_2x2 else _na_2x2(
                "fisher_exact", "Fisher's exact test", notes,
                "Fisher's exact test applies only to 2x2 contingency tables.",
            )
        )
    nominal: cs.NominalAssociation | None = None
    if opts.phi_cramers_v or opts.contingency_coefficient:
        p_stat = float(base.statistic)
        phi = math.sqrt(p_stat / grand) if opts.phi_cramers_v and is_2x2 else None
        if opts.phi_cramers_v and not is_2x2:
            notes.append("Phi applies only to 2x2 contingency tables.")
        cv = (
            float(scipy_stats.contingency.association(observed, method="cramer"))
            if opts.phi_cramers_v else None
        )
        cc = math.sqrt(p_stat / (p_stat + grand)) if opts.contingency_coefficient else None
        nominal = cs.NominalAssociation(phi=phi, cramers_v=cv, contingency_coefficient=cc)
    return tests, nominal


def compute_chi_square(
    dataset: DatasetRecord, request: cs.ChiSquareRequest
) -> cs.ChiSquareResponse:
    start = time.perf_counter()
    rl, cl, observed, n_used, row_num, col_num = _validate_and_collect(dataset, request)
    opts = request.options
    expected = scipy_stats.contingency.expected_freq(observed)
    table = _build_table(rl, cl, observed, expected, opts)
    is_2x2, notes = observed.shape == (2, 2), []
    tests, nominal = _compute_tests_and_nominal(observed, is_2x2, table.grand_total, opts, notes)

    total_cells, min_exp = int(expected.size), float(np.min(expected))
    below_5 = int(np.sum(expected < 5.0))
    below_5_pct = 100.0 * below_5 / total_cells
    cochran_violated = bool(below_5_pct > 20.0 or min_exp < 1.0)
    if cochran_violated:
        notes.append(
            f"Expected cell count below 5 in {below_5} of {total_cells} cells "
            f"(min expected = {min_exp:.2f}); consider Fisher's exact test." if is_2x2 else
            f"Cochran's rule check: {below_5} of {total_cells} cells have expected count < 5 "
            f"(min expected = {min_exp:.2f}); chi-square approximation may be unreliable."
        )
    if not tests:
        notes.append("Enable at least one chi-square test to evaluate association.")

    primary_p = next((t.p_value for t in tests if t.p_value is not None), None)
    meta = build_syntax_metadata(dataset, [request.row_var, request.col_var])
    python_syntax = generate_chi_square_syntax(
        dataset_name=dataset.summary.name, row_var=request.row_var, col_var=request.col_var,
        row_is_numeric=row_num, col_is_numeric=col_num, options=opts,
        column_renames=meta.column_renames, variable_labels=meta.variable_labels,
        value_labels=meta.value_labels, measure_types=meta.measure_types,
    )
    n_total = len(dataset.rows)
    return cs.ChiSquareResponse(
        analysis=cs.ChiSquareAnalysisMetadata(
            dataset_id=dataset.summary.id, dataset_name=dataset.summary.name,
            row_var=request.row_var, col_var=request.col_var,
            n_total=n_total, n_used=n_used, n_missing=n_total - n_used, options=opts,
        ),
        contingency_table=table, tests=tests, nominal=nominal,
        diagnostics=cs.ChiSquareDiagnostics(
            n_rows=len(rl), n_cols=len(cl), is_2x2=is_2x2, total_cells=total_cells,
            min_expected=min_exp, cells_below_5=below_5, cells_below_5_pct=below_5_pct,
            cochran_violated=cochran_violated,
            significant=None if primary_p is None else bool(primary_p < ALPHA),
        ),
        notes=notes, python_syntax=python_syntax,
        compute_ms=round((time.perf_counter() - start) * 1000.0, 3),
    )
