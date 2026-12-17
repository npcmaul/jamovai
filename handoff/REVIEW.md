# Adversarial re-review - Milestone 3 Slice 3.6.b (Frequencies -> Contingency Tables UI, APA Tables & Citrus Bar SVG)

Verdict: **NEEDS_FIX** (1 blocking finding: B3 not fixed, new zero-height stacked bars)

Audited `HEAD`: `291f17b6f6ff5033e472d89594767251a259f9aa` (`feat/chi-square-ui`), fix commit `291f17b`.
Base: `e1a49d1` (S3.6.a). Previous verdict: `NEEDS_FIX` at `a952d23` (B1-B3).
Reviewer: `@interrogator` (fresh-context cross-family audit).

Fix-commit footprint: `8` files, `+326 / -88`. Production `+62 / -62` (net `0`: backend `+2/-1`, store `+1`, pane `+1/-1`, SVG `+58/-60`), tests `+209`, review docs `+55/-26`. No new production features and no scope creep; the previous scope exception is unchanged.

No production code was edited by this review; only `handoff/REVIEW.md` and `handoff/GARDENING_QUEUE.md` were updated. `docs/ROADMAP.md` and `docs/FEATURE_MAP.md` remain at BUILDING / IN PROGRESS.

## Verification artifacts (independently re-run sequentially against this `HEAD`)

| Gate | Command | Result |
|---|---|---|
| Backend lint | `cd backend && .venv/bin/ruff check app tests` | `PASS` (`All checks passed!`) |
| Backend tests | `cd backend && .venv/bin/pytest -q -W error::ResourceWarning` | `PASS` (`265 passed, 1 warning in 26.62s`; pre-existing Starlette/`httpx2` only, `0 ResourceWarning`) |
| Frontend types | `cd frontend && npx tsc --noEmit` | `PASS` (exit `0`) |
| Frontend tests | `cd frontend && npx vitest run` | `PASS` (`19` files, `87` tests) |
| Frontend build | `cd frontend && npm run build` | `PASS` (pre-existing `>500 kB` chunk warning only) |
| Hygiene | `bash .../verify-hygiene.sh --base a952d23` | `PASS` (`5/5`: whitespace, sensitive files, anti-cheating, suppressions, raw secrets) |
| Backend plot-percent probe | `run_chi_square` with `bar_plot_mode="row_percent"`, `row_percentages=False`, then `bar_plot=False` | `PASS` (populated `53.3/46.7/16.7/83.3`; `None` x4 when plot off) |
| SVG geometry probe | Render `ChiSquareBarSVG` with `[[16,14],[5,25]]`, both layouts, inspect `rect` attributes (temporary probe, removed after run) | `FAIL` stacked: all four rects `height="0"`; grouped correct |

## Fix-by-fix audit

### B1 - Stale chi-square response aborted on dataset transitions: FIXED

- `"chi_square"` is now in `ALL_ANALYSES` (`workspaceStore.ts:309-317`), so `cancelInFlightAnalyses()` aborts it and bumps `analysisSeqs.chi_square` on `selectDataset`, `uploadCsv`, and `clearDataset`, and `resetForTests` now reseeds it.
- The regression test defers the `course_outcomes` response, switches to `other` while `activeAnalysis` is `correlation_matrix` (so no chi run bumps the seq), resolves the stale response, and asserts `chiSquareResult` stays `null`. Mechanism is sound and would fail without the list entry: after the clear, the deferred response would still match the unchanged sequence and repopulate the result.

### B2 - Row-percent plot mode independent of the cell toggle: FIXED

- Backend computes `row_percent` when `row_percentages` is on **or** (`bar_plot` and `bar_plot_mode == "row_percent"`) (`chi_square.py:63,71`). Probe at this HEAD returns populated percents with the cell toggle off and `None` when the plot is off.
- The pane now passes `cell.row_percent` through with no `?? 0` (`ChiSquarePane.tsx:279`), and the SVG skips `null`/`undefined` values instead of drawing zero-height bars. New pytest (per-row sums `== 100`) and Vitest (zero rendered bars for null data) cover both directions.

### B3 - Stacked scale and total label: NOT FIXED (blocking)

- The scale fix is correct: `scaleMax` comes from column sums when stacked, and the total label renders only in counts mode. On the `[[16,14],[5,25]]` fixture the axis now uses `40`, not `30`.
- **New defect in the rewrite:** `chi-square-ui` `ChiSquareBarSVG.tsx:95-97`:
  ```tsx
  const segTop = layout === "grouped" ? y(value) : y(cumulative + value);
  const segBottom = layout === "grouped" ? TOP + PLOT_H : y(cumulative + value);
  if (layout === "stacked") cumulative += value;
  ```
  For `layout="stacked"`, `segTop === segBottom`, so `height = Math.max(0, segBottom - segTop) === 0`. Every stacked rect is invisible. The pre-fix code used `y(cumulative)` as the segment bottom; the rewrite lost that.
- **Reproduced at this HEAD** by rendering the component with `values=[[16,14],[5,25]]`:
  - stacked counts: four rects, `height="0"` for all (`y` = `148`, `120.5`, `159`, `21.5`), titles still present;
  - grouped counts: heights `117.3`, `36.7`, `102.7`, `183.3` (unaffected).
- **Why the new test misses it:** `"sizes stacked bars by column totals..."` asserts only `y >= 16` and `y + height <= 236`. A zero-height rect satisfies both, so the suite is green on a chart that draws no bars.
- **Fix:** use the pre-increment cumulative for the bottom, e.g.
  ```tsx
  const segTop = layout === "grouped" ? y(value) : y(cumulative + value);
  const segBottom = layout === "grouped" ? TOP + PLOT_H : y(cumulative);
  if (layout === "stacked") cumulative += value;
  ```
  and strengthen the test to assert `height > 0` for every stacked rect, that the topmost segment starts at `y(columnTotal)`, and that the stack bottom reaches `TOP + PLOT_H` (or that the per-column heights sum to `y(0) - y(columnTotal)`).

## Non-blocking observations

- Stacked row-percent segments still encode row percentages that do not compose a column whole (the earlier `130.0%` total is now hidden, which removes the false label, but the stack remains a jamovi-parity display rather than a partition). Document or accept as intentional.
- `niceScaleMax` and integer-rounded tick labels are unchanged; small row-percent ranges can still repeat tick labels.
- Palette wrapping after 8 row levels and the 2px minimum grouped bar width at the 20x20 cap remain as before.

## Regression / gardening

`handoff/GARDENING_QUEUE.md` row for the stacked-bar pattern is updated: it now records the failed fix (zero-height rects) and requires a test that asserts visible height and stack extents, not just plot bounds. B1/B2 regressions are now covered by executable tests.

## Verdict

**NEEDS_FIX** at `291f17b6f6ff5033e472d89594767251a259f9aa`.

B1 and B2 hold under their original repros. B3's scale and label changes are right, but the rewrite makes every stacked bar zero-height, so the original stacking defect is not resolved. `docs/ROADMAP.md` and `docs/FEATURE_MAP.md` stay at BUILDING / IN PROGRESS; move them to `PASS` / `VERIFIED` only after the one-line geometry correction and the strengthened test pass a re-audit.
