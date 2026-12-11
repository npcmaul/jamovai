# Strategic Brief - JamovAI Milestone 2 (`handoff/BRIEF.md`)

**Status:** `DRAFT - PENDING MAULANA APPROVAL (STRATEGIC GATE)`
No Milestone 2 production code may start before Maulana approves this memo, confirms the 3 draft scope items, and chooses the 1 additional statistical test.

## 1. One-Line Sanity Check

- **What we are building (1 sentence):** Upgrade JamovAI from a single-test walking skeleton into a real editable statistical workspace (full spreadsheet grid, variable editor, and 1 additional statistical test) while preserving sub-second reactive recomputation and zero-raw-row Click-to-Explain.
- **Decision or workflow that changes if it succeeds:** A student can open or edit a dataset directly inside JamovAI, fix variable types/labels without switching to Excel/Jamovi, run more than one core hypothesis test, and `Ctrl/Cmd+Click` any result cell to understand assumptions immediately.
- **Measurable outcome metric (baseline -> target):** Dataset editing `read-only 15-row preview -> full editable grid + variable metadata editor` with `< 150 ms` reactive recomputation after cell edit; statistical tests `1 (Independent t-test) -> 2` with full assumption checks, runnable Python syntax, and zero-jargon ELI5 coverage.
- **Explicit kill criterion:** Stop and rescope Milestone 2 if (a) spreadsheet editing triggers full-grid re-render latency `> 200 ms` on a 500-row CSV or breaks zero-raw-row LLM privacy, (b) peak backend RSS exceeds `1.0 GiB` on the 15 GiB RAM host, or (c) any slice hits `MAX_RETRIES=3` on the same failing gate without a root-cause path.

## 2. Trust Ladder, Door Type & Verifiability Boundary

- **Trust Ladder Rung:** `Rung 2 (Local Verification + Feature Map)` transitioning to `Rung 3 (Hard CI + Managed Pre-Commit Hook)`
- **Door Type:** `Two-Way Door (Reversible)` for local Milestone 2 feature slices; `One-Way Door` remains active for any `git push`, schema/privacy contract change, or dependency license shift
- **Programmatic Verifiability:** `High` (pytest against analytical reference values + `-W error::ResourceWarning`, subprocess execution of generated Python syntax, `tsc --noEmit`, Vitest interaction/privacy tests, `vite build`, isolated port `8015` live smoke, and `verify-hygiene.sh`)

## 3. Alexandr Wang 4-Step - One-Page Memo (6 Questions)

- **Current Stage:** `Fast PoC` -> `Harden` (Milestone 1 walking skeleton verified; Milestone 2 hardens workspace utility)
- **1. What is this?** A local-first Jamovi-inspired statistical workspace with an editable spreadsheet grid, variable editor, and second assumption-checked test integrated into the existing Click-to-Explain spoken tutor.
- **2. Who is this for (one real person)?** Maulana Abdul Aziz (Informatics student at Gunadarma running solo on 15 GiB RAM Omarchy Linux, free-first budget `< Rp200k/month`) learning and running practical statistics workflows without jumping between spreadsheets, Jamovi, and chat windows.
- **3. What is this NOT?** Not a full Jamovi/SPSS clone, not an `.omv` binary parser or R/`jmv` runtime bridge, not a multi-user cloud SaaS, and not a raw-row-uploading chat wrapper.
- **4. What does Done look like (programmatic)?**
  - Editing a numeric cell or variable label/measure type in the grid updates the active analysis, APA tables, assumption checks, and runnable Python syntax in `< 150 ms` (`pytest` + `vitest` + isolated port `8015` smoke).
  - The chosen 2nd statistical test passes analytical math verification against `scipy.stats`, generates subprocess-verified runnable Python syntax, and exposes `data-explain-id` targets with Depth `0..4` (`<= 45` words zero-jargon ELI5) and zero raw-row leakage (`ConfigDict(extra="forbid")` + `data-raw-data-cell="true"`).
  - All Milestone 1 tests (`83` backend + `26` frontend) remain green alongside new Milestone 2 tests, with `0` `ResourceWarning`s, `0` lint/type suppressions, `verify-hygiene.sh` `PASS`, and `@interrogator` `PASS` in `handoff/REVIEW.md`.
- **5. What is the smallest version that proves it?** Three sequential vertical slices (detailed specs written just-in-time before each slice, not up front): (S2.1) Full scrollable editable spreadsheet grid wired to backend dataset state with raw-cell privacy guard; (S2.2) Variable editor (rename, measure type, missing/label handling) wired reactively to analysis selectors; (S2.3) One additional statistical test end-to-end (compute + APA table + assumption check + runnable syntax + Click-to-Explain targets).
- **6. Which features are in draft scope (requires Maulana confirmation)?**
  - `[CONFIRM]` Full editable spreadsheet grid (replacing 15-row read-only preview).
  - `[CONFIRM]` Variable editor (column name, measure type nominal/ordinal/continuous, group/label metadata).
  - `[DECISION REQUIRED]` Exactly **1 additional statistical test** chosen by Maulana:
    - Option A: `One-Way ANOVA` (Welch/Fisher + Levene + Tukey/Games-Howell post-hoc + boxplot)
    - Option B: `Paired Samples t-Test` (Student/Wilcoxon + Shapiro-Wilk on differences)
    - Option C: `Correlation Matrix` (Pearson + Spearman + p-values + scatter/matrix summary)
    - Option D: `Chi-Square Test of Independence` (contingency table + expected counts + Cramers V)

## 4. AI Project Health Scorecard (Gates A-H)

- **Gate A (Impact & Adoption):** `GREEN` (directly removes Milestone 1's read-only data limitation for the real named user)
- **Gate B (Data & Governance):** `GREEN` (zero-raw-row boundary enforced structurally at DOM + Pydantic; zero secrets tracked)
- **Gate C (QA / Evals):** `GREEN` (CI workflow + managed pre-commit hygiene hook + strict `ResourceWarning` pytest + Vitest)
- **Gates D-H (Production only):** `N/A (PoC / Local Solo Tool)` - revisit before public deployment

## 5. Slice Acceptance Checklist (Per Slice in Fase 5)

- [ ] `docs/FEATURE_MAP.md` updated in the same atomic commit for any new route, selector, or invariant
- [ ] Real runtime proof executed on isolated port `8015` (`principle-prove-it-works`)
- [ ] Sequential gates green (`ruff`, `pytest -W error::ResourceWarning`, `tsc --noEmit`, `vitest --run`, `vite build`)
- [ ] Hygiene gate passes (`bash ~/Projects/github/npcmaul/agent-stack/scripts/verify-hygiene.sh .`)
- [ ] Cross-family `@interrogator` verdict `PASS` recorded in `handoff/REVIEW.md`
