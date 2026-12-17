# Adversarial review - Milestone 4 Slice 4.0 (Hardening & Gardening Wave)

Verdict: **PASS**

Audited `HEAD`: `ea1a222ff1cf066f1cbb1353c753d536fff89e1d` (`feat/m4-hardening`).
Base: `origin/main` (`9b95ca0543a06cedde545b46f2af980fd1b39d2c`).
Previous audited SHA (`NEEDS_FIX`): `ac4615a37fab33b2189492291b5c23083341f3df`.
Reviewer: `@interrogator` (fresh-context cross-family audit).

**Top Finding Fixed:** Closed both `ac4615a` blocking gaps by guarding One-Way ANOVA (`anova.py` + `generate_one_way_anova_syntax`) against `[0.1, 0.1, 0.1]` float64 dust (eliminating fabricated `F = 3.0`, `eta_sq = 0.5`, `F = 6.23e+31`, and residual Shapiro `p = 0.037`) and tightening `test_s40_hardening_contracts.py` to scan all analysis-prefixed literals (`chi_square.control.rows`/`columns`) plus spread helpers (`ex`/`optEx`).

## Scope & Diff Footprint

- Cumulative `origin/main..ea1a222`: `25` files changed, `+1107 / -354`.
- Net production LoC (`backend/app` + `frontend/src`): **`+109` net LoC** (`+211 / -102` across `11` files), strictly within the `<= 400` slice limit with zero scope exception needed.
- Zero `.github/workflows/` edits, zero added comments or docstrings, zero lint/type suppressions, and zero stray smoke ports (`8015`/`5173` clear via `ss -tlnp`; `8088` untouched).

No production code was edited by this review; only `handoff/REVIEW.md`, `docs/ROADMAP.md`, and `docs/FEATURE_MAP.md` were updated.

## Verification Artifacts (Independently Re-Run Sequentially at `ea1a222`)

| Gate | Command | Result |
|---|---|---|
| Hygiene | `bash /home/maul/Projects/github/npcmaul/agent-stack/scripts/verify-hygiene.sh --base origin/main /home/maul/Projects/github/jamovai` | `PASS` (`5/5`: whitespace, sensitive files, anti-cheating, suppressions, raw secrets; re-verified after doc updates) |
| Workflow / comment / port audit | `git diff origin/main..HEAD` inspection + `ss -tlnp` (`8015`, `5173`, `8088`) | `PASS` (`0` workflow edits, `0` new comments/docstrings/suppressions, `0` stray smoke ports) |
| Backend lint | `cd backend && .venv/bin/ruff check app tests` | `PASS` (`All checks passed!` with `PGH003`/`PGH004`/`RUF100`) |
| Backend tests | `cd backend && .venv/bin/pytest -q -W error::ResourceWarning` | `PASS` (`271 passed, 1 warning in 28.39s`; pre-existing StarletteDeprecationWarning only, `0 ResourceWarning`) |
| Adversarial backend probes | Broad frontend explain-ID literal diff (`0` missed of `115` broad / `175` collected), spread-helper negative check, mixed constant+varying ANOVA engine/syntax subprocess parity, and `-0.0` constant ANOVA probe | `PASS` (`0` missed IDs, scanner negative checks PASS, exact engine/syntax parity) |
| Frontend audit | `cd frontend && npm audit` | `PASS` (`found 0 vulnerabilities`) |
| Frontend types | `cd frontend && npx tsc --noEmit` | `PASS` (exit `0`) |
| Frontend tests | `cd frontend && npx vitest run` | `PASS` (`19` files, `98` tests on Vitest `4.1.12`) |
| Frontend build | `cd frontend && npm run build` | `PASS` (`1.47s`, pre-existing `>500 kB` chunk warning only) |

Live HTTP/WS smoke on isolated port `8015` (equal `[0.1]*3` ANOVA HTTP `200`, unequal `[0.1]*3/[0.2]*3/[0.3]*3` ANOVA HTTP `422`, paired constant-decimal HTTP `422`, and ANOVA `/ws/explain` keys) was executed by `@poteto` (verified stopped via `ss -tlnp`); independent audit re-ran all automated gates and adversarial Python engine/subprocess probes at `ea1a222`.

