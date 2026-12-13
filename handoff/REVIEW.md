# Adversarial review - Milestone 3 Slice 3.6.a (Frequencies -> Contingency Tables / Chi-Square Backend, Syntax & Dataset)

Verdict: **PASS** (no blocking findings)

Audited `HEAD`: `a026a8b6310f81088bf44a9dd8cbfa600222426b` (`feat/chi-square-backend`).
Base: `857b494` (`origin/main`).
Reviewer: `@interrogator` (fresh-context cross-family audit).
Scope & LoC: `11` files (`+928 / -60`); net production logic in `backend/app/` is `399` LoC (`+454 / -55`, `0` edits in `frontend/src/`), within the `<= 400` LoC budget; zero `.github/workflows/` edits.
Top Finding Fixed: None (first-pass `PASS`; verified `0` blocking findings across SciPy analytical parity, option independence when `chi_squared=False`, `2x2` vs `r x c` gates, exact Cochran boundary behavior, sparse/zero-cell/scientific-notation/`N=2` edge cases, `_StrictModel` extra-field rejection, shared `_run_analysis` 404/422 preservation across all `7` routes, `-W error` subprocess syntax parity, dataset registry ordering, and live port `8015` smoke).

No production code was edited by this review; only `handoff/REVIEW.md`, `docs/ROADMAP.md`, and `docs/FEATURE_MAP.md` were updated.

## Verification artifacts (independently re-run sequentially against this `HEAD`)

| Gate | Command | Result |
|---|---|---|
| Backend lint | `cd backend && .venv/bin/ruff check app tests` | `PASS` (`All checks passed!`) |
| Backend tests | `cd backend && .venv/bin/pytest -q -W error::ResourceWarning` | `PASS` (`264 passed, 1 warning in 25.67s`; only pre-existing Starlette/`httpx2` deprecation, zero `ResourceWarning`) |
| Frontend types | `cd frontend && npx tsc --noEmit` | `PASS` (exit `0`) |
| Frontend tests | `cd frontend && npx vitest run` | `PASS` (`18` files, `80` tests) |
| Hygiene | `bash /home/maul/Projects/github/npcmaul/agent-stack/scripts/verify-hygiene.sh --base origin/main --json /home/maul/Projects/github/jamovai` | `PASS` (`failures: 0`: whitespace, sensitive files, anti-cheating, suppressions, raw secrets all clean) |
| Comment/suppression audit | `comment-sicko` subagent across all `8` changed Python files | `PASS` (`0` newly added source comments, `0` docstrings, `0` lint/type suppressions) |
| Adversarial backend & `-W error` syntax probes | Custom probe matrix (`N=2` `[[1,0],[0,1]]`, sparse `3x3` G-test, Cochran exact `20.0%` with `min_expected >= 1.0` vs `< 1.0`, `20` vs `21` level cap, option independence & all-off, scientific notation + padded/quoted headers, `_StrictModel` extra-field rejection on all `9` models, `_run_analysis` `404` across all `7` `/api/analyze/*` routes) | `PASS` (all assertions green under `-W error`) |
| Live backend smoke (isolated port `8015`, stopped and verified closed via `ss -tlnp`; `8088` untouched) | `GET /api/health`, `GET /api/datasets`, `POST /api/analyze/chi-square` (`2x2` all options + `-W error` syntax, `3x2` non-2x2 gates, effect-only with `chi_squared=False`, `422` same-column/unknown-field, `404` missing dataset) | `PASS`: datasets `['study_scores', 'study_habits', 'course_outcomes']`, `2x2` `chi2=8.8645`, `V=0.3844`, `compute_ms=4.263`, `3x2` `is_2x2=False` / `phi=None` / `V=0.2097`, effect-only & error paths exact |

## Checklist audit summary

- **SciPy analytical parity & option independence:** Verified `compute_chi_square` matches `scipy.stats.chi2_contingency` (Pearson `correction=False`, Yates `correction=True`, Likelihood ratio `lambda_="log-likelihood"`), `scipy.stats.fisher_exact`, and `scipy.stats.contingency.association(method="cramer")`, with unsigned `Phi = sqrt(chi2 / N)` and `Contingency coefficient = sqrt(chi2 / (chi2 + N))` computed independently even when `chi_squared=False`.
- **`2x2` vs `r x c` gates & Cochran's rule:** Verified `continuity_correction`, `fisher_exact`, and `phi` return `None` with explicit user-facing notes on `3x2` and `3x3` tables without errors; verified Cochran's rule (`cells_below_5_pct > 20.0 or min_expected < 1.0`) passes at exact `20.0%` when `min_expected >= 1.0`, triggers when `min_expected < 1.0` or `> 20.0%`, recommends Fisher's exact test on `2x2`, and emits the approximation warning on larger tables.
- **Zero cells, identical proportions, missing & numeric-coded categories:** Verified `[[1, 0], [0, 1]]`, `[[10, 0], [0, 10]]`, sparse `3x3`, `[[10, 10], [10, 10]]`, `NA`/blank rows, and numeric `-0.0` / `1.0` / `1e-05` keys (`canonical_group_key` parity with `cat_key` in `syntax.py`), plus exact `20`-level ceiling (`21` rejected with `422`).
- **Schema strictness & shared `_run_analysis` in `main.py`:** Verified `_StrictModel` (`ConfigDict(extra="forbid")`) rejects extra fields on all chi-square schemas and `_run_analysis` preserves exact `404` / `422` semantics across all `7` `/api/analyze/*` endpoints.
- **Reproducible Python syntax parity (`subprocess -W error`):** Verified `generate_chi_square_syntax` compiles and runs warning-free against `course_outcomes.csv` (`2x2`, `3x2`, effect-only, all-off) and uploaded/renamed/numeric/scientific-notation CSVs with exact statistic parity.
- **Dataset registry ordering:** Verified `study_scores` stays at index `0`, `study_habits` at `1`, and `course_outcomes` (`60` clean rows, `4` columns) at `2`.

## Non-blocking observations (optional future cleanup)

- `backend/app/stats/syntax.py:1011-1019`: `_csv_preamble_lines("False", ...)` emits an unused `group_key` helper alongside `cat_key(raw, is_num)`; making `group_key` optional or parameterized in `_csv_preamble_lines` would trim generated scripts cleanly.
- `backend/app/stats/chi_square.py:15,102,152`: `ALPHA = 0.05` repeats sibling stats modules (candidate for `app/stats/primitives.py`), and `expected` can reuse `base.expected_freq` directly instead of calling `expected_freq(observed)` twice.
- No new systemic defect (`Count >= 2`) was introduced; `handoff/GARDENING_QUEUE.md` required no additions.

## Verdict

**PASS** at `a026a8b6310f81088bf44a9dd8cbfa600222426b`.

@poteto: Slice `S3.6.a` is updated to `PASS` in `docs/ROADMAP.md` and `docs/FEATURE_MAP.md`. Commit the review/status doc updates cleanly if desired, present the 1-Screen Evidence Report for `S3.6.a` to Maulana, and leave pushing to `origin` for explicit approval.
