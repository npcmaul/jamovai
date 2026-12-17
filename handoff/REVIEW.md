# Adversarial final re-review - Milestone 3 Slice 3.6.b (Frequencies -> Contingency Tables UI, APA Tables & Citrus Bar SVG)

Verdict: **PASS**

Audited `HEAD`: `3d94979e6cd8081b881898bc1029bcc94c815efb` (`feat/chi-square-ui`), fix commit `3d94979`.
Base: `e1a49d1` (S3.6.a).
Previous verdicts: `NEEDS_FIX` at `a952d23` (B1-B3), `NEEDS_FIX` at `291f17b` (B3 zero-height regression).
Reviewer: `@interrogator` (fresh-context cross-family audit).

**Top Finding Fixed:** Restored `segBottom = layout === "grouped" ? TOP + PLOT_H : y(cumulative)` in `frontend/src/components/ChiSquareBarSVG.tsx:96` so stacked bar segments have positive heights flush from the baseline to `y(columnTotal)`, and replaced bounds-only checks with exact stack geometry assertions (`assertStackedColumns`) across counts and row-percent modes.

## Scope & Diff Footprint

- Fix commit `3d94979`: `4` files, `+78 / -65`.
  Production diff is strictly `+1 / -1` (net `0`) in `frontend/src/components/ChiSquareBarSVG.tsx`, tests `+24 / -14` in `frontend/tests/ChiSquare.test.tsx`, and the remaining lines are the prior review/gardening docs committed cleanly.
- Cumulative `e1a49d1..3d94979`: `15` files, `+1548 / -29` (`backend/app` `+2 / -1`, `frontend/src` `+959 / -1`, tests `+528`, docs/review).
- **Recorded Scope Exception:** `959` net production LoC (`frontend/src` `+958`, `backend/app` `+1`) exceeds the `<= 400` LoC guard and stays accepted as a formal exception for this single interlocked UI surface (options panel, APA tables, Citrus bar SVG, store wiring) with zero further production creep across both fix commits (`net 0` in `291f17b`, `net 0` in `3d94979`).
- Zero `.github/workflows/` edits, zero added comments/docstrings, zero lint/type suppressions.

No production code was edited by this review; only `handoff/REVIEW.md`, `handoff/GARDENING_QUEUE.md`, `docs/ROADMAP.md`, and `docs/FEATURE_MAP.md` were updated.

## Verification Artifacts (Independently Re-Run Sequentially at `3d94979`)

| Gate | Command | Result |
|---|---|---|
| Hygiene | `bash /home/maul/Projects/github/npcmaul/agent-stack/scripts/verify-hygiene.sh --base e1a49d1 .` | `PASS` (`5/5`: whitespace, sensitive files, anti-cheating, suppressions, raw secrets) |
| Workflow / comment audit | `git diff e1a49d1..HEAD -- backend/app frontend/src` inspection | `PASS` (`0` workflow edits, `0` new comments/docstrings/suppressions) |
| Backend lint | `cd backend && .venv/bin/ruff check app tests` | `PASS` (`All checks passed!`) |
| Backend tests | `cd backend && .venv/bin/pytest -q -W error::ResourceWarning` | `PASS` (`265 passed, 1 warning in 22.77s`; pre-existing StarletteDeprecationWarning only, `0 ResourceWarning`) |
| Frontend types | `cd frontend && npx tsc --noEmit` | `PASS` (exit `0`) |
| Frontend tests | `cd frontend && npx vitest run` | `PASS` (`19` files, `87` tests; `ChiSquare.test.tsx` `7/7`) |
| Frontend build | `cd frontend && npm run build` | `PASS` (`1.37s`, pre-existing `>500 kB` chunk warning only) |

Live browser smoke was not run for this one-line geometry fix; verification rests on code inspection, mathematical trace of the SVG coordinate math, and the full Vitest/pytest/build/hygiene suites at `3d94979`.

## Fix Verification (B1-B3)

### B1 - Stale chi-square response aborted on dataset transitions: PASS (intact)

- Untouched since verified `PASS` at `291f17b`; `"chi_square"` remains in `ALL_ANALYSES` (`workspaceStore.ts`) and the deferred-fetch stale-response regression test passes in `ChiSquare.test.tsx`.

### B2 - Row-percent plot mode independent of cell toggle: PASS (intact)

- Untouched since verified `PASS` at `291f17b`; `chi_square.py` computes `row_percent` whenever `row_percentages` or (`bar_plot and bar_plot_mode == "row_percent"`), `ChiSquarePane.tsx` passes `null` through without `?? 0`, and `ChiSquareBarSVG.tsx` skips null values cleanly.
- Both backend (`test_bar_plot_row_percent_mode_computes_row_percent_without_cell_toggle`) and frontend (`never turns missing row percentages into zero-height bars`) regression tests pass.

### B3 - Stacked bar geometry and row-percent total label: PASS (fixed)

- `ChiSquareBarSVG.tsx:95-97` now computes `segTop = y(cumulative + value)` and `segBottom = y(cumulative)` before incrementing `cumulative += value` for `layout === "stacked"`, while leaving `layout === "grouped"` anchored at `TOP + PLOT_H` (`236`).
- Verified analytically on `[[16, 14], [5, 25]]`:
  - Stacked counts (`columnTotals = [21, 39]`, `scaleMax = 40`): column 0 segments span `[148, 236]` (`h = 88`) and `[120.5, 148]` (`h = 27.5`), total height `115.5`, top `120.5 = y(21)`, with total label `"21"`; column 1 segments span `[159, 236]` (`h = 77`) and `[21.5, 159]` (`h = 137.5`), total height `214.5`, top `21.5 = y(39)`, with total label `"39"`.
  - Stacked row-percent (`values = [[53.3, 46.7], [16.7, 83.3]]`, `columnTotals = [70, 130]`, `scaleMax = 200`): column 0 spans `[177.37, 236]` + `[159, 177.37]`; column 1 spans `[184.63, 236]` + `[93, 184.63]`; zero `%` total labels rendered.
- `ChiSquare.test.tsx` (`assertStackedColumns`) now enforces `height > 0` for every segment, `top >= 16`, baseline contact at `236`, flush segment stacking (`upperTop + upperHeight === baseTop`), stack top equal to `y(columnTotal)`, and total stacked height equal to `236 - expectedTop` for both stacked modes.

## Non-Blocking Observations

- `ChiSquare.test.tsx` logs a React `act(...)` stderr warning during `"swaps rows and columns, validates equal picks, and honours decoupled options"` (test still passes cleanly; worth tidying in S3.6.c or a gardening pass).
- Existing non-blocking chart notes remain unchanged: stacked row-percent sums do not partition a column whole (false `%` total label is hidden), `niceScaleMax` with integer-rounded ticks can repeat labels on tiny percentage ranges, palette wraps after 8 row levels, and grouped bar width clamps to `2px` at `20x20`.

## Verdict

**PASS** at `3d94979e6cd8081b881898bc1029bcc94c815efb`.
Updated `docs/ROADMAP.md` (`S3.6.b -> PASS`), `docs/FEATURE_MAP.md` (`Slice 3.6.b -> VERIFIED`), and `handoff/GARDENING_QUEUE.md` (stacked-bar geometry row -> `WEEDED`).
Ready for `@poteto` to commit the review/status doc updates, present the 1-Screen Evidence Report, and request push approval.