## Adversarial Audit Findings (All Resolved)

- **B1 resolved (`PASS`):** `backend/app/stats/anova.py` (`_fisher_row`, `_welch_row`, `_tukey_rows`, `_games_howell_rows`, `_levene`, `_shapiro`, `compute_one_way_anova`) and `backend/app/stats/syntax.py` (`generate_one_way_anova_syntax`, plus `generate_paired_ttest_syntax` polish) now use `compute_sample_moments` / `float(np.ptp(...)) == 0.0`.
  Equal constant decimals (`[0.1]*3` across 3 groups) yield exact `F = 0.0, p = 1.0, eta_sq = 0.0, omega_sq = 0.0`, `Levene = 0.0 (p = 1.0)`, `Shapiro residuals W = 1.0 (p = 1.0)`, and `Tukey diff = 0.0 (p = 1.0)` in both engine and generated syntax.
  Unequal constant decimals (`[0.1]*3, [0.2]*3, [0.3]*3`) raise `ValueError` for Fisher's F and yield exact `W = 1.0, p = 1.0, violated = False` in `_shapiro`.
  Mixed constant + varying ANOVA and `-0.0` constant groups also match exactly between engine and generated subprocess output.
- **B2 resolved (`PASS`):** `backend/tests/test_s40_hardening_contracts.py` now scans all `EXPLAIN_PREFIXES` string literals across `frontend/src` (`115/115` broad literals captured, `0` missed, explicitly asserting `chi_square.control.rows` and `chi_square.control.columns`), enforces registration of object-literal spread helpers via `OBJECT_EXPLAIN_ID_RE` / `KNOWN_SPREAD_HELPERS`, and validates dynamic first arguments to `ex(...)`/`optEx(...)` against `KNOWN_DYNAMIC_PATTERNS`.
- **Ruff suppression lock & 11-suppression sweep (`PASS`):** `PGH003`, `PGH004`, and `RUF100` enabled in `backend/pyproject.toml`, all `11` legacy `# type: ignore`/`# noqa` suppressions swept cleanly, and `test_no_python_lint_or_type_suppressions_in_backend` enforces zero suppressions across `backend/app` and `backend/tests`.
- **Missing ANOVA fallback keys (`PASS`):** `anova.results.welch.df1 -> "df1"` and `anova.assumptions.shapiro.group -> "shapiro"` resolve in `anova_fallback.py` with `<= 45`-word zero-jargon ELI5.
- **`ALL_ANALYSES` abort matrix, Zustand test reset & `npm audit` (`PASS`):** `ANALYSIS_REGISTRY satisfies Record<AnalysisId, true>` enforces compile-time exhaustiveness, `resetForTests()` restores pristine actions via `INITIAL_WORKSPACE_STATE`, `it.each(ALL_ANALYSES)` verifies real `/api/analyze/` abort signals and stale-response blocking across all 7 analyses, and `vitest@^4.1.12` clears all `npm audit` vulnerabilities (`0`).
- **M4 planning & gardening archive (`PASS`):** `handoff/BRIEF.md` (`40 <= 55` lines), `docs/ROADMAP.md` (`36 <= 60` lines), `docs/archive/BRIEF_M3.md`, and `docs/archive/GARDENING_QUEUE_WEEDED.md` (5 completed rows archived) are clean and consistent; no new systemic anti-patterns need adding to `handoff/GARDENING_QUEUE.md`.

## Verdict

**PASS** at `ea1a222ff1cf066f1cbb1353c753d536fff89e1d`.
Updated `docs/ROADMAP.md` (`S4.0 -> PASS`) and `docs/FEATURE_MAP.md` (`Slice 4.0 -> VERIFIED`).
Ready for `@poteto` to commit the review/status doc updates, present the 1-Screen Evidence Report, and request push approval.
