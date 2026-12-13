# Adversarial review - Milestone 3 Slice 3.6.b (Frequencies -> Contingency Tables UI, APA Tables & Citrus Bar SVG)

Verdict: **NEEDS_FIX** (3 blocking findings)

Audited `HEAD`: `a952d23452736d2f7e99960bfacc26bd3caf4f24` (`feat/chi-square-ui`).
Base: `e1a49d1` (tip of `feat/chi-square-backend`, i.e. reviewed S3.6.a).
Reviewer: `@interrogator` (fresh-context cross-family audit).
Scope & LoC: `11` files (`+1270 / -2`); net production in `frontend/src` is `958` LoC (`+959 / -1`), zero backend edits, zero `.github/workflows/` edits.
Top Finding Fixed: None (first-pass `NEEDS_FIX`; see blockers below).

No production code was edited by this review; only `handoff/REVIEW.md` and `handoff/GARDENING_QUEUE.md` were updated.

## Scope verdict

**Scope alone is not the blocking reason, but it is a formal breach of the `<= 400` net-LoC atomic guard (`958` net production LoC, `2.4x`).** I accept it as a recorded exception for this slice because: (a) there is zero backend change and one interlocked UI surface (options panel -> store -> results pane), (b) the JSX/markup dominates the count and the three new components cannot ship a usable half on their own, and (c) the user explicitly chose the full set in the S3.6 grill (`Q1=A` stacked sub-rows, `Q2=A` counts/row-percent x grouped/stacked, `Q3=A` dropdowns + swap + 1-click loader). No two-way split reaches `<= 400` without shipping a non-functional slice; a mechanical enforcement of the guard would need a 3-slice plan (store/types/client, options+wiring, pane+plot), which is not worth the coordination cost here. The fix commit below must not add production code beyond the three fixes; if it does, re-split.

## Verification artifacts (independently re-run sequentially against this `HEAD`)

| Gate | Command | Result |
|---|---|---|
| Backend lint | `cd backend && .venv/bin/ruff check app tests` | `PASS` (`All checks passed!`) |
| Backend tests | `cd backend && .venv/bin/pytest -q -W error::ResourceWarning` | `PASS` (`264 passed, 1 warning in 27.23s`; only pre-existing Starlette/`httpx2` deprecation, zero `ResourceWarning`) |
| Frontend types | `cd frontend && npx tsc --noEmit` | `PASS` (exit `0`) |
| Frontend tests | `cd frontend && npx vitest run` | `PASS` (`19` files, `84` tests) |
| Frontend build | `cd frontend && npm run build` | `PASS` (pre-existing `>500 kB` chunk-size warning only) |
| Hygiene | `bash /home/maul/Projects/github/npcmaul/agent-stack/scripts/verify-hygiene.sh --base e1a49d1` | `PASS` (`5/5` checks: whitespace, sensitive files, anti-cheating, suppressions, raw secrets) |
| Comment/suppression audit | Diff scan over all changed `*.ts`/`*.tsx` | `PASS` (`0` added comments, `0` docstrings, `0` lint/type suppressions) |
| Adversarial chi-square data probe | `SciPyStatsEngine().run_chi_square` on `course_outcomes` with plot modes vs cell toggles | `FAIL` for plot data contract (see B2/B3; exact outputs below) |

## Blocking findings

### B1 - Stale chi-square response is never aborted on dataset transitions

- **Where:** `frontend/src/store/workspaceStore.ts:309-316` (`ALL_ANALYSES` list) vs `:319-326` (`analysisSeqs` includes `chi_square`) and `:347-358` (`cancelInFlightAnalyses()` loops `ALL_ANALYSES`).
- **Root cause:** `"chi_square"` was added to the sequence map and the triggers map but not to `ALL_ANALYSES`. `selectDataset()`/`uploadCsv()` call `cancelInFlightAnalyses()`, which therefore never aborts an in-flight chi-square request and never bumps its sequence.
- **Impact (persistent, not cosmetic):** start a chi-square request on dataset A (change an option or variable, or a mutation-triggered re-run), switch to another analysis, then switch the dataset to B. `selectDataset` clears `chiSquareResult`, but the late A response passes `seq === analysisSeqs.chi_square` and repopulates it. Because `setActiveAnalysis` only re-runs when the result is `null` (`:1049-1071`), clicking `Contingency Tables` later displays dataset A's table while dataset B is active (and B may have fewer than 2 categorical columns). This is a regression of the `WEEDED` cancellation pattern in `GARDENING_QUEUE.md`.
- **Fix:** add `"chi_square"` to `ALL_ANALYSES` (also fixes the seq reset loop in `resetForTests`, `:1494-1496`). Add a Vitest regression: begin a request with a controllable deferred fetch, switch dataset, resolve it, assert `chiSquareResult` stays `null` / belongs to the new request.

