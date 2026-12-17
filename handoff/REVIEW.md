# Adversarial review - Milestone 4 Slice 4.1 (Independent Samples Non-Parametric Parity: Mann-Whitney U)

Verdict: **PASS**

Audited `HEAD`: `b345f97dc3a0923cfee300c0ab73d7b887daed54` (`feat/mann-whitney`).
Base: `origin/main` (`84ca471d8810562bbea973bdff24cdb75c33757f`).
Reviewer: `@interrogator` (fresh-context cross-family audit).

**Top Finding Fixed:** First-pass `PASS` with zero blocking defects; audited exact vs large-N bisection Hodges-Lehmann shift & 95% CI parity (`n1 > n2` and `n1 <= n2`), zero-variance/constant-decimal guards, all 336 Mann-Whitney/Shapiro explain combinations (`0` jargon or `> 45`-word leaks), and non-polluting cross-analysis prompts (`NB1`/`NB2` minor polish logged below).

## Scope & Diff Footprint

- Cumulative `origin/main..b345f97`: `27` files changed, `+1216 / -168`.
- Net production LoC (`backend/app` + `frontend/src`): **`+384` net LoC** (`+540 / -156` across `14` files), strictly within the `<= 400` atomic slice limit with zero scope exception needed.
- `docs/ROADMAP.md` (`39 <= 60` lines): updated `S4.1` and inserted locked `EN/ID` bilingual queue (`S4.2.a`, `S4.2.b`), renumbering `S4.3`-`S4.5.c` and recording locked `Q1: A / Q2: A / Q3: A` specs.
- Zero `.github/workflows/` edits, zero lint/type suppressions, zero anti-cheating markers, zero workaround comments, and zero stray smoke ports (`8015`/`5173` clear via `ss -tlnp`; `8088` untouched).

No production code was edited by this review; only `handoff/REVIEW.md`, `docs/ROADMAP.md`, and `docs/FEATURE_MAP.md` were updated.

## Verification Artifacts (Independently Re-Run Sequentially at `b345f97`)

| Gate | Command | Result |
|---|---|---|
| Hygiene | `bash /home/maul/Projects/github/npcmaul/agent-stack/scripts/verify-hygiene.sh --base origin/main /home/maul/Projects/github/jamovai` | `PASS` (`5/5`: whitespace, sensitive files, anti-cheating, suppressions, raw secrets; re-verified after doc updates) |
| Workflow / comment / port audit | `git diff origin/main..HEAD` inspection + `ss -tlnp` (`8015`, `5173`, `8088`) | `PASS` (`0` workflow edits, `0` suppressions/workaround comments, `0` stray smoke ports) |
| Backend lint | `cd backend && .venv/bin/ruff check app tests` | `PASS` (`All checks passed!`) |
| Backend tests | `cd backend && .venv/bin/pytest -q -W error::ResourceWarning` | `PASS` (`289 passed, 1 warning in 27.63s`; pre-existing StarletteDeprecationWarning only, `0 ResourceWarning`) |
| Adversarial Python probes | 11 Hodges-Lehmann bisection cases (`n1 > n2`, `n1 <= n2`, heavy ties, constant decimals, `200_000`/`200_400` threshold, `1e9` scale), 64 small-N CI combos (`3..10 x 3..10`), `-0.0` constant, unequal constant MW-only & large-N (`951` rows, `8.31 ms`) syntax subprocess parity, and `336` explain fallback combos | `PASS` (`<= 1e-12` rel/abs vs exact outer diffs, `0` `-0.0`, exact subprocess parity, `0` jargon or `> 45`-word failures) |
| Frontend types | `cd frontend && npx tsc --noEmit` | `PASS` (exit `0`) |
| Frontend tests | `cd frontend && npm test -- --run` | `PASS` (`19` files, `102` tests) |
| Frontend build | `cd frontend && npm run build` | `PASS` (`1641` modules, `1.52s`, pre-existing `> 500 kB` chunk warning only) |

