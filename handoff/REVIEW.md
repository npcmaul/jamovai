# Adversarial review - Milestone 3 Slice 3.5.b (Regression -> Correlation Matrix UI & Heatmap)

Verdict: **PASS** (no blocking findings)

Audited `HEAD`: `3c26159a4e5ca776ed8d3c51dae934ed81253105` (`feat/correlation-matrix-ui`).
Base: `327469d` (`feat/correlation-matrix-backend`).
Reviewer: `@interrogator` (fresh-context cross-family audit).
Scope & LoC: `18` files (`+1672 / -807`); net production logic in `frontend/src/` is `379` LoC (`+1182 / -803`, `0` edits in `backend/app/`), within the `<= 400` LoC budget; zero `.github/workflows/` edits.
Top Finding Fixed: None (first-pass `PASS`; verified `0` blocking findings across the 6-analysis `executeAnalysis`/`postJson`/`AnalysisChrome` refactor, lower-triangle `var_x`/`var_y` parity, multi-method `<tr>` key uniqueness, 15-variable cap and column reconciliation, stale `independent_ttest` explain guard, and live full-stack browser smoke with zero console diagnostics).

No production code was edited by this review; only `handoff/REVIEW.md`, `docs/ROADMAP.md`, and `docs/FEATURE_MAP.md` were updated.

## Verification artifacts (independently re-run sequentially against this `HEAD`)

| Gate | Command | Result |
|---|---|---|
| Frontend types | `cd frontend && npx tsc --noEmit` | `PASS` (exit `0`) |
| Frontend tests | `cd frontend && npx vitest run` | `PASS` (`18` files, `78` tests; `CorrelationMatrix.test.tsx` `6/6`) |
| Frontend build | `cd frontend && npm run build` | `PASS` (`dist/assets/index-sU_F66HU.js` `493.03 kB` / gzip `135.89 kB`, CSS `34.87 kB` / gzip `7.76 kB`) |
| Backend lint | `cd backend && .venv/bin/ruff check app tests` | `PASS` (`All checks passed!`) |
| Backend tests | `cd backend && .venv/bin/pytest -q -W error::ResourceWarning` | `PASS` (`256 passed, 1 warning in 23.20s`; only pre-existing Starlette/`httpx2` deprecation, zero `ResourceWarning`) |
| Hygiene | `bash /home/maul/Projects/github/npcmaul/agent-stack/scripts/verify-hygiene.sh --base origin/main --json /home/maul/Projects/github/jamovai` | `PASS` (`failures: 0`: whitespace, sensitive files, anti-cheating, suppressions, raw secrets all clean) |
| Comment/suppression audit | `comment-sicko` subagent across all 16 changed code/test files | `PASS` (`0` added code comments, `0` docstrings, `0` lint/type suppressions, `0` workarounds) |
| Live full-stack browser smoke (isolated ports `8015` + `5173`, tab closed & both servers stopped and verified closed via `ss -tlnp`) | `Try` -> `Regression -> Correlation Matrix` -> `study_scores` guidance -> `Load Study Habits (4 numeric vars)` -> full triad (`Pearson's r`, `Spearman's rho`, `Kendall's tau-b`, `Flag significant`, `N`, `95% CI`) -> `Syntax Preview` -> heatmap toggle off/on -> Spearman-only decoupling -> all-off -> sibling switches (`One-Sample`, `One-Way ANOVA`, `Descriptives`, `Independent Samples`) | `PASS`: zero console/React diagnostics, `0` `.rounded-2xl` elements, APA table (`0.980***`, `< .001`, `[0.958, 0.991]`, footnote), Citrus heatmap (`0.98***`), Pearson-CI note on Spearman-only, all-off note hiding table & heatmap, all sibling panes rendering cleanly |

## Checklist audit summary

- **Shared refactor blast radius (`workspaceStore.ts`, `api/client.ts`, `AnalysisChrome.tsx`):** Verified 1-to-1 behavioral equivalence across all `6` analyses (`independent_ttest`, `descriptives`, `one_way_anova`, `paired_ttest`, `one_sample_ttest`, `correlation_matrix`) for abort ownership, sequence guards, loading-without-flicker (`onStart`), validation errors, `postJson`, `AnalysisErrorAlert`, `SyntaxPreviewButton`, and `AnalysisNotes`.
- **Lower-triangle `var_x` / `var_y` parity:** `CorrelationMatrixPane.tsx` and `CorrelationHeatmapSVG.tsx` both index `${rowVar}\0${colVar}` for `colIdx < rowIdx`, matching `backend/app/stats/correlation.py` (`var_x = variables[i]`, `var_y = variables[j]` for `j < i`).
- **Multi-method `<tr>` key uniqueness:** `${rowVar}-${sub.method ?? "all"}-${sub.kind}` guarantees unique React keys across all combinations of Pearson/Spearman/Kendall + `report_significance` + `ci` + `report_n`, confirmed both in Vitest (`console.error` spy) and live browser smoke.
- **Approved `S3.5.b` design contract (`Q1: A, Q2: A, Q3: A`):** Verified Jamovi stacked sub-rows APA layout, diagonal `-`, blank upper triangle, `-0` normalization (`0.000`), `flag_significant` footnote, auto-selection of up to `4` numeric variables (`>= 2`), guidance card + 1-click `Load Study Habits (4 numeric vars)` on `study_scores`, zero unmapped `data-explain-id="correlation.*"` targets (`S3.5.c` queued in `docs/ROADMAP.md`), and early return in `contextAssembler.ts` preventing stale `independent_ttest` explain leaks.
- **15-variable cap & column reconciliation:** `MAX_CORRELATION_VARIABLES = 15` is enforced in both `workspaceStore.ts` and `CorrelationOptionsPanel.tsx`, and `updateVariableMetadata` + `reconcileSelectionsForColumns` remap renames and prune nominal-flipped columns while aborting stale requests on dataset switch.
- **Citrus UX & privacy invariants:** Zero `.rounded-2xl` outer cards, Citrus heatmap palette (`#2B3378` / `#ffffff` / `#0278C2`, `#f3f5f9` for `NA`), zero raw dataset rows sent or rendered in heatmap/explain, and zero added comments/suppressions.

## Non-blocking observations (for optional polish in `S3.5.c`)

- `frontend/src/components/CorrelationMatrixPane.tsx:81`: copy reads `has {numericColumns.length} numeric variable` (singular even when `0`); pluralizing `variable`/`variables` is a clean 1-line polish for `S3.5.c`.
- `frontend/src/components/CorrelationHeatmapSVG.tsx:130`: white text (`#ffffff`) activates at `Math.abs(est) >= 0.55`, where positive Cerulean (`#0278C2` blended at 55%) has lower contrast against white than `#111827`; switching ink via relative luminance (or raising the positive threshold) and tightening star spacing at `15` variables will improve mid-range readability in `S3.5.c`.
- No new systemic anti-pattern (`Count >= 2`) was introduced; `handoff/GARDENING_QUEUE.md` required no additions.

## Verdict

**PASS** at `3c26159a4e5ca776ed8d3c51dae934ed81253105`.

@poteto: Slice `S3.5.b` is updated to `PASS` in `docs/ROADMAP.md` and `docs/FEATURE_MAP.md`. Commit the review/status doc updates cleanly if desired, present the 1-Screen Evidence Report to Maulana, and leave pushing to `origin` for explicit approval.
