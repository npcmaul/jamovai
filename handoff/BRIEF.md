# Strategic Brief - JamovAI Milestone 4 (`handoff/BRIEF.md`)

Keep this active brief compact (`<= 55` lines); Milestone 3 memo is archived in `docs/archive/BRIEF_M3.md`.
Milestones 1 (`S1.1`-`S1.8`), 2 (`S2.1`-`S2.3`), and 3 (`S3.1`-`S3.6.c`) are verified on `main` (`9b95ca0`); active slice status lives in `docs/ROADMAP.md`.

## 1. One-Line Sanity Check

- **What we are building (1 sentence):** Harden JamovAI's shared regression guardrails (`S4.0`), add Non-Parametric Parity (`Mann-Whitney U`, `Wilcoxon Signed-Rank`, `Kruskal-Wallis + DSCF`), and expand into `Regression -> Linear Regression` on Pure Python (`scipy`/`numpy`).
- **Real-world best reference (default baseline):** Jamovi desktop core UX parity (one-click non-parametric alternatives alongside assumption checks + pure-white APA results document) with Citrus palette (`#2B3378`, `#0278C2`, `#F0FEA6`) and instant 5-depth ELI5 Click-to-Explain.
- **Measurable outcome metric (baseline -> target):** Eliminate `5` `LINT_BLOCKED`/`npm audit` debt rows (`S4.0`) and expand clean-data core analyses `7 (M3) -> 10+` with `< 150 ms` reactive recomputation and `0` raw-row LLM leaks.
- **Explicit kill criterion:** Stop and rescope if (a) reactive analyze latency exceeds `200 ms` on a 500-row CSV or violates the zero-raw-row LLM privacy boundary, (b) peak backend RSS exceeds `1.0 GiB` on the 15 GiB RAM host, or (c) any slice hits `MAX_RETRIES=3` on the same failing gate without a root-cause fix.

## 2. Trust Ladder, Execution Mode & Verifiability

- **Trust Ladder Rung:** `Rung 3 (Hard CI + Managed Pre-Commit/Pre-Push Hooks + Shared Contract Tests + Feature Map)`
- **Execution Mode:** `Solo Evidence Mode (Seamless OpenBot 2-Touchpoint: /slice-grill + 1-Click Push -> auto gh pr create & squash-merge via repo-scoped PAT)`
- **Programmatic Verifiability:** `High` (`ruff` with `PGH003`/`PGH004`/`RUF100`, `pytest -W error::ResourceWarning`, explain-id & zero-variance contract tests, `tsc --noEmit`, `vitest --run`, `npm audit`, `vite build`, isolated `8015`/`5173` smoke, and `verify-hygiene.sh --base origin/main`)
- **Pilot Scope Boundary (Strictly Clean CSV & Pure Python):** Locked to Pure Python (`scipy`/`numpy`, optional `statsmodels` only if needed) with R `jmv` adapter deferred; out of scope remain data-cleaning pipelines, `.omv` binary parsing, cloud SaaS, or raw-row chat wrappers.

## 3. Alexandr Wang 4-Step (With Integrated Prototyping & Roadmap)

- **Current Stage:** `Harden` (`S4.0` Hardening Wave -> `S4.1`-`S4.4` Non-Parametric Parity -> `S4.5.a` OLS core -> `.b` diagnostics/syntax -> `.c` UI -> `.d` Explain; `<= 400` net logic LoC per slice)
- **Named Real User:** Maulana Abdul Aziz (solo Informatics student on 15 GiB RAM Omarchy Linux, free-first budget `< Rp200k/month`)
- **Prototype Fork Settled (if `0 -> 1`):** `N/A (proven reference: Jamovi desktop UX + Pure Python)`

## 4. AI Project Health Scorecard (Gates A-H)

- **Gate A (Impact & Adoption):** `GREEN`
- **Gate B (Data & Governance):** `GREEN` (DOM `data-raw-data-cell="true"` + Pydantic `extra="forbid"`, zero secrets tracked)
- **Gate C (QA / Evals):** `GREEN` (GitHub Actions CI + managed `pre-commit`/`pre-push` hooks + strict `ResourceWarning` pytest + Vitest)
- **Gates D-H (Production / Team only):** `N/A (Solo Evidence)`

## 5. Slice Acceptance Checklist (Seamless OpenBot Loop)

- [ ] Pre-Slice `/slice-grill` confirmed (`yes`, overrides, or roadmap interrupt) before coding
- [ ] Atomic slice scope (`<= 400` net logic LoC; split `.a`/`.b`/`.c` if larger)
- [ ] Live artifact proof executed on isolated port `8015`/`5173` (`principle-prove-it-works`) + `docs/FEATURE_MAP.md` kept concise/indexed
- [ ] Sequential gates green (`ruff`, `pytest -W error::ResourceWarning`, `tsc --noEmit`, `vitest --run`, `vite build`) + `verify-hygiene.sh --base origin/main`
- [ ] Cross-family `@interrogator` verdict `PASS` in `handoff/REVIEW.md` matching `HEAD` SHA + status updated in `docs/ROADMAP.md` & `docs/FEATURE_MAP.md`
- [ ] 1-Screen Evidence Report shown in OpenBot -> 1-Click Push approved -> `git push` + `gh pr create --fill` + `gh pr merge --squash --delete-branch` + `git checkout main && git pull --ff-only` -> auto next-slice `/slice-grill`
