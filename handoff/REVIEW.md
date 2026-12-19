# Adversarial review - Milestone 4 Slice 4.3.b (One-Sample Non-Parametric Parity: Wilcoxon Signed-Rank)

Verdict: **PASS**

Audited `HEAD`: `703dcf008693e6e6e47dfc4e6a78f572cfe5a55c` (`feat/one-sample-wilcoxon`).
Base: `origin/main` (`872702d49f79f0d85de891e75d8d9b7f064419b0`).
Reviewer: `@interrogator`.

**Top Finding Fixed:** None (first-pass `PASS`; zero blocking defects; `4` non-blocking notes logged below).

## Scope & Diff Footprint

- Cumulative `origin/main..703dcf0`: `18` files changed, `+1087 / -178`.
- Net production LoC (`backend/app` + `frontend/src`): **`+426 / -173` = `+253` net LoC**, strictly within the `<= 400` atomic slice limit.
- `docs/ROADMAP.md` (`40 <= 60` lines): submitted with `S4.3.b` as `BUILDING`; this review flips it to `PASS`. `docs/FEATURE_MAP.md` gains the verified `M4 - Slice 4.3.b` entry.
- Zero `.github/workflows/` edits, zero lint/type suppressions, zero anti-cheating markers, zero secret/env files, zero stray smoke ports (`8015`/`5173`/`8016` clear via `ss -tlnp`; host `8088` untouched).
- No production code or tests were edited by this review; only `handoff/REVIEW.md`, `docs/ROADMAP.md`, and `docs/FEATURE_MAP.md` were changed.

## Verification Artifacts (Independently Re-Run Sequentially at `703dcf0`)

| Gate | Command | Result |
|---|---|---|
| Hygiene | `bash /home/maul/Projects/github/npcmaul/agent-stack/scripts/verify-hygiene.sh --base origin/main .` | `PASS` (`5/5`) |
| Backend lint | `cd backend && .venv/bin/ruff check app tests` | `PASS` (`All checks passed!`) |
| Backend tests | `cd backend && .venv/bin/pytest -q -W error::ResourceWarning` | `PASS` (`304 passed, 1 warning in 28.75s`; pre-existing `StarletteDeprecationWarning` only, `0 ResourceWarning`) |
| Frontend types | `cd frontend && npx tsc --noEmit` | `PASS` (exit `0`) |
| Frontend tests | `cd frontend && npm test -- --run` | `PASS` (`21` files, `110` tests passed) |
| Frontend build | `cd frontend && npm run build` | `PASS` (`built in 1.34s`) |
| Adversarial numeric parity probe | Independent recomputation over seeded random datasets (`n = 5, 6, 8, 10, 20, 50, 300`), a zero-gap sample, and a tied symmetric sample | `PASS` (`W+`, two-sided SciPy `p`, Walsh Hodges-Lehmann gap, Kerby Rank-Biserial `r` all match independent calculations; CI brackets HL for `m >= 6` and is `None` for `m < 6`; all-zero guard returns `W = 0, p = 1, HL = 0, r = 0` and clean notes; no `-0.000` output) |
| Adversarial Q3 coupling probe | Engine runs across `(student_t, wilcoxon, cohens_d)` matrix incl. constant non-zero samples | `PASS` (top-level `cohens_d` null when Wilcoxon-only; `r` present only with effect-size option on; standalone `d` when both tests off; zero-SD `Cohen's d is undefined` note gated off in Wilcoxon-only) |
| Adversarial explain probe | `8` targets x `2` normality states x `36` depth configs = `576` calls through dedicated fallback; plus manual read of all `5` depths for all `8` targets | `PASS` (`0` exceptions, `0` unformatted `{placeholder}` tokens, `0` jargon hits and all ELI5 `<= 45` words) |

## Audit Highlights

