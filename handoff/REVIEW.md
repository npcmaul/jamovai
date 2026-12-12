# Adversarial review - Milestone 3 Slice 3.2 (ANOVA -> One-Way)

Verdict: **PASS** (no blocking findings)

Reviewer: `@interrogator` (fresh-context cross-family audit against `HEAD` `2f0543e0975a8e8a4545776a4b880c432b3a67f6`).
Branch: `feat/one-way-anova`. State: uncommitted working tree.
Scope audited: `15` modified files and `7` untracked files.

Modified: `backend/app/explain/fallback.py`, `backend/app/explain/prompts.py`, `backend/app/main.py`, `backend/app/schemas/explain.py`, `backend/app/stats/engine.py`, `backend/app/stats/syntax.py`, `docs/FEATURE_MAP.md`, `frontend/src/App.tsx`, `frontend/src/api/client.ts`, `frontend/src/components/AnalysisRibbon.tsx`, `frontend/src/components/BoxplotSVG.tsx`, `frontend/src/explain/contextAssembler.ts`, `frontend/src/store/workspaceStore.ts`, `frontend/src/types/api.ts`, `frontend/src/types/explain.ts`.
Untracked: `backend/app/explain/anova_fallback.py`, `backend/app/schemas/anova.py`, `backend/app/stats/anova.py`, `backend/tests/test_one_way_anova.py`, `frontend/src/components/AnovaOptionsPanel.tsx`, `frontend/src/components/AnovaPane.tsx`, `frontend/tests/OneWayAnova.test.tsx`.

## Verification artifacts (independently re-run sequentially on this host)

| Gate | Command | Result |
|---|---|---|
| Backend lint | `cd backend && .venv/bin/ruff check app tests` | `PASS` (`All checks passed!`) |
| Backend tests | `cd backend && .venv/bin/pytest -q -W error::ResourceWarning` | `PASS` (`237 passed, 1 warning in 12.80s`; only the pre-existing Starlette `httpx2` deprecation warning, zero `ResourceWarning`) |
| Frontend types | `cd frontend && npx tsc --noEmit` | `PASS` (exit `0`) |
| Frontend tests | `cd frontend && npm test -- --run` | `PASS` (`15` files, `61` tests in `4.11s`; includes `OneWayAnova.test.tsx` `4/4`) |
| Frontend build | `cd frontend && npm run build` | `PASS` (`dist/assets/index-DXRZwwA4.js 447.06 kB`, `index-Dk4c73q4.css 34.56 kB`, `1.19s`) |
| Hygiene | `bash ~/Projects/github/npcmaul/agent-stack/scripts/verify-hygiene.sh --json .` | `PASS` (`failures: 0`; whitespace, secrets, anti-cheating, suppressions, raw secrets all clean) |
| Live smoke (`8015`) | Temporary `uvicorn app.main:app --port 8015`, `GET /api/health`, `POST /api/analyze/one-way-anova` on builtin `study_scores` | `PASS` (health `200`; ANOVA `200`; fisher `F=5.0919 p=0.028833 df=(1,46)`; welch `p=0.030613 df2=33.83`; Levene `p=0.0082`, `recommended_test=welch`; Tukey `1` pair, boxplot `2` groups; `compute_ms=12.07`; syntax contains `scipy`; server stopped after) |

Artifact numbers match the submission exactly. No `.github/workflows/` edits. No new lint/type suppressions: the only two in scope (`main.py:127 # noqa: B008`, `engine.py:320 # type: ignore[arg-type]`) are pre-existing and already tracked in `GARDENING_QUEUE.md`; the hygiene gate confirms none were added.

## Special-attention audit

1. **Privacy zero-raw-row boundary (`contextAssembler.ts`, `schemas/explain.py`, `prompts.py`) - PASS.**
   `summarizeAnova` sends only `name, n, mean, sd, median` per group plus diagnostics and top-line F/p/eta/omega. It never reads `previewRows`, outlier arrays, boxplot points, or `python_syntax`. `ExplainGroupSummary.n` is `Field(ge=2)`, so the ANOVA minimum group size cannot be used to re-identify a singleton. Every payload model keeps `ConfigDict(extra="forbid")`; the Vitest payload-serialization assertion rejects a planted outlier value, the word `outliers`, and the syntax body.
