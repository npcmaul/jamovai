# Adversarial review - Milestone 3 Slice 3.5.c (Regression -> Correlation Matrix Click-to-Explain & 3 Micro-Fixes)

Verdict: **PASS** (no blocking findings)

Audited `HEAD`: `ffe257cbc5a29895acd254abaef3858c4902dced` (`feat/correlation-matrix-explain`).
Base: `8e0449a` (`feat/correlation-matrix-ui`).
Reviewer: `@interrogator` (fresh-context cross-family audit).
Scope & LoC: `17` files (`+966 / -92`); net production logic across `backend/app/` and `frontend/src/` is `398` LoC (`+483 / -85`), within the `<= 400` LoC budget; zero `.github/workflows/` edits.
Top Finding Fixed: None (first-pass `PASS`; verified `0` blocking findings across 18-target 1-to-1 `correlation.*` coverage, pair-scoped grounding and follow-up refinement preservation, `extra="forbid"` + `n < 2` singleton privacy, the 3 micro-fixes including 6-`test_id` `syntax.*` dispatch, Citrus zero-border SVG `<g>` / `<td>` highlight isolation, and live full-stack browser smoke with zero console diagnostics).

No production code was edited by this review; only `handoff/REVIEW.md`, `docs/ROADMAP.md`, and `docs/FEATURE_MAP.md` were updated.

## Verification artifacts (independently re-run sequentially against this `HEAD`)

| Gate | Command | Result |
|---|---|---|
| Backend lint | `cd backend && .venv/bin/ruff check app tests` | `PASS` (`All checks passed!`) |
| Backend tests | `cd backend && .venv/bin/pytest -q -W error::ResourceWarning` | `PASS` (`259 passed, 1 warning in 17.69s`; only pre-existing Starlette/`httpx2` deprecation, zero `ResourceWarning`) |
| Frontend types | `cd frontend && npx tsc --noEmit` | `PASS` (exit `0`) |
| Frontend tests | `cd frontend && npx vitest run` | `PASS` (`18` files, `80` tests; `CorrelationMatrix.test.tsx` `8/8`) |
| Frontend build | `cd frontend && npm run build` | `PASS` (`dist/assets/index-COmhBQuT.js` `497.63 kB` / gzip `137.15 kB`, CSS `34.87 kB` / gzip `7.76 kB`) |
| Hygiene | `bash /home/maul/Projects/github/npcmaul/agent-stack/scripts/verify-hygiene.sh --base origin/main --json /home/maul/Projects/github/jamovai` | `PASS` (`failures: 0`: whitespace, sensitive files, anti-cheating, suppressions, raw secrets all clean) |
| Comment/suppression audit | `comment-sicko` subagent across all 14 changed code/test files | `PASS` (`0` newly added comments, `0` docstrings, `0` lint/type suppressions, `0` workarounds) |
| Adversarial backend & DOM probes | Custom Python probe matrix (18 emitted frontend IDs vs `_resolve_key` -> `_CONCEPTS`, 5 depths + alt ELI5, NA/`0.0`/`-0.0`/`-0.0001`, `extra="forbid"`, 6-`test_id` `syntax.*` dispatch, `prompts.py` correlation + `normality_violated` guard, zero HTML `\0` attributes) | `PASS` (all assertions green) |
| Live full-stack browser smoke (isolated ports `8015` + `5173`, tab closed & both servers stopped and verified closed via `ss -tlnp`) | `Try` -> `Regression -> Correlation Matrix` -> `study_scores` `1 numeric variable` copy -> `Load Study Habits` -> `Ctrl+Click` Pearson `r` (`sleep_hours` vs `study_hours`) + `I don't understand` -> `Simpler` (`ELI5`) -> `More technical` -> `Ctrl+Click` heatmap tile `heatmap-cell-1-0` -> `Ctrl+Click` heatmap `<figcaption>` -> `Ctrl+Click` `Spearman's rho` option -> `Ctrl+Click` `Syntax Preview` -> enable `95% CI` & `Ctrl+Click` `95% CI` cell | `PASS`: zero console/React diagnostics, `0` `.rounded-2xl` cards, voice starts muted (`aria-pressed="false"`), ELI5 `18` words zero jargon, pair preserved across refinements, ONLY clicked `<g>` or `<td>` gets `data-explain-active="true"` with `outlineStyle: "none"` and `borderStyle: "none"`, no accidental option/syntax toggles on `Ctrl+Click`, `Syntax Preview` explains `Correlation Matrix` without `Independent Samples t-test` leak |

