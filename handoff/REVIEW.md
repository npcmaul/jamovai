# Adversarial re-review - Milestone 3 Slice 3.3 (T-Tests -> Paired Samples)

Verdict: **PASS** (no blocking findings)

Audited `HEAD`: `99aa83d78a5597f652bd8442349d901efc372f75` (`feat/paired-ttest`), clean production tree at audit start.
Previous reviewed `HEAD`: `024481f` (`NEEDS_FIX`, two blocking findings).
Base: `2a94b50` (Slice 3.2 One-Way ANOVA).
Reviewer: `@interrogator` (fresh-context cross-family audit).
Fix diff: `13` files, `+146 / -15`. No production code was edited by this review; only `handoff/REVIEW.md` and `handoff/GARDENING_QUEUE.md` were written.

## Verification artifacts (independently re-run against this `HEAD`)

| Gate | Command | Result |
|---|---|---|
| Backend lint | `cd backend && .venv/bin/ruff check .` | `PASS` (`All checks passed!`) |
| Backend tests | `cd backend && .venv/bin/python -m pytest -q -W error::ResourceWarning` | `PASS` (`246 passed, 1 warning in 15.26s`; only the pre-existing Starlette/`httpx2` deprecation, zero `ResourceWarning`) |
| Frontend types | `cd frontend && npx tsc --noEmit` | `PASS` (exit `0`) |
| Frontend tests | `cd frontend && npx vitest run` | `PASS` (`16` files, `66` tests; `PairedTTest.test.tsx` `5/5`) |
| Frontend build | `cd frontend && npm run build` | `PASS` (`index-C3Si12ti.js 466.48 kB`, gzip `130.49 kB`; CSS `34.56 kB`) |
| Hygiene | `bash /home/maul/Projects/github/npcmaul/agent-stack/scripts/verify-hygiene.sh --json .` | `PASS` (`failures: 0`: whitespace, sensitive files, anti-cheating, suppressions, raw secrets all clean) |
| Live endpoints | `GET http://127.0.0.1:5173/`, `GET http://127.0.0.1:8015/api/health` | `200` / `200` |
| Live paired smoke | `POST /api/analyze/paired-ttest` on the existing 6-row two-numeric upload, with `{"descriptives":false,"boxplot":true}` and with defaults | `200` both; `t=-1.1508`, `df=5`, `p=0.3019`, CI `[-3.7727, 1.4394]`, `d=-0.4698`, `difference_sd=2.4833`, boxplot `[Difference]` (`n=6`, `median=-0.5`), descriptives `[]` with the toggle off and `[before, after, Difference]` with it on, syntax contains `scipy` |

Artifact counts and build sizes match the submission. The live smoke only read `study_scores`; it was never mutated, and no server was stopped or restarted.

## Prior blocking findings: both fixed, not papered over

### 1. Difference boxplot independent of Descriptives - FIXED

`backend/app/stats/paired_ttest.py` now computes `difference_desc` before the `options.descriptives` branch and builds `boxplot_groups` from it whenever `options.boxplot` is true. `PairedTTestResponse.difference_sd` carries the SD for the plot label, and `PairedTTestPane.tsx` passes that value to `BoxplotSVG` instead of depending on the descriptives list.

I reproduced the exact failing request on the live backend: `descriptives: []`, `difference_sd: 2.4833`, `boxplot_groups: [Difference]` (`n=6`, `median=-0.5`). The new backend test `test_paired_boxplot_is_independent_of_descriptives_toggle` and the new Vitest `renders the difference boxplot independently of descriptives` both pass. The failure mode is gone, not hidden.

### 2. CI explain grounds both bounds - FIXED

`ExplainResultsSummary` (backend and frontend) now carries `paired_ci_low` and `paired_ci_high`; `contextAssembler.ts` fills both from the paired row; `build_paired_fallback` formats a `ci_par` from the two bounds for standard/technical depth; and `PAIRED_RULE` lists both fields for the LLM. The CI cell's `data-explain-value` is now the formatted interval string.

Verified directly:
- Standard depth: `Student's paired confidence interval (here [-3.77, 1.44]) is the 95 percent confidence interval...`
- Technical depth: `Student's paired confidence interval (here [-3.77, 1.44]) uses the paired standard error...`
- The prompt JSON contains `paired_ci_low=-3.7727` and `paired_ci_high=1.4394`, and the system prompt names both fields.

The new backend test `test_paired_ci_explanation_grounds_both_bounds` covers depth 3/4 text plus prompt grounding; the frontend payload test asserts both bounds. The old single-bound text is no longer reachable for this target.

## Special-attention audit