- **Backend schema/engine (`backend/app/schemas/one_sample_ttest.py`, `backend/app/stats/one_sample_ttest.py`):** Adds `options.wilcoxon = False`, `test_key: Literal["student", "wilcoxon"]`, nullable Student-only row fields (`df`, `mean`, `sd`, `se`, `ci_low`, `ci_high`), `hl_diff`, `rank_biserial_r`, and `diagnostics.recommended_test`. Reuses `compute_wilcoxon_signed_rank(values - test_value)` on the difference scale (Q1: A), emits singular/plural zero-gap exclusion notes, all-zero guard note, and a `-0.0`-normalized implied pseudomedian note (`test_value + HL`). `want_cohens_d = options.cohens_d and (options.student_t or not options.wilcoxon)` gates top-level `cohens_d`, the zero-SD `d` note, and Wilcoxon `rank_biserial_r` (Q3: A).
- **Runnable syntax (`backend/app/stats/syntax.py`):** Reuses `_wilcoxon_syntax_lines("difference", options.cohens_d)`, emits the `-0.0`-normalized implied pseudomedian print, and gates the Cohen's `d` block with the same `options.cohens_d and (options.student_t or not options.wilcoxon)` rule; contract tests compile and execute both-row, Wilcoxon-only, constant-decimal, and all-zero modes.
- **Explain (`backend/app/explain/wilcoxon_concepts.py`, `one_sample_fallback.py`, `cache.py`, `prompts.py`):** `build_wilcoxon_concepts("one_sample")` fixes the duplicate HL phrase (`median Walsh gap from test value`), the null wording (`median = test value`), the `Rank-Biserial r` label, and hardcoded `zero` CI wording. `one_sample_fallback` reuses shared `ConceptText` and merges the concept dict, adds dynamic `shapiro_badge` and `option_cohens_d` with `effect_summary` for both/one-sample-only modes, and all `8` targets are seeded in `SEED_STATIC_CONCEPTS`. `ONE_SAMPLE_RULE`, technical prompt, and ELI5 jargon-safety rule now cover Wilcoxon fields for `one_sample_ttest`.
- **Frontend (`types/api.ts`, `workspaceStore.ts`, `contextAssembler.ts`, `i18n/workspace.ts`, `OneSampleTTestOptionsPanel.tsx`, `OneSampleTTestPane.tsx`):** `summarizeOneSample` picks Student/Wilcoxon rows by `test_key`, forwards `wilcoxon_w/p/hl/ci_low/ci_high`, `rank_biserial_r`, and `recommended_test`, and suppresses `one_sample_d` whenever the Wilcoxon-only context has no Student row. Adds Wilcoxon option checkbox, `Enable Wilcoxon rank` CTA in the Shapiro banner (hidden when option or analysis already has Wilcoxon; Ctrl/Cmd+Click opens Explain without toggling), unified APA table with `Student` + `Wilcoxon` rows and `Recommended` badge, hidden `df`/`SD`/`SE` columns in Wilcoxon-only mode (Q2: A), `Rank-Biserial r` effect column, small-CI note, and implied pseudomedian note. Adds `13` EN/ID `os.wx*` keys and updates `os.d`/`os.dHint`.
- **Tests:** `backend/tests/test_one_sample_wilcoxon.py` (`444` lines) covers SciPy parity, Walsh difference-scale HL/CI, zero-exclusion singular/plural, all-zero guard, Q3 coupling matrix, strict schemas, runnable syntax, and the `576`-call explain matrix + cache/prompt assertions. `test_s40_hardening_contracts.py` registers new dynamic explain IDs and asserts fallback emission. Frontend tests cover both rows, Wilcoxon-only header set, CTA Ctrl/Meta+Click and toggle, `k_missing` CI note, and `one_sample_d` suppression.

## Non-Blocking Notes (Deferred)

- **NB1 (Shared concept copy still uses paired wording for one-sample ELI5/PLAIN):** `wilcoxon_hl` ELI5 says "Pair up shifts...", `wilcoxon_ci` ELI5/PLAIN/BRIDGE say "typical shift" and "needs 6+ non-zero pairs". For one-sample those are gaps/non-zero observations, not pairs. Wording only; jargon and word-count gates pass.
- **NB2 (Notes mention effect size/CI that may not be displayed):** `os.wxNote` always names "and Rank-Biserial r" even when the effect-size checkbox (and therefore `r`) is off, and appends "(needs at least 6 non-zero gaps)" after "with a distribution-free 95% CI" when the CI is `None`. Backend all-zero note similarly says "r = 0.000" even when `options.cohens_d=False` suppresses `r`. Cosmetic.
- **NB3 (Combined Student + Wilcoxon on constant non-zero data still raises the Student guard):** Pre-existing `se == 0` guard remains when `student_t=True`; users must uncheck Student's t to obtain Wilcoxon-only rows on such data. Consistent with prior Student behavior; the Wilcoxon-only path is tested and clean. Consider surfacing a note in a future polish pass.
- **NB4 (Carry-over from S4.3.a):** Paired `summarizePaired` still forwards top-level `cohens_d` for Wilcoxon-only paired runs (`frontend/src/explain/contextAssembler.ts`); Q3 closure in `S4.3.b` is scoped to the one-sample family. Both-row Wilcoxon cells show `—` in the `df`/`SD`/`SE` columns, and the test name reads `Wilcoxon W` beside the `W` statistic column (same convention as paired).

## Verdict

**PASS** at `703dcf008693e6e6e47dfc4e6a78f572cfe5a55c`.
`docs/ROADMAP.md` and `docs/FEATURE_MAP.md` updated to `PASS`/`VERIFIED`. Ready for `@poteto` to commit review/docs updates and present the 1-Screen Evidence Report for 1-Click Push approval.
