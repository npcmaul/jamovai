# Strategic Brief - JamovAI Milestone 2 (`handoff/BRIEF.md`)

**Status:** `MILESTONE 2 COMPLETE & MERGED (4269cb5) - OPEN DELEGATION ACTIVE FOR CLEAN-DATA MILESTONE 3+`
Milestone 2 (`S2.1` Descriptives `bb82dc2`, `S2.2` Editable Grid `da08f10`, `S2.3` Variable Editor `4269cb5`) is verified on `main` (`164` pytest, `53` vitest, `@interrogator PASS`, GitHub Actions CI `3/3` green).
Under Open Delegation, Milestone 3+ proceeds slice-by-slice within the clean-data pilot boundary (`S3.1` Flexible Split-Pane Layout first), while major architectural choices (pure Python `scipy`/`statsmodels` modules versus an R `jmv` adapter behind `StatsEngine`) require Maulana's approval after presenting options and a recommendation.

## 1. One-Line Sanity Check

- **What we are building (1 sentence):** Expand JamovAI incrementally toward Jamovi UX parity from easiest-to-integrate first for momentum - starting with `Exploration -> Descriptives`, `Editable Spreadsheet Grid`, and `Variable Editor` - while keeping sub-second reactive recomputation and zero-raw-row Click-to-Explain intact.
- **Decision or workflow that changes if it succeeds:** A student can inspect summary statistics, edit dataset cells directly, adjust variable names/measure types without leaving JamovAI, and `Ctrl/Cmd+Click` any control, cell, or plot for immediate spoken or ELI5 explanations.
- **Measurable outcome metric (baseline -> target):** Statistical modules `1 (Independent t-test) -> 2 (+ Exploration Descriptives)` reusing existing `engine.py` primitives; dataset interaction `read-only 15-row preview -> full editable spreadsheet + variable metadata editor` with `< 150 ms` reactive recomputation after cell or variable edits.
- **Explicit kill criterion:** Stop and rescope Milestone 2 if (a) spreadsheet editing triggers re-render or analyze latency `> 200 ms` on a 500-row CSV or violates the zero-raw-row LLM privacy boundary, (b) peak backend RSS exceeds `1.0 GiB` on the 15 GiB RAM host, or (c) any slice hits `MAX_RETRIES=3` on the same failing gate without a root-cause fix.

## 2. Trust Ladder, Door Type & Verifiability Boundary

- **Trust Ladder Rung:** `Rung 3 (Hard CI + Managed Pre-Commit Hook + Feature Map)`
- **Door Type:** `Two-Way Door (Reversible)` for clean-data slice implementation, verification, and `@interrogator` audit; `One-Way Door` (explicit Maulana approval required) for commits, pushes (host terminal only, never from the sandbox), merging PRs to protected `main`, editing `.github/workflows/`, privacy/schema contract shifts, or major/hard-to-reverse architectural decisions (such as adding copyleft/R dependencies)
- **Programmatic Verifiability:** `High` (pytest against analytical `scipy.stats` references + `-W error::ResourceWarning`, subprocess execution of generated Python syntax, `tsc --noEmit`, Vitest interaction/privacy tests, `vite build`, isolated port `8015` live smoke, `verify-hygiene.sh`, and GitHub Actions CI)
- **Open Delegation Mode:** Within the clean-data pilot scope boundary below, `@poteto` chooses slice sequencing, feature details, and technical implementation choices. Commits, pushes (host terminal only, never from the sandbox), and major or hard-to-reverse architectural choices require Maulana's approval after presenting options with a recommendation. The Section 1 kill criterion remains in effect at all times.

## 3. Alexandr Wang 4-Step - One-Page Memo (6 Questions)

- **Current Stage:** `Fast PoC` -> `Harden` (Milestone 1 walking skeleton verified at `83/83` pytest + `26/26` vitest + green CI; Milestone 2 builds core Jamovi workspace utility slice by slice)
- **1. What is this?** A local-first Jamovi-inspired statistical workspace focused strictly on ready-to-use clean CSV datasets.
  It covers the industry-standard analysis workflow (statistical tests, assumption checking, effect sizes, visualizations, and APA results reporting) inside a flexible workspace layout, paired with an embedded zero-prompt `Ctrl/Cmd+Click` spoken Click-to-Explain tutor.
- **2. Who is this for (one real person)?** Maulana Abdul Aziz (solo Informatics student at Gunadarma on 15 GiB RAM Omarchy Linux, free-first budget `< Rp200k/month`) who wants a real Jamovi-grade statistical workspace with instant interactive learning built in.
- **3. What is this NOT (Fundamental Pilot Scope Boundary)?**
  - The JamovAI pilot is strictly for already-clean, ready-to-use CSV data.
  - Out of scope: any data cleaning (missing-value imputation, bulk recoding, transformation or computed-column pipelines, and row filtering or subsetting).
  - Intentional exception: the editable spreadsheet grid (`S2.2`) and Variable Editor (`S2.3`) remain available for minor adjustments (variable renaming, measure type or label updates, and light typo corrections), never for data cleaning.
  - Still out of scope: a single-shot rewrite of all 30+ Jamovi/R analyses at once, an `.omv` binary parser, a multi-user cloud SaaS, or a raw-row-uploading chat wrapper.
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
  - **Deferred to Milestone 3+ (post-M2 clean-data analysis slices):** Flexible split-pane workspace layout (`Slice 3.1`), then industry-standard clean-data analyses (Paired and One-Sample t-Tests, Correlation Matrix, One-Way ANOVA, Chi-Square, expanded effect sizes, assumption checks, and publication-grade plots/reporting). An architectural checkpoint on pure Python `scipy`/`statsmodels` modules versus adding an R `jmv` compute adapter behind `StatsEngine` requires explicit human approval with options first. Data-cleaning features remain out of scope for the pilot.

## 4. AI Project Health Scorecard (Gates A-H)

- **Gate A (Impact & Adoption):** `GREEN` (delivers immediate momentum via Jamovi's first menu + removes read-only dataset limitation)
- **Gate B (Data & Governance):** `GREEN` (zero-raw-row boundary enforced structurally at DOM + Pydantic; zero secrets tracked)
- **Gate C (QA / Evals):** `GREEN` (GitHub Actions CI `3/3` green + managed pre-commit hygiene hook + strict `ResourceWarning` pytest + Vitest)
- **Gates D-H (Production only):** `N/A (Local Solo Tool)` - revisit before public deployment

## 5. Slice Acceptance Checklist (Mandatory Per Slice in Fase 5)

- [ ] `@poteto` runs `/poteto-mode` 1 slice at a time within the clean-data pilot boundaries; updates `docs/FEATURE_MAP.md` in the same slice
- [ ] Real runtime proof executed on isolated port `8015` (`principle-prove-it-works`)
- [ ] Sequential gates green (`ruff`, `pytest -W error::ResourceWarning`, `tsc --noEmit`, `vitest --run`, `vite build`)
- [ ] Hygiene gate passes (`bash ~/Projects/github/npcmaul/agent-stack/scripts/verify-hygiene.sh .`)
- [ ] Cross-family `@interrogator` fresh-context verdict `PASS` recorded in `handoff/REVIEW.md`
- [ ] Present summary, gate status, and `@interrogator PASS` for Maulana's explicit approval before committing with refined emoji + ASD-STE100 format; run `git push` only from Maulana's host terminal (never claim a push succeeded until verified on GitHub)
