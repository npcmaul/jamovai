# Adversarial review - Milestone 3 Slice 3.6.c (Frequencies -> Contingency Tables Click-to-Explain)

Verdict: **PASS**

Audited `HEAD`: `c59d4bfece2adee43861fa3e0357e6b69372aee1` (`feat/chi-square-explain`).
Base: `origin/main` (`37615dbcb598656c6aa58d5f856e6df244196c62`).
Reviewer: `@interrogator` (fresh-context cross-family audit).

**Top Finding Fixed:** First-pass `PASS` with zero blocking findings; verified all `37` emitted `chi_square.*` explain targets resolve to dedicated concepts (`0` generic fallback), singleton `observed < 2` masking holds across DOM/assembler/Pydantic, Cochran `2x2` vs `rxc` guidance is isolated from `normality_violated`, and net production footprint stays at `388` LoC (`<= 400`).

## Scope & Diff Footprint

- Cumulative `origin/main..c59d4bf`: `17` files changed, `+1618 / -424`.
- Net production LoC (`backend/app` + `frontend/src`): **`388` net LoC** (`+804 / -416`), strictly within the `<= 400` slice limit with zero scope exception needed.
- Zero `.github/workflows/` edits, zero added comments or docstrings, zero lint/type suppressions, and clean working tree before review doc updates.
- `backend/tests/test_descriptives.py:595` updated the invalid `test_id` fixture from `"chi_square"` to `"unknown_test"` because `"chi_square"` is now an accepted `ExplainAnalysisSummary.test_id` literal (valid contract update, not test weakening).

No production code was edited by this review; only `handoff/REVIEW.md`, `docs/ROADMAP.md`, and `docs/FEATURE_MAP.md` were updated.

## Verification Artifacts (Independently Re-Run Sequentially at `c59d4bf`)

| Gate | Command | Result |
|---|---|---|
| Hygiene | `bash /home/maul/Projects/github/npcmaul/agent-stack/scripts/verify-hygiene.sh --base origin/main .` | `PASS` (`5/5`: whitespace, sensitive files, anti-cheating, suppressions, raw secrets) |
| Workflow / comment / port audit | `git diff origin/main..HEAD` inspection + `ss -tlnp` (`8015`, `5173`) | `PASS` (`0` workflow edits, `0` new comments/docstrings/suppressions, `0` stray smoke ports) |
| Backend lint | `cd backend && .venv/bin/ruff check app tests` | `PASS` (`All checks passed!`) |
| Backend tests | `cd backend && .venv/bin/pytest -q -W error::ResourceWarning` | `PASS` (`268 passed, 1 warning in 25.32s`; pre-existing StarletteDeprecationWarning only, `0 ResourceWarning`) |
| Adversarial explain probe | Python probe extracting frontend `chi_square.*` IDs vs `_CONCEPTS`, `PLAIN`/`ELI5` jargon & word count, Cochran `2x2` vs `3x2`, `normality_violated` isolation, TTS `p < .001` | `PASS` (`37/37` IDs resolved, `0` jargon hits, `0` Mann-Whitney leak, TTS `"p less than 0.001"`) |
| Frontend types | `cd frontend && npx tsc --noEmit` | `PASS` (exit `0`) |
| Frontend Chi-Square tests | `cd frontend && npx vitest run tests/ChiSquare.test.tsx` | `PASS` (`10/10`, `0` React `act(...)` stderr warnings) |
| Frontend full tests | `cd frontend && npx vitest run` | `PASS` (`19` files, `90` tests) |
| Frontend build | `cd frontend && npm run build` | `PASS` (`1.81s`, pre-existing `>500 kB` chunk warning only) |

Live browser UI smoke was executed by `@poteto` on isolated ports `8015`/`5173` (verified stopped via `ss -tlnp`); independent audit re-ran all automated gates, the end-to-end FastAPI WebSocket `/ws/explain` test (`test_chi_square_ws_explain_end_to_end`), and the deterministic adversarial Python probe at `c59d4bf`.

## Adversarial Audit Findings

- **Target parity & 5-depth grounding (`PASS`):** Direct extraction across `ChiSquareOptionsPanel.tsx`, `ChiSquarePane.tsx`, and `ChiSquareBarSVG.tsx` confirmed all `37` emitted `chi_square.*` IDs resolve via `_resolve_key` into the `18` concepts in `_CONCEPTS` with zero generic fallback.
  All `5` depths (`0..4`) produce distinct text, ELI5 stays `<= 45` words with alternating analogies and zero forbidden jargon, `PLAIN` stays free of `FORBIDDEN_SIMPLE_JARGON_RULE` terms, and `p < .001` sanitizes cleanly to `"p less than 0.001"` for TTS.
- **Cochran guidance & prompt isolation (`PASS`):** `prompts.py` dict consolidation preserves existing analysis prompt rules across all 7 analyses (`268/268` pytest).
  Cochran violations direct `2x2` tables to Fisher's exact (`chi_fisher_p` or an instruction to enable it) and caution `rxc` tables on asymptotic chi-square reliability (`recommended_test: null`), while `normality_violated=True` never leaks Mann-Whitney onto `chi_square`.
- **Singleton privacy & zero-raw-row boundary (`PASS`):** `ExplainResultsSummary.chi_cell_observed` enforces `Field(default=None, ge=2)` alongside `ConfigDict(extra="forbid")`; `contextAssembler.ts` nulls all `chi_cell_*` numeric fields when `observed < 2`; `ChiSquarePane.tsx` and `ChiSquareBarSVG.tsx` omit `data-explain-value` for sparse cells (`observed < 2`) across all 5 metrics, both bar modes, and sparse row/column/grand totals (`count < 2`).
- **UX, refinements & S3.6.b micro-polish (`PASS`):** `Ctrl/Cmd+Click` guards prevent state mutation on swap, segmented mode/layout buttons, and controls; bar `<rect>` clicks activate only `chi_square.plot.bar` (not the enclosing `<figure>`); `explainStore.ts` preserves `[chi_cell_row, chi_cell_col]` across refinement steps; `fallback.py` dispatches `syntax.*` for all 7 analyses; and the prior React `act(...)` stderr warning in `ChiSquare.test.tsx` is gone.

## Non-Blocking Observations

- Synthetic partial payloads with `chi_n_rows=None` or `chi_n_cols=None` can interpolate `(NonexNone)` or `2xNone` in `backend/app/explain/chi_square_fallback.py:245,303` (unreachable from real `ChiSquareResponse`, where both dimensions are required integers `>= 2`).
- `ChiSquarePane.tsx` tags every `AnalysisNotes` item with `chi_square.diagnostics.cochran`; if non-Cochran table notes later need distinct explanations, split by note kind in a future slice.
- No new systemic anti-patterns observed; `handoff/GARDENING_QUEUE.md` remains unchanged.

## Verdict

**PASS** at `c59d4bfece2adee43861fa3e0357e6b69372aee1`.
Updated `docs/ROADMAP.md` (`S3.6.c -> PASS`) and `docs/FEATURE_MAP.md` (`Slice 3.6.c -> VERIFIED`).
Ready for `@poteto` to commit the review/status doc updates, present the 1-Screen Evidence Report, and request push approval.
