# Strategic Brief - JamovAI Milestone 2 (`handoff/BRIEF.md`)

**Status:** `MILESTONE 2 COMPLETE & MERGED (4269cb5) - MODEL 2 PR WORKFLOW ACTIVE FOR MILESTONE 3+`
Milestone 2 (`S2.1` Descriptives `bb82dc2`, `S2.2` Editable Grid `da08f10`, `S2.3` Variable Editor `4269cb5`) is verified on `main` (`164` pytest, `53` vitest, `@interrogator PASS`, GitHub Actions CI `3/3` green).
Before coding Milestone 3, settle the M3 scope checkpoint below (next easiest Jamovi tests vs R `jmv` adapter behind `StatsEngine`) and write per-slice specs just-in-time.

## 1. One-Line Sanity Check

- **What we are building (1 sentence):** Expand JamovAI incrementally toward Jamovi UX parity from easiest-to-integrate first for momentum - starting with `Exploration -> Descriptives`, `Editable Spreadsheet Grid`, and `Variable Editor` - while keeping sub-second reactive recomputation and zero-raw-row Click-to-Explain intact.
- **Decision or workflow that changes if it succeeds:** A student can inspect summary statistics, edit dataset cells directly, adjust variable names/measure types without leaving JamovAI, and `Ctrl/Cmd+Click` any control, cell, or plot for immediate spoken or ELI5 explanations.
- **Measurable outcome metric (baseline -> target):** Statistical modules `1 (Independent t-test) -> 2 (+ Exploration Descriptives)` reusing existing `engine.py` primitives; dataset interaction `read-only 15-row preview -> full editable spreadsheet + variable metadata editor` with `< 150 ms` reactive recomputation after cell or variable edits.
- **Explicit kill criterion:** Stop and rescope Milestone 2 if (a) spreadsheet editing triggers re-render or analyze latency `> 200 ms` on a 500-row CSV or violates the zero-raw-row LLM privacy boundary, (b) peak backend RSS exceeds `1.0 GiB` on the 15 GiB RAM host, or (c) any slice hits `MAX_RETRIES=3` on the same failing gate without a root-cause fix.

## 2. Trust Ladder, Door Type & Verifiability Boundary

- **Trust Ladder Rung:** `Rung 3 (Hard CI + Managed Pre-Commit Hook + Feature Map)`
- **Door Type:** `Two-Way Door (Reversible)` for feature-branch implementation, verified branch push (`feat/<slice>`), and PR creation after `@interrogator PASS` (Model 2); `One-Way Door` remains mandatory for merging PRs to protected `main`, pushing directly to `main`, editing `.github/workflows/`, privacy/schema contract changes, or adding copyleft/R dependencies
- **Programmatic Verifiability:** `High` (pytest against analytical `scipy.stats` references + `-W error::ResourceWarning`, subprocess execution of generated Python syntax, `tsc --noEmit`, Vitest interaction/privacy tests, `vite build`, isolated port `8015` live smoke, `verify-hygiene.sh`, and GitHub Actions CI)

## 3. Alexandr Wang 4-Step - One-Page Memo (6 Questions)