### B2 - "% within row" bar mode renders all-zero bars under default options

- **Where:** `frontend/src/components/ChiSquarePane.tsx:278-280` (`cell.row_percent ?? 0`) and `backend/app/stats/chi_square.py:70` (`row_percent` is populated only when `opts.row_percentages`).
- **Root cause:** the plot mode (`bar_plot_mode`) and the table-cell toggle (`row_percentages`) are independent, but the payload needed by the plot is gated by the cell toggle. Default options have `row_percentages=false`, so `row_percent` is `null` for every cell and the pane fabricates `0`.
- **Repro (backend, exact):** default options + `bar_plot_mode="row_percent"` on `course_outcomes` (`study_method` x `exam_result`) returns `row_percent` = `[None, None, None, None]`; the UI chart then has `scaleMax=1` and four zero-height bars labelled "Bar Plot (% within row)".
- **Impact:** a one-click, plausible action (the segmented "Bar values -> % within row" control in the options panel) silently produces a false chart. No error, no note.
- **Fix (preferred):** compute `row_percent` when the plot needs it, i.e. `opts.row_percentages or (opts.bar_plot and opts.bar_plot_mode == "row_percent")`, with a pytest case. Acceptable UI-only alternative: disable the "% within row" mode unless `row_percentages` is checked and reset the mode to `counts` when the toggle is turned off, with a Vitest case. Do not keep `?? 0` as a silent fallback; null should never reach the plot.

### B3 - Stacked bars can overflow the y-axis and print a meaningless "total" percentage

- **Where:** `frontend/src/components/ChiSquareBarSVG.tsx:35` (`scaleMax` from `Math.max(...values.flat())`) and `:121-124` (stacked total label), with `:100-120` stacking.
- **Root cause 1 (geometry):** the axis maximum is derived from the tallest single cell, but stacked bars reach the per-column sum. On `course_outcomes` the observed matrix is `[[16, 14], [5, 25]]`; tallest cell `25` gives `scaleMax = 30`, while column totals are `[21, 39]`. The second stacked bar reaches `39 > 30`; `y(39) = -54.8` is above the viewBox, so the top of the bar and its total label are clipped. Counts stacked mode is therefore wrong on the shipped demo dataset.
- **Root cause 2 (label):** with `bar_plot_mode="row_percent"` and `row_percentages` on, the stacked column sums are `70.0%` and `130.0%` (row percentages are not parts of a column whole); the chart prints `130.0%` above a stack, which reads as a valid percentage total.
- **Fix:** compute `scaleMax` from column sums when `layout === "stacked"` (cell max only for `grouped`); hide the stacked total label in `row_percent` mode or label it as a sum without `%`; add a Vitest geometry assertion that every rect's `y >= top` and `y + height <= top + plotH` for both layouts on the `2x2` fixture.

## Non-blocking observations

- `ChiSquareOptionsPanel.tsx:98`: `options as unknown as Record<ChiSquareBooleanOption, boolean>` is a double cast hiding that `options` also holds strings; narrow it with a `Pick`/typed boolean subset or widen `OptionCheckboxGroup` to `Record<K, unknown>`.
- `ChiSquarePane.tsx:198-211`: footer shows only `col_totals`; `col_total_percents` is returned by the API but never displayed when `col_percentages` is on. Optional jamovi parity.
- `ChiSquareBarSVG.tsx:70`: axis ticks are rounded to integers, so small row-percent ranges can repeat labels (e.g. scale `0.4` -> `0, 0, 0, 0, 1`); format per mode with 0-1 decimals.
- Palette repeats after 8 row levels while up to 20 are accepted (`:11-15`); colors wrap safely but the legend becomes ambiguous above 8 levels. Consider a generated lightness ramp.
- `grouped` bars at high row x column counts fall back to a 2px minimum width, which can overlap when the slot is narrower; only relevant at the 20x20 cap.
- Test gaps: `ChiSquare.test.tsx` sets `row_percentages: true` in `FULL_OPTIONS`, so B2 is not covered; there is no stacked-scale/geometry assertion and no stale-response dataset-switch test.

## Regression / gardening

Two blocking findings are recurrences of already-`WEEDED` queue patterns (per-analysis cancellation; display-only option gating another output), and the stacked-scale defect is a new honesty pattern. All three are logged in `handoff/GARDENING_QUEUE.md` with enforcement proposals.

## Verdict

**NEEDS_FIX** at `a952d23452736d2f7e99960bfacc26bd3caf4f24`.

`docs/ROADMAP.md` (`S3.6.b -> BUILDING`) and `docs/FEATURE_MAP.md` (`Slice 3.6.b -> IN PROGRESS`) were intentionally left unchanged; they move to `PASS` / `VERIFIED` only after a re-audit of the fix commit. @poteto: fix B1-B3 with the listed regressions, keep the diff focused, and hand back for re-audit.
