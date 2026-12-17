**Status:** `MILESTONE 3 COMPLETE & MERGED (9b95ca0) - ARCHIVED FOR MILESTONE 4`

# Strategic Brief - JamovAI Milestone 3 (`handoff/BRIEF.md`)

Keep this active brief compact (`<= 55` lines); Milestone 2 memo is archived in `docs/archive/BRIEF_M2.md`.
Milestone 1 (`S1.1`-`S1.8`) and Milestone 2 (`S2.1`-`S2.3`) are complete and verified on `main`; active slice status lives in `docs/ROADMAP.md`.

## 1. One-Line Sanity Check

- **What we are building (1 sentence):** Expand JamovAI incrementally toward Jamovi UX parity on clean CSV datasets (flexible split-pane layout + core statistical analyses, plots, and APA tables) paired with zero-prompt `Ctrl/Cmd+Click` spoken Click-to-Explain.
- **Real-world best reference (default baseline):** Jamovi desktop UX parity (split-pane variable/options sidebar + continuous pure-white APA results document) with Citrus palette (`#2B3378`, `#0278C2`, `#F0FEA6`) and instant 5-depth ELI5 Click-to-Explain.
- **Measurable outcome metric (baseline -> target):** Clean-data core analyses `2 (M2) -> 7+` (`One-Way ANOVA`, `Paired t-Test`, `One-Sample t-Test`, `Correlation Matrix`, `Contingency Tables / Chi-Square`, ...) with `< 150 ms` reactive recomputation and `0` raw-row LLM leaks.
- **Explicit kill criterion:** Stop and rescope if (a) reactive analyze latency exceeds `200 ms` on a 500-row CSV or violates the zero-raw-row LLM privacy boundary, (b) peak backend RSS exceeds `1.0 GiB` on the 15 GiB RAM host, or (c) any slice hits `MAX_RETRIES=3` on the same failing gate without a root-cause fix.

## 2. Trust Ladder, Execution Mode & Verifiability

- **Trust Ladder Rung:** `Rung 3 (Hard CI + Managed Pre-Commit/Pre-Push Hooks + Shared Contract Tests + Feature Map)`
- **Execution Mode:** `Solo Evidence Mode (Seamless OpenBot 2-Touchpoint: /slice-grill + 1-Click Push -> auto gh pr create & squash-merge via repo-scoped PAT)`
- **Programmatic Verifiability:** `High` (`ruff`, `pytest -W error::ResourceWarning`, generated-syntax subprocess parity, `tsc --noEmit`, `vitest --run`, `vite build`, isolated port `8015`/`5173` live smoke, `verify-hygiene.sh --base origin/main`, and GitHub Actions CI)
- **Pilot Scope Boundary (Strictly Clean CSV):** Out of scope are data-cleaning pipelines (missing-value imputation, bulk recoding, computed-column transforms, row filtering), `.omv` binary parsing, cloud SaaS, or raw-row chat wrappers. Major architecture forks (pure Python `scipy`/`statsmodels` vs R `jmv` adapter behind `StatsEngine`) require explicit approval via `/slice-grill`.

## 3. Alexandr Wang 4-Step (With Integrated Prototyping & Roadmap)

- **Current Stage:** `Harden` (Milestone 3 clean-data analysis slices in `docs/ROADMAP.md`, `<= 400` net logic LoC per slice, split `.a`/`.b`/`.c` as needed)
- **Named Real User:** Maulana Abdul Aziz (solo Informatics student on 15 GiB RAM Omarchy Linux, free-first budget `< Rp200k/month`)
- **Prototype Fork Settled (if `0 -> 1`):** `N/A (proven reference: Jamovi desktop UX)`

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