2. **ELI5 jargon and word limits (`anova_fallback.py`, `prompts.py`) - PASS.**
   All `27` `anova.*` target ids are exercised at two revision steps (alternating `eli5`/`eli5_alt`): each text is `> 0` and `<= 45` words, and none matches the forbidden list (`sd`, `df`, `p-value`, `anova`, `t-test`, `Levene`, `Shapiro`, `variance`, `degrees of freedom`, `median`, `whisker`, `boxplot`, `outlier`, ...). All five depths are distinct and no depth mentions Student's/Welch's t-test or Cohen's d. The ANOVA prompt rule explicitly forbids t-test framing.
3. **Statistical formula correctness (`stats/anova.py`) - PASS.**
   Fisher `F = (SS_between/df1)/MS_within`, `eta = SS_between/SS_total`, `omega = (SS_between - df1*MS_within)/(SS_total + MS_within)`; Welch F with `w = n/s^2`, `lambda` correction, and `df2 = (k^2-1)/(3*lambda)`; Levene with `center="mean"`; pooled residual + per-group Shapiro-Wilk (3..5000); Tukey HSD via `studentized_range.sf(|t|*sqrt(2), k, df_within)`; Games-Howell with Satterthwaite df. All match `scipy`/reference values in `test_one_way_anova_matches_scipy_and_reference_formulas`. Guards reject `< 2` groups, `> 20` levels, `< 2` obs/group, nominal outcomes, and zero-variance edge cases are handled or rejected with notes.
4. **Strict schema `extra="forbid"` (`schemas/anova.py`, `schemas/explain.py`) - PASS.**
   Request, options, every response model, and every explain model forbid extra keys. `test_one_way_anova_request_schema_is_strict` and the REST `422` checks reject an unknown `rows`/`extra` field and unknown option keys.
5. **Generated syntax parity (`stats/syntax.py`, `tests/test_one_way_anova.py`) - PASS.**
   Subprocess execution reproduces the API F/p/df, eta/omega, group descriptives, Tukey, Games-Howell, Levene, Shapiro, and boxplot numbers. Padded headers, `utf-8-sig`, and numeric group canonicalization (`01`/`1.0`/`1` -> `1`) are mirrored by the generated `group_key`, matching `canonical_group_key`.
6. **UX regressions (`AnovaOptionsPanel.tsx`, `AnovaPane.tsx`, `App.tsx`, `workspaceStore.ts`) - PASS.**
   Citrus CSS variables are used throughout; active explains use the existing zero-border `data-explain-active` mechanism; `data-explain-id` targets cover F/df/p, eta/omega, descriptives, Levene, Shapiro, post-hoc p, and `anova.plot.boxplot(.median)`. Request sequencing aborts stale runs and is wired into `cancelInFlightAnalyses()`. The 4 new Vitest cases plus the existing 57 all pass; no outer `.rounded-2xl` table cards were introduced.

## Blocking findings

None.

## Non-blocking observations

- **Diff size guardrail:** the slice adds roughly `2.8k` net production LoC (plus `1k` test LoC) in one vertical slice, above the `400` net-LoC review heuristic. Because `BRIEF.md`/`AGENTS.md` define the vertical slice as the reviewable unit, this is not treated as a correctness blocker, but Maulana should accept the size explicitly at the commit gate rather than treating it as a silent exception.
- **Effect size is coupled to `fisher`:** `compute_one_way_anova` computes eta/omega only through `_fisher_row`, and `AnovaPane` shows the effect columns only when a row carries them. With `fisher=false, effect_size=true, welch=true` the toggle appears active but no eta/omega is produced. Default flow (`fisher=true`) is unaffected. Logged in `GARDENING_QUEUE.md`.
- **Explain target coverage:** the DOM emits `anova.results.welch.df1` and `anova.assumptions.shapiro.group`, but `_FIXED_KEYS` does not map either, so those clicks fall to the generic ANOVA fallback rather than the dedicated df1/Shapiro concept. Logged in `GARDENING_QUEUE.md`.
- **Generated-syntax edge parity:** the generated Shapiro block uses `n >= 3` per group with no `5000` upper bound and skips zero-variance groups, while the backend caps at `5000` and reports a constant group as `p=1`. Normal-size datasets match; only large/constant groups diverge. Logged in `GARDENING_QUEUE.md`.
- **Feature map status:** `docs/FEATURE_MAP.md` marks Slice 3.2 `VERIFIED` before this review; after this record it is accurate, but `@poteto` should append `@interrogator PASS` to the status cell for consistency with prior slices.