1. **Paired t correctness - PASS.** Differences remain `variable_1 - variable_2`; `sd_diff` uses `ddof=1`; `df=n-1`; `p=2*t.sf(|t|, df)`; CI uses `t.ppf(0.975, df)`; `d_z=mean_diff/sd_diff`. Incomplete pairs are dropped pairwise, `n_missing` counts dropped rows, and `difference_sd` is the same `sd_diff`. I re-probed all-zero differences (`t=0`, `p=1`, CI `[0,0]`, `d=None`, boxplot present), identical non-zero differences (`ValueError`/HTTP `422`), `n=2`, and incomplete pairs; behavior is unchanged and defensible.
2. **Privacy - PASS.** Explain payloads still contain only aggregates: per-measurement `name/n/mean/sd/median`, diagnostics, top-line paired results, and now the two CI bounds. No raw rows, outliers, boxplot points, or `python_syntax` are sent. `ExplainGroupSummary.n` keeps `ge=2`, every schema keeps `extra="forbid"`, and the Vitest serialization assertions still reject the planted syntax body, `previewRows`, and `python_syntax`.
3. **ELI5 contract - PASS.** I extended the matrix to all `19` emitted `paired.*` targets at `revision_step` `0` and `1`, with `normality_violated=true` and `false`, including the new CI string target value. Every ELI5 text was `<= 45` words and matched none of the forbidden patterns (`sd`, `df`, `p-value`, `t-test`, `Student's`, `Levene`, `Shapiro`, `variance`, `standard deviation`, `degrees of freedom`, `distribution`, `statistically significant`, `median`, `whisker`, `quartile`, `boxplot`, `outliers`, `anova`).
4. **UI parity - PASS with non-blocking leftovers.** Ribbon -> Paired Samples, options panel, pane, store actions, abort/stale guards, and the `paired` boxplot prefix all work. Descriptives/Shapiro/boxplot/effect-size toggles hide their own outputs; the boxplot now survives `descriptives=false`. The remaining `student_t=false` coupling is listed below and is not a regression from this fix.
5. **Built-in `study_scores` - ACCEPTABLE for the clean-data pilot.** One numeric column means the explicit "select two numeric variables, or upload a dataset with two numeric measurements" state; the selects are disabled with `Need a second numeric column`. The upload path is covered by the endpoint test and the live smoke. No built-in fixture mutation is needed.

## Non-blocking observations

- **Effect size remains coupled to the test toggle.** With `student_t=false, cohens_d=true`, the response has no `ttest_rows`, so the pane renders the paired table with headers and an empty body and shows no effect output, while the generated syntax still prints `Cohen's d_z`. This is the already-queued ANOVA effect-size/`fisher` coupling recurrence; default flow is unaffected. Keep the queue row at count `2` and `LINT_BLOCKED`; fix or disable/annotate the toggle in a later pass.
- **Generated paired syntax is a superset of the active options.** It always prints the "Paired Descriptives" block, even with `descriptives=false`, and prints `Cohen's d_z` when `student_t=false, cohens_d=true` even though the API exposes no row. This is a code-preview parity nit, not a statistical or privacy issue; logged as a new queue row.
- **CI formatting precision differs slightly from the table.** `ci_par` uses the fallback formatter, so a lower bound like `-0.0457` renders `-0.046` while the table shows `-0.05`. The smoke interval `[-3.77, 1.44]` matches exactly. Cosmetic only.
- **Test coverage gaps:** the constant-difference branches still have no regression test, the frontend does not assert the CI cell's new string `data-explain-value`, and the numeric-to-nominal reconciliation fix (`numericNames.has`) has no kind-flip Vitest test. The code paths are correct on inspection; add the tests in the gardening pass.
- **Feature map status:** `docs/FEATURE_MAP.md` now reports `246/246` pytest and `66/66` vitest, but the Slice 3.3 status cell still lacks `@interrogator PASS`; append it after this record, consistent with Slices 3.1/3.2.
- **Diff size:** the fix is small (`+146/-15`). The full slice remains above the `400` net-LoC heuristic; as before, `BRIEF.md` treats the vertical slice as the reviewable unit and Maulana approved the commit.

## Verdict

**PASS** at `99aa83d78a5597f652bd8442349d901efc372f75`.

Both prior blocking findings are fixed in the compute path and in the Explain path, with matching regression tests and a live smoke that exercises the previously failing `descriptives=false, boxplot=true` request. The paired math, privacy boundary, ELI5 contract, and upload coverage remain sound. The non-blocking leftovers are queued and do not block this slice.

@poteto: append `@interrogator PASS` to the Slice 3.3 row in `docs/FEATURE_MAP.md`, keep the effect-size and generated-syntax observations in the gardening queue, and leave the push for Maulana's host terminal.
