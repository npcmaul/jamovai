# Adversarial review: Milestone 2 Slice 2.1 (Exploration Descriptives)

**Verdict:** `PASS`
**Reviewer:** `@interrogator` (Gemini 4 Neon XHigh, fresh adversarial re-audit)
**Date:** `2026-12-11`
**Scope:** 19 modified files and 10 untracked files in working tree against `HEAD` (`1d702a8`), re-audited after all 5 blocking findings and comment cleanup from round 1.

## Intent

Slice 2.1 adds Exploration Descriptives to JamovAI across built-in `study_scores.csv` and uploaded CSV files.
It must support optional split-by grouping, APA descriptive and Shapiro-Wilk tables, interactive SVG boxplots, subprocess-verified Python syntax matching API outputs, and `Ctrl/Cmd+Click` explanations across depths `0` to `4` (`<= 45` words zero-jargon ELI5 at depth `0`) with zero raw-row leaks and zero regressions in Milestone 1 tests.

## Round 2 verification of all 5 round-1 blocking findings

1. **Singleton (`n = 1`) privacy leak: RESOLVED (proven).**
   `frontend/src/components/DescriptivesPane.tsx:242-255` omits `data-explain-value` on non-count cells whenever `row.n < 2`.
   `backend/app/schemas/explain.py:43` structurally enforces `n: int = Field(ge=2)` on `ExplainGroupSummary`.
   Adversarial Vitest probe clicking every cell in an `n = 1` row (`Mean`, `Median`, `Min`, `Max`, `Q1`, `Q3`, `IQR`, `N`, `Missing`) confirmed zero occurrences of `4242.5731` or `4242.57` on the wire, and Pydantic rejected `ExplainGroupSummary(name="Solo", n=1, ...)`.

2. **Generated Python syntax reproducibility and numeric group canonicalization: RESOLVED (proven).**
   `backend/app/stats/primitives.py:10-21` defines `canonical_group_key`, shared by `backend/app/stats/descriptives.py:58` and `backend/app/stats/engine.py:82`.
   `backend/app/stats/syntax.py:9-47` centralizes `_csv_preamble_lines` so both Descriptives and Independent t-test scripts strip `csv.DictReader` header keys and apply matching `group_key` normalization.
   Subprocess probes passed with exact API parity across padded headers (`" grp , score "`), numeric splits (`1.00`/`2.00`, `01`/`02`, mixed `1`/`1.0`, signed zero `-0.0`/`0`/`0.0`, `1.50`/`1.5`), categorical `NA`, and padded numeric Independent t-test CSVs.

3. **Fallback statistical accuracy and `dataset.*` / `syntax.*` routing: RESOLVED (proven).**
   `backend/app/explain/descriptives_fallback.py:283-339,483-488` separates `shapiro_w` (0-to-1 curve fit scale, referring to the `p` column for `< .05`) from `shapiro_p`, and `_fmt_value` (`descriptives_fallback.py:459-472`) restricts `"less than 0.001"` to positive p-values while preserving `-0.0004`.
   `backend/app/explain/fallback.py:809-813` dispatches `dataset.*` and `syntax.*` before analysis-specific dispatch, with Descriptives wording for `syntax.*` when `test_id == "descriptives"`.
   Probes verified all 16 concepts stay at `<= 45` words at depth `0` even with worst-case formatted values.

4. **ELI5 prompt contradiction on `normality_violated`: RESOLVED (proven).**
   `backend/app/explain/prompts.py:177-200` adds `is_eli5` and `is_simplifying` branches inside the Descriptives normality block with zero forbidden jargon (`Shapiro`, `median`, `IQR`).
   Probes verified both ELI5 and simplifying prompts emit jargon-free `ACTIVE SHAPE NOTE` lines when `normality_violated` is true.

5. **Cross-dataset race and hidden load errors in `workspaceStore.ts`: RESOLVED (proven).**
   `frontend/src/store/workspaceStore.ts:91-102` centralizes `cancelInFlightAnalyses()` across `clearDataset`, `selectDataset`, `uploadCsv`, and `resetForTests`, and `selectDataset` (`workspaceStore.ts:287-293`) sets both `analyzeError` and `descriptivesError` while clearing both results on failure.
   `frontend/src/api/client.ts:31-42` formats array-shaped FastAPI 422 `detail` messages.
   Adversarial Vitest probes verified both race directions (in-flight Descriptives and mirror in-flight t-test during tab and dataset switches), failed `selectDataset` error visibility, and 422 array error formatting.

6. **Comment and type cleanup: RESOLVED.**
   `ExplanationDepth(IntEnum)` replaced magic `int` depth in `schemas/explain.py`, `fallback.py:24`, and `descriptives_fallback.py:499,535`.
   All 9 newly added Slice 2.1 narration docstrings were removed (zero comments/docstrings in all 10 new files), and the 3 rotted comments (`syntax.py:1`, `fallback.py:25-32`, `contextAssembler.ts:119-123`) were updated cleanly.

## Verification artifacts (independently re-run sequentially on final tree)

| Gate | Command | Result |
|---|---|---|
| Backend lint | `cd backend && .venv/bin/ruff check app tests` | `PASS` (`All checks passed!`) |
| Backend tests | `cd backend && .venv/bin/pytest -v -W error::ResourceWarning` | `PASS` (`152 passed, 1 warning in 27.18s`) |
| Frontend types | `cd frontend && npx tsc --noEmit` | `PASS` (exit `0`) |
| Frontend tests | `cd frontend && npm test -- --run` | `PASS` (`11` files, `39` tests in `7.21s`) |
| Frontend build | `cd frontend && npm run build` | `PASS` (`396.05 kB` bundle in `3.97s`) |
| Live smoke (`8015`) | `uvicorn` on `127.0.0.1:8015` + `study_scores` + padded/numeric upload + syntax subprocess + `WS /ws/explain` `descriptives.shapiro.w` ELI5 | `PASS` (`study_compute_ms=5.138`, `upload_compute_ms=0.832`, `ws_words=24`, `rss_mib=127.9`) |
| Hygiene | `bash verify-hygiene.sh .` | `PASS` (zero new suppressions, zero anti-cheating markers) |

## Blast radius summary

- **The one safety fact it depends on:** Milestone 1 t-test parity, SQLite resource teardown, cross-dataset store isolation, and zero-raw-row LLM privacy hold simultaneously.
- **Status:** **Proven at Step 4 and Step 5** across all 152 backend tests (`-W error::ResourceWarning`), all 39 frontend tests, adversarial cross-dataset and `n = 1` probes, and live port-8015 smoke (`127.9 MiB` RSS).
- **Non-blocking notes for commit wrap-up:**
  - Update `docs/FEATURE_MAP.md:61` status from `IMPLEMENTED (VERIFYING)` to `VERIFIED` (`152/152` pytest, `39/39` vitest) in the atomic commit.
  - Optional future micro-polish: `_fmt_value` in `backend/app/explain/descriptives_fallback.py:464` checks `0.0 < value < 0.001`; using `0.0 <= value < 0.001` handles extreme scipy underflow `p == 0.0` identically to `"< .001"`.
  - Pre-existing Milestone 1 `_explain_*` private helpers in `backend/app/explain/fallback.py` still carry `depth: int` signatures and legacy suppressions tracked in `handoff/GARDENING_QUEUE.md`.