- **Current Stage:** `Fast PoC` -> `Harden` (Milestone 1 walking skeleton verified at `83/83` pytest + `26/26` vitest + green CI; Milestone 2 builds core Jamovi workspace utility slice by slice)
- **1. What is this?** A local-first Jamovi-inspired statistical workspace progressing toward Jamovi UX parity from lowest-friction modules first, differentiated by an embedded zero-prompt spoken Click-to-Explain tutor.
- **2. Who is this for (one real person)?** Maulana Abdul Aziz (solo Informatics student at Gunadarma on 15 GiB RAM Omarchy Linux, free-first budget `< Rp200k/month`) who wants a real Jamovi-grade statistical workspace with instant interactive learning built in.
- **3. What is this NOT (in Milestone 2)?** Not a single-shot rewrite of all 30+ Jamovi/R analyses at once, not an `.omv` binary parser, not a multi-user cloud SaaS, and never a raw-row-uploading chat wrapper.
- **4. What does Done look like (programmatic)?**
  - `S2.1 (Exploration -> Descriptives)` computes exact `n`, `missing`, `mean`, `sd`, `se`, `median`, `q1`, `q3`, `iqr`, `min`, `max`, optional `Shapiro-Wilk`, split-by grouping, SVG boxplot, and subprocess-verified Python syntax, with `data-explain-id` targets supporting Depth `0..4` (`<= 45` words zero-jargon ELI5) and zero raw-row leaks.
  - `S2.2 (Editable Spreadsheet Grid)` lets users view and edit full dataset cells in-place while recomputing active analyses in `< 150 ms` and preserving `data-raw-data-cell="true"` privacy masking on `Ctrl/Cmd+Click`.
  - `S2.3 (Variable Editor)` lets users rename variables and edit measure type (`nominal` / `ordinal` / `continuous`) plus metadata labels, propagating reactively into Descriptives, Independent t-Test selectors, and Python syntax without breaking any Milestone 1 test (`83` backend + `26` frontend).
  - All gates pass sequentially (`ruff`, `pytest -W error::ResourceWarning`, `tsc --noEmit`, `vitest --run`, `vite build`, port `8015` smoke, `verify-hygiene.sh`), with `@interrogator` verdict `PASS` in `handoff/REVIEW.md`.
- **5. What is the smallest version that proves it?** Three sequential vertical slices ordered easiest-first for immediate momentum: `S2.1 Exploration -> Descriptives` -> `S2.2 Editable Spreadsheet Grid` -> `S2.3 Variable Editor`.
- **6. Which features are locked for Milestone 2 vs deferred to Milestone 3+?**
  - **Locked Milestone 2 (`S2.1 -> S2.3`):**
    1. `S2.1` Exploration -> Descriptives (lowest integration cost: reuses `_compute_group_descriptives`, `_compute_boxplot_group`, and `scipy_stats.shapiro` already in `backend/app/stats/engine.py`).
    2. `S2.2` Editable Spreadsheet Grid (replaces 15-row read-only preview with full editable table + privacy boundary).
    3. `S2.3` Variable Editor (variable rename, measure types, group/label metadata wired to active analyses).
  - **Deferred to Milestone 3+ (post-M2 checkpoint):** Paired / One-Sample t-Test, Correlation Matrix, One-Way ANOVA, Chi-Square, and an explicit architectural decision on whether to continue Python `scipy`/`statsmodels` modules or add an R `jmv` compute adapter behind `StatsEngine` for full Jamovi analysis parity.

## 4. AI Project Health Scorecard (Gates A-H)

- **Gate A (Impact & Adoption):** `GREEN` (delivers immediate momentum via Jamovi's first menu + removes read-only dataset limitation)
- **Gate B (Data & Governance):** `GREEN` (zero-raw-row boundary enforced structurally at DOM + Pydantic; zero secrets tracked)
- **Gate C (QA / Evals):** `GREEN` (GitHub Actions CI `3/3` green + managed pre-commit hygiene hook + strict `ResourceWarning` pytest + Vitest)
- **Gates D-H (Production only):** `N/A (Local Solo Tool)` - revisit before public deployment

## 5. Slice Acceptance Checklist (Mandatory Per Slice in Fase 5)

- [ ] `@poteto` runs `/poteto-mode` on a dedicated feature branch (`feat/<slice>` / `fix/<slug>`), 1 slice at a time; updates `docs/FEATURE_MAP.md` in the same atomic commit
- [ ] Real runtime proof executed on isolated port `8015` (`principle-prove-it-works`)
- [ ] Sequential gates green (`ruff`, `pytest -W error::ResourceWarning`, `tsc --noEmit`, `vitest --run`, `vite build`)
- [ ] Hygiene gate passes (`bash ~/Projects/github/npcmaul/agent-stack/scripts/verify-hygiene.sh .`)
- [ ] Cross-family `@interrogator` fresh-context verdict `PASS` recorded in `handoff/REVIEW.md`
- [ ] Atomic commits use refined emoji + ASD-STE100 format; after `@interrogator PASS`, `@poteto` runs `git push -u origin <branch>`, opens PR (`gh pr create`) with Verification Artifacts + 3-5 bullet Learning Summary, and verifies CI green (`gh run watch`) for Maulana's final review and merge to protected `main`