Live HTTP/WS smoke on isolated port `8015` (`study_scores` MW, skewed CSV normality recommendation, constant-equal `[0.1]*3`, constant-unequal MW-only, and `/ws/explain` on `rank_biserial_r` + `shapiro.badge`) was executed by `@poteto` at `b345f97` (verified stopped via `ss -tlnp`); independent audit re-ran all automated gates and adversarial Python/subprocess probes at `b345f97`.

## Adversarial Audit Checks

- **Statistical correctness & syntax parity (`PASS`):** `engine.py` (`U = min(U1, n1*n2 - U1)`, two-sided `p`, all-equal constant guard, `r_rb = (2*U1)/(n1*n2) - 1` signed `g1 - g2`, `normality_violated -> recommended_test="mann_whitney"`), `primitives.py` (`compute_hodges_lehmann_ci` exact `<= 200_000` + `O(n)` bisection `> 200_000`, small-N `None` CI when `k_ci < 1`), and `syntax.py` match across every probed edge case (including `n1 > n2` bisection and MW-only option independence, avoiding the `GARDENING_QUEUE.md` effect-size toggle coupling pattern).
- **UI, APA layout & Click-to-Explain (`PASS`):** `TTestOptionsPanel.tsx` and `ResultsPane.tsx` preserve the pure-white APA table (dynamic headers, `—` for `df`/`SE`/small-N CI, `d =` vs `r_rb =` when combined, `Recommended` highlight), render the Shapiro-Wilk Normality Violation badge with 1-click `Enable Mann-Whitney U` button (`Ctrl/Cmd+Click` explains without toggling), and wire all `7` new `data-explain-id` targets (`ttest.option.mann_whitney`, `ttest.results.mann_whitney.{u,p,hl_diff,ci,rank_biserial_r}`, `ttest.assumptions.shapiro.badge`) through `test_s40_hardening_contracts.py` and `SEED_STATIC_CONCEPTS`.
- **Privacy & non-polluting prompts (`PASS`):** All `6` new `ExplainResultsSummary` fields stay scalar under `ConfigDict(extra="forbid")`, raw rows remain blocked, and `prompts.py` scopes Mann-Whitney ELI5 suppression to independent t-tests without leaking into the other `6` analyses.

## Non-Blocking Polish Notes (No Action Required for Merge)

- **NB1 (`backend/app/explain/fallback.py` `_explain_cohens_d` under MW-only mode):** When both `student_t` and `welch_t` are unchecked (`mann_whitney=true, cohens_d=true`), `Ctrl/Cmd+Click` on the shared `ttest.option.cohens_d` checkbox reads `res.cohens_d` (`None`) and says `"not computed"` instead of citing active `res.rank_biserial_r` (clicking the `r_rb` table cell works cleanly).
- **NB2 (`backend/app/explain/fallback.py:427`):** Depth-1 `"u"` fallback (`"counts how often one group outranks {avgs}"`) reads slightly awkwardly when expanded (`"outranks Crammed (...) and Spaced (...)"`); `"outranks the other between {avgs}"` would read more naturally.
- **NB3 (`backend/app/stats/primitives.py:219-221`):** Uses the standard untied Hollander-Wolfe normal critical rank (`floor(n1*n2/2 - z*sigma + 0.5)`) rather than tie-adjusted variance or exact `qwilcox` lookup; acceptable for JamovAI's Pure Python `< 10 ms` parity budget.

## Verdict

**PASS** at `b345f97dc3a0923cfee300c0ab73d7b887daed54`.
Updated `docs/ROADMAP.md` (`S4.1 -> PASS`) and `docs/FEATURE_MAP.md` (`Slice 4.1 -> VERIFIED`).
Ready for `@poteto` to commit the review/status doc updates, present the 1-Screen Evidence Report, and request 1-Click Push approval.