## Checklist audit summary

- **18-target 1-to-1 coverage & zero unmapped IDs:** All `18` `correlation.*` IDs emitted across `CorrelationOptionsPanel.tsx` (`8`), `CorrelationMatrixPane.tsx` (`8`), and `CorrelationHeatmapSVG.tsx` (`2`) resolve cleanly via `_resolve_key` in `correlation_fallback.py` into `_CONCEPTS` (zero fallback to `_GENERIC`), with `5` distinct depths (`0..4`) and `<= 45`-word zero-jargon ELI5 at `depth == 0` (both default and alternate `revision_step % 2 == 1`).
- **Pair-scoped grounding & refinement preservation:** `readFocusPair`, `summarizeCorrelation`, and `explainStore.ts` (`buildFollowUpPayload`) preserve clicked `(var_x, var_y)` and active correlation method across `I don't understand` / `Simpler` / `More technical` refinements, while matrix-wide targets (`correlation.option.*`, `correlation.plot.heatmap`, `syntax.preview`) keep `grouping_var == ""` and report matrix-level counts and strongest pair.
- **Edge cases & zero raw-row privacy:** `ConfigDict(extra="forbid")` rejects unknown keys on `ExplainAnalysisSummary` and `ExplainResultsSummary`; `n < 2` singleton cells suppress non-count `data-explain-value` in `CorrelationMatrixPane.tsx` and `CorrelationHeatmapSVG.tsx` and null out `corr_estimate`/`corr_p`/`corr_ci_*` in `contextAssembler.ts`; `None`/`NA` renders cleanly without `"None"`; `0.0` / `-0.0` / `-0.0001` normalize to `"0.000"` without being dropped as falsy; zero HTML `\0` attributes appear in JSX.
- **3 micro-fixes (`Q3: A`):**
  - `_explain_dataset_or_syntax` dispatches accurately across all `6` `test_id` values (`independent_ttest`, `descriptives`, `one_way_anova`, `paired_ttest`, `one_sample_ttest`, `correlation_matrix`) with zero `"by  using"` or stale t-test leaks, and `SyntaxPreviewButton` in `AnalysisChrome.tsx` wires `data-explain-id="syntax.preview"` across all `6` panes (`handoff/GARDENING_QUEUE.md` row `34` marked `WEEDED`).
  - `CorrelationMatrixPane.tsx` pluralizes `0 numeric variables` vs `1 numeric variable` accurately.
  - `inkForCorrelation` in `CorrelationHeatmapSVG.tsx` uses WCAG 2.1 relative luminance (`< 0.198`) to pick the higher-contrast ink (`0.55`, `-0.55`, `-0.65` -> `#111827`; `0.98`, `-0.70` -> `#ffffff`).
- **Citrus SVG highlight invariant:** Verified in CSS (`index.css`) and live computed styles that active `<td>` and `<g>` targets emit zero border/outline/ring highlights and isolate `data-explain-active="true"` via unique `(id, label)` matching (`<figure>` remains inactive when a lower-triangle `<g>` tile is selected, and vice versa).

## Non-blocking observations (optional cleanup in a future polish wave)

- `backend/app/explain/correlation_fallback.py:18,103`: `_METHODS = {"pearson", "spearman", "kendall"}` is defined twice in the same module (line `18` is shadowed by line `103`).
- `backend/app/explain/correlation_fallback.py:157,167,171`: `p = less than 0.001` becomes `"p equals less than 0.001"` after `sanitize_for_speech`; emitting `p < 0.001` (matching `p < .05` on line `180`) avoids the double phrasing when spoken.
- Minor cross-file constants (`METRIC_TITLES` vs `METHOD_LABEL` across `CorrelationHeatmapSVG.tsx` / `CorrelationMatrixPane.tsx`, and inline `pair.n >= 2` vs `MIN_NON_IDENTIFYING_GROUP_N`) could be shared during a future refactor.
- No new systemic anti-pattern (`Count >= 2`) was introduced; `handoff/GARDENING_QUEUE.md` required no new rows.

## Verdict

**PASS** at `ffe257cbc5a29895acd254abaef3858c4902dced`.

@poteto: Slice `S3.5.c` is updated to `PASS` in `docs/ROADMAP.md` and `docs/FEATURE_MAP.md`. Commit the review/status doc updates cleanly if desired, present the 1-Screen Evidence Report for `S3.5.c` to Maulana, and leave pushing to `origin` for explicit approval.
