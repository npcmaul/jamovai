# Adversarial review - Milestone 2 Slice 2.3 (Variable Editor)

Verdict: **PASS** (Round 2 re-review)

Reviewer: `@interrogator` (fresh-context cross-family audit against `HEAD` `da08f10`).
Scope audited: `18` modified production/doc files and `3` untracked files (`backend/tests/test_variable_editor.py`, `frontend/src/components/VariableEditor.tsx`, `frontend/tests/VariableEditor.test.tsx`).

## Verification artifacts (independently re-verified sequentially)

| Gate | Command | Result |
|---|---|---|
| Backend lint | `cd backend && .venv/bin/ruff check app tests` | `PASS` (`All checks passed!`) |
| Backend tests | `cd backend && .venv/bin/pytest -v -W error::ResourceWarning` | `PASS` (`164 passed, 1 warning in 11.87s`; pre-existing Starlette `httpx2` deprecation warning only, zero `ResourceWarning`) |
| Frontend types | `cd frontend && npx tsc --noEmit` | `PASS` (exit `0`) |
| Frontend tests | `cd frontend && npm test -- --run` | `PASS` (`13` files, `53` tests in `3.58s`) |
| Frontend build | `cd frontend && npm run build` | `PASS` (`dist/assets/index-CPPPIgK2.js 416.84 kB`, `1.15s`) |
| Live smoke (`5173` proxy + `8015`) | Non-destructive uploaded CSV (`dose` with `0.00001`/`0.00002`, `score (mg/dL)` -> `post_score`), `\x7f` and whitespace-duplicate `422` checks, Descriptives + t-Test subprocess syntax parity, `study_scores` read-only check | `PASS` (`del_status=422`, `ws_dup_status=422`, `rename_ms=0.046`, `sci_ms=0.028`, `desc_ms=0.915`, `ttest_ms=2.074`, `rss_mib=128.7`, `study_scores` untouched) |
| Hygiene | `bash verify-hygiene.sh .` | `PASS` (`HYGIENE GATE: PASS`) |
| Comment audit | Diff + `3` untracked files | `PASS` (`0` newly introduced comments, docstrings, or suppressions; `0` rotted comments) |

## Round 1 blocking findings - verified resolved

1. **Atomic `VariableEditor` close and column-switch safety (`frontend/src/store/workspaceStore.ts:575-588`, `frontend/src/components/VariableEditor.tsx:117-123`):** `updateVariableMetadata` closes `editingVariableColumn` atomically inside `set(...)` only when `state.editingVariableColumn === prevName` and gates `variableError` writes on `state.editingVariableColumn === columnName`, while `VariableEditor.tsx` no longer invokes `onClose()` in its post-`await` continuation.
   Verified by re-running the Round 1 bug-proof probes (`F1a` stayed on `study_method`, `F1b` closed atomically without remounting an unlocked editor) and the new Vitest regression test (`frontend/tests/VariableEditor.test.tsx:679-789`).
2. **Independent t-Test Levene's table variable label (`frontend/src/components/ResultsPane.tsx:378-384`):** The Levene's table `Variable` cell now renders `formatVariableDisplay(analysis.dependent_var, columns)` with a raw-name `title` tooltip matching `DescriptivesPane.tsx:260-262`.
   Verified by re-running probe `F2` and `frontend/tests/VariableEditor.test.tsx`.
3. **Unified numeric `value_labels` resolution across scientific notation (`frontend/src/types/api.ts:32-121`, `frontend/src/components/VariableEditor.tsx:37-46,74-78`, `frontend/src/components/BoxplotSVG.tsx:227-228`, `frontend/src/components/DescriptivesPane.tsx:255-272,360-381,435`, `frontend/src/components/ResultsPane.tsx:482-489,543-552,576`):** `normalizeLevelKey` and `lookupValueLabel` (with `Object.hasOwn` guards and finite numeric equality normalizing `-0` to `0`) are shared across the grid, variable editor, tables, and boxplots.
   Verified by re-running probe `F3` (`0.00001` with `value_labels["1e-05"]` now renders `"Micro-dose"`), the new Vitest test (`frontend/tests/VariableEditor.test.tsx:791-859`), and the live `5173`/`8015` scientific-notation smoke check.

## Round 1 non-blocking observations - verified resolved

- `backend/app/schemas/dataset.py:18`: `_validate_clean_text` now rejects ASCII `DEL` (`ord(ch) == 127`) alongside `< 32` (`422` verified in pytest and live smoke).
- `backend/app/schemas/dataset.py:141-152`: `_validate_value_labels` now tracks `seen_keys` and rejects whitespace-colliding duplicate keys (`{"1": "Control", " 1 ": "Treatment"}`) with HTTP `422` (verified in pytest and live smoke).
- Both Slice 2.3 systemic patterns in `handoff/GARDENING_QUEUE.md` are marked `WEEDED`.

## Non-blocking wrap-up note

- Flip `docs/FEATURE_MAP.md:63` (`M2 - Slice 2.3`) from `IMPLEMENTED (VERIFYING)` to `VERIFIED` and re-run `verify-hygiene.sh .` before creating the atomic Slice 2.3 local commit.
