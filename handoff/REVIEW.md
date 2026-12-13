# Adversarial re-review - Milestone 3 Slice 3.4 (T-Tests -> One Sample)

Verdict: **PASS** (no blocking findings)

Audited `HEAD`: `2c8499b4d3a9ce7f0d1570416a73bbf0fb27615c` (`feat/one-sample-ttest`).
Previous reviewed `HEAD`: `8d2b236192b46e043aba5ef952312a06e5a138a2` (`NEEDS_FIX`, 1 blocking finding).
Base: `8ed6438` (`7a8f12a` + roadmap/PR template commit).
Reviewer: `@interrogator` (fresh-context cross-family audit).
Fix diff: `7` files, `+156 / -10`.
Top Finding Fixed: Constant decimal samples (`[0.1, 0.1, 0.1]`) now detect zero spread via `float(np.ptp(values)) == 0.0` in `compute_sample_moments` and generated syntax instead of leaking float64 rounding dust into fabricated `t`/`p`/`Cohen's d` results.

No production code was edited by this review; only `handoff/REVIEW.md`, `docs/ROADMAP.md`, and `docs/FEATURE_MAP.md` were updated.

## Verification artifacts (independently re-run against this `HEAD`)

| Gate | Command | Result |
|---|---|---|
| Backend lint | `cd backend && .venv/bin/ruff check app tests` | `PASS` (`All checks passed!`) |
| Backend tests | `cd backend && .venv/bin/pytest -q -W error::ResourceWarning` | `PASS` (`252 passed, 1 warning in 18.37s`; only pre-existing Starlette/`httpx2` deprecation, zero `ResourceWarning`) |
| Frontend types | `cd frontend && npx tsc --noEmit` | `PASS` (exit `0`) |
| Frontend tests | `cd frontend && npx vitest run` | `PASS` (`17` files, `72` tests; `OneSampleTTest.test.tsx` `6/6`) |
| Frontend build | `cd frontend && npm run build` | `PASS` (`index-BIufUeEI.js 486.36 kB`, gzip `133.04 kB`; CSS `34.56 kB`) |
| Hygiene | `bash /home/maul/Projects/github/npcmaul/agent-stack/scripts/verify-hygiene.sh --base origin/main --json /home/maul/Projects/github/jamovai` | `PASS` (`failures: 0`: whitespace, sensitive files, anti-cheating, suppressions, raw secrets all clean) |
| Comment/suppression diff scan | `git diff 8d2b236..HEAD` | `PASS` (`0` added code comments, `0` docstrings, `0` suppressions) |
| Live backend smoke (isolated port `8015`, stopped on exit) | `GET /api/health`, `POST /api/analyze/one-sample-ttest` (`study_scores`, constant decimal `0.1 == 0.1` and `0.1 != 0.2`), generated syntax subprocess, `WS /ws/explain` | `PASS`: `study_scores` (`n=48`, `df=47`, `t=2.6419`, `p=0.01116`, `d=0.3813`, `shapiro_p=0.02772`, `0.96 ms`); `0.1 == 0.1` (`200`, `t=0.0`, `p=1.0`, `ci=[0.1, 0.1]`, `d=None`, `variable_sd=0.0`, syntax parity verified); `0.1 != 0.2` (`422`); `WS` ELI5 (`39` words) |

## Prior blocking finding: fixed at root cause

### 1. Constant decimal columns bypass zero-variance guard - FIXED

`backend/app/stats/primitives.py` now provides `compute_sample_moments(values)` which checks `if float(np.ptp(values)) == 0.0:` before computing `np.mean`/`np.std`, returning exact `mean = 0.0 if constant == 0.0 else constant`, `sd = 0.0`, and `se = 0.0`.
Both `compute_group_descriptives` (`primitives.py`) and `compute_one_sample_ttest` (`one_sample_ttest.py`) call `compute_sample_moments(values)`, and `generate_one_sample_ttest_syntax` (`syntax.py`) mirrors the same `float(np.ptp(sample)) == 0.0` guard.

Blast radius verified across all `compute_group_descriptives` callers (`descriptives.py` handles `n == 1` separately before calling it; `engine.py`, `anova.py`, `paired_ttest.py`, and `one_sample_ttest.py` enforce `n >= 2`).
Verified live on port `8015` and in direct edge-case probes (`[0.1, 0.1, 0.1]`, `[7.1, 7.1, 7.1]`, `[-0.0, -0.0, -0.0]`, `[1e-5, 1e-5, 1e-5]`):
- Equal case (`0.1 == 0.1`): HTTP `200`, `t = 0.0`, `p = 1.0`, `ci = [0.1, 0.1]`, `cohens_d = None`, `variable_sd = 0.0`, zero-SD note present, and generated Python syntax prints `t=0.000, df=2, p=1.00000, 95% CI=[0.10, 0.10]` and `Cohen's d: nan`.
- Unequal case (`0.1 != 0.2`): HTTP `422` (`Every observation is identical and differs from the test value; the one-sample t statistic is undefined.`).
- Regression test `test_one_sample_constant_decimal_column_and_syntax_parity` covers engine, HTTP `200`/`422`, and generated syntax subprocess execution.

## Non-blocking polish verified

- `backend/app/explain/one_sample_fallback.py`: `_fmt_value(0.0)` now formats non-p-value zero as `"0"` while `is_p_value and 0.0 <= value < 0.001` returns `"less than 0.001"`.
- `frontend/src/components/OneSampleTTestPane.tsx`: `!hasAnySection && notes.length === 0` prevents `"Enable at least one output option on the left."` from rendering above `Notes` when an enabled option produces a note-only result.

## Queued follow-ups (non-blocking for Slice 3.4)

- `handoff/GARDENING_QUEUE.md` retains the `LINT_BLOCKED` (`Count: 2`) entry to sweep `backend/app/stats/paired_ttest.py` onto `compute_sample_moments` in a gardening pass, and the `OPEN` (`Count: 1`) entry for pre-existing `_explain_dataset_or_syntax` hardcoded wording in `backend/app/explain/fallback.py`.

## Verdict

**PASS** at `2c8499b4d3a9ce7f0d1570416a73bbf0fb27615c`.

@poteto: Slice 3.4 is updated to `PASS` in `docs/ROADMAP.md` and `docs/FEATURE_MAP.md`. Present the 1-Screen Evidence Report (including the 1-line Top Finding Fixed above and live smoke proof) to Maulana for review and manual push from the host terminal.
