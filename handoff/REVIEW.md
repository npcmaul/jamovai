# Adversarial review - Milestone 3 Slice 3.5.a (Regression -> Correlation Matrix Backend)

Verdict: **PASS** (no blocking findings)

Audited `HEAD`: `d8ff93cd513c45e3995566a5a4517b0d31f4144d` (`feat/correlation-matrix-backend`).
Base: `f81bb9b` (`feat/one-sample-ttest`).
Reviewer: `@interrogator` (fresh-context cross-family audit).
Scope & LoC: `11` files (`+823 / -13`); net production logic in `backend/app/` is `389` LoC (`+396 / -7`), within the `<= 400` LoC budget; zero `.github/workflows/` edits.
Top Finding Fixed: None (first-pass `PASS`; verified `0` blocking findings across SciPy triad parity, constant-decimal `np.ptp` guards, option decouplings, syntax subprocess parity, built-in dataset safety, and strict `extra="forbid"` schemas).

No production code was edited by this review; only `handoff/REVIEW.md`, `docs/ROADMAP.md`, and `docs/FEATURE_MAP.md` were updated.

## Verification artifacts (independently re-run sequentially against this `HEAD`)

| Gate | Command | Result |
|---|---|---|
| Backend lint | `cd backend && .venv/bin/ruff check app tests` | `PASS` (`All checks passed!`) |
| Backend tests | `cd backend && .venv/bin/pytest -q -W error::ResourceWarning` | `PASS` (`256 passed, 1 warning in 20.59s`; only pre-existing Starlette/`httpx2` deprecation, zero `ResourceWarning`) |
| Frontend types | `cd frontend && npx tsc --noEmit` | `PASS` (exit `0`) |
| Frontend tests | `cd frontend && npx vitest run` | `PASS` (`17` files, `72` tests) |
| Hygiene | `bash /home/maul/Projects/github/npcmaul/agent-stack/scripts/verify-hygiene.sh --base origin/main --json /home/maul/Projects/github/jamovai` | `PASS` (`failures: 0`: whitespace, sensitive files, anti-cheating, suppressions, raw secrets all clean) |
| Comment/suppression audit | `comment-sicko` subagent across all 8 changed code/test files | `PASS` (`0` added code comments, `0` docstrings, `0` lint/type suppressions, `0` workarounds) |
| Adversarial edge probes | Direct engine + `-W error` subprocess syntax across 17 cases + 15 sub-1.0 float64 collinear CI cases | `PASS` (collinear decimals `0.1`/`0.3`/`-0.3`/`1.1`, ties, `n=3` CI suppression, `-0.0` constant, zero correlation, `1e-200`/`1e200`, all-off, sparse `n=0` syntax short-circuit, special quotes/braces in column names, `15`-variable `105`-pair matrix all clean) |
| Live backend smoke (isolated port `8015`, stopped & verified closed on exit) | `GET /api/health`, `GET /api/datasets`, `POST /api/analyze/correlation-matrix`, `POST /api/datasets/upload`, subprocess `-W error` syntax | `PASS`: `datasets=[study_scores(48), study_habits(30)]`; `study_habits` 4-var triad `200` (`6` pairs, `heatmap=pearson`, `strongest=exam_score vs practice_score (0.9802)`, `sig=3/6`, `6.806 ms`, `24`-line syntax clean); Spearman decoupled `200` (`0.9141 ***`, `p_value=None`, `heatmap=spearman`, Pearson-CI note); Kendall-only `200` (`0.7563`, `heatmap=kendall`); all-off `200`; uploaded `const_corr.csv` (`0.1` constant) `200` (`estimate=None`, constant note, syntax `NA` clean); error paths `all_sparse=422`, `categorical=422`, `duplicate=422`, `one_var=422`, `unknown_ds=404`, `extra_field=422` |

## Checklist audit summary

- **SciPy parity:** `backend/app/stats/correlation.py` matches `scipy.stats.pearsonr` (plus `confidence_interval(0.95)` clamped to `[-1.0, 1.0]`), `scipy.stats.spearmanr`, and `scipy.stats.kendalltau(..., variant="b")` in Jamovi lower-triangle order with `*`/`**`/`***` thresholds and primary-metric `diagnostics`.
- **Constant decimal & sparse edge handling:** Both `correlation.py` and `generate_correlation_syntax` check `n < 3 or float(np.ptp(...)) == 0.0` before calling SciPy, avoiding `ConstantInputWarning` on `[0.1, 0.1, 0.1, 0.1]` and `-0.0` under `-W error`, suppressing Pearson CI at `n = 3`, handling `|r| == 1.0` and sub-1.0 float64 collinearity cleanly at `n >= 4`, short-circuiting `n = 0` before array slicing in syntax, and rejecting all-sparse inputs with HTTP `422`.
- **Option decouplings:** Verified `spearman=True` + `pearson=False` + `report_significance=False` + `flag_significant=True` + `ci=True`, Kendall-only, `heatmap=False`, and all 3 coefficients disabled across both API responses and generated syntax.
- **Built-in dataset safety:** `study_scores` (`48` rows) remains at index `0`, `study_habits` (`30` rows, `4` numeric columns + `2` metadata/grouping columns) is loaded at index `1`, both sit in `_builtin_ids` surviving LRU upload eviction, and `frontend/src/store/workspaceStore.ts` remains unaffected.
- **Boundaries & LoC guard:** All `7` Pydantic schemas in `backend/app/schemas/correlation.py` enforce `ConfigDict(extra="forbid")`, net production LoC is `389 <= 400`, and `0` comments/docstrings/suppressions were added.

## Non-blocking observations

- Pre-existing narration comment adjacent to the updated assertion at `backend/tests/test_slice15_remediation.py:117` still mentions only `study_scores`; remove it the next time that test file is touched.
- Genuinely non-constant near-constant float64 inputs (for example `[1e10, 1e10 + 1e-6, 1e10, 1e10]`) continue to surface SciPy's standard `NearConstantInputWarning`, which is appropriate for ill-conditioned non-constant data.
- No new systemic anti-pattern (`Count >= 2`) was introduced; `handoff/GARDENING_QUEUE.md` required no additions.

## Verdict

**PASS** at `d8ff93cd513c45e3995566a5a4517b0d31f4144d`.

@poteto: Slice `S3.5.a` is updated to `PASS` in `docs/ROADMAP.md` and `docs/FEATURE_MAP.md`. Commit the review/status doc updates cleanly if desired, present the 1-Screen Evidence Report to Maulana, and leave pushing to `origin` for explicit approval / host terminal execution.
