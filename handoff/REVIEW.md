# Adversarial review - Milestone 4 Slice 4.3.a (Paired Samples Non-Parametric Parity)

Verdict: **PASS**

Audited `HEAD`: `17145dde58a097e559a251493e9d3941939da7c5` (`feat/paired-wilcoxon`).
Base: `origin/main` (`c721de3bd389529a850344b32d140e8aa378feb6`).
Reviewer: `@interrogator`.

**Top Finding Fixed:** None (first-pass `PASS`; zero blocking defects; `4` non-blocking notes logged below).

## Scope & Diff Footprint

- Cumulative `origin/main..17145dd`: `21` files changed, `+1053 / -189`.
- Net production LoC (`backend/app` + `frontend/src`): **`+380` net LoC** (`+565 / -185`), strictly within the `<= 400` atomic slice limit.
- `docs/ROADMAP.md` (`40 <= 60` lines): submitted with `S4.3.a` as `BUILDING`, `S4.3.b` as `TODO`, and `S4.4` depending on `S4.3.b`; this review updates `S4.3.a` to `PASS`. `docs/FEATURE_MAP.md` updated with the verified `M4 - Slice 4.3.a` entry and surface updates.
- Zero `.github/workflows/` edits, zero lint/type suppressions, zero anti-cheating markers, zero secret/env files, zero stray smoke ports (`8015`/`5173` clear via `ss -tlnp`; host `8088` untouched).
- No production code or tests were edited by this review; only `handoff/REVIEW.md`, `docs/ROADMAP.md`, and `docs/FEATURE_MAP.md` were changed.

## Verification Artifacts (Independently Re-Run Sequentially at `17145dd`)

| Gate | Command | Result |
|---|---|---|
| Hygiene | `bash /home/maul/Projects/github/npcmaul/agent-stack/scripts/verify-hygiene.sh --base origin/main /home/maul/Projects/github/jamovai` | `PASS` (`5/5`) |
| Backend lint | `cd backend && .venv/bin/ruff check app tests` | `PASS` (`All checks passed!`) |
| Backend tests | `cd backend && .venv/bin/pytest -q -W error::ResourceWarning` | `PASS` (`299 passed, 1 warning in 31.15s`; pre-existing StarletteDeprecationWarning only, `0 ResourceWarning`) |
| Frontend types | `cd frontend && npx tsc --noEmit` | `PASS` (exit `0`) |
| Frontend tests | `cd frontend && npm test -- --run` | `PASS` (`21` files, `109` tests) |
| Frontend build | `cd frontend && npm run build` | `PASS` (`1644` modules transformed, `1.50s`) |
| Adversarial explain probe | Backend Python loop over all `8` new/changed targets x `36` valid depth/tier/step combinations (`288` calls) | `PASS` (no exceptions, no unformatted `{placeholder}` tokens, no empty output; all `32` ELI5 outputs `<= 45` words with zero jargon hits) |
| Adversarial numeric parity probe | Independent recomputation across random datasets (`n = 5, 6, 8, 10, 20, 50, 300, 700`, zero-exclusion and all-zero cases) | `PASS` (W+, two-sided p, Walsh HL, and Rank-Biserial r match independent calculations; all-zero guard returns `W = 0, p = 1, HL = 0, r = 0`) |

## Audit Highlights

- **Shared Wilcoxon Primitive (`backend/app/stats/primitives.py`):** `compute_wilcoxon_signed_rank` excludes exact zeros (`zero_method="wilcox"`), computes positive rank sum `W+`, two-sided SciPy p-value, Walsh-average Hodges-Lehmann shift with direct enumeration up to `200,000` Walsh pairs and `O(n log V)` bisection above that threshold, Kerby signed Rank-Biserial `r`, and returns clean values on the all-zero guard. `_kth_walsh_average` matches exact sorted Walsh order statistics in tests.
- **Paired Engine & Strict Schema (`backend/app/stats/paired_ttest.py`, `backend/app/schemas/paired_ttest.py`):** `student_t=False, wilcoxon=True` runs on constant non-zero differences without tripping the Student guard; zero-exclusion notes are emitted; `student_t=False, wilcoxon=False, cohens_d=True` now returns standalone `cohens_d` and null-safe nullable row fields; `extra="forbid"` preserved on options and rows.
- **Runnable Syntax (`backend/app/stats/syntax.py`):** Shared `_wilcoxon_syntax_lines` emits zero-filtered Wilcoxon code and gates Cohen's `d_z` cleanly; subprocess tests execute both-row, Wilcoxon-only, constant-decimal, and all-zero modes with matching output.
- **Explain (`backend/app/explain/wilcoxon_concepts.py`, `paired_fallback.py`, `cache.py`, `prompts.py`):** Shared `ConceptText` / `build_wilcoxon_concepts` with dynamic `option_cohens_d` and `shapiro_badge` concepts; `7` new seeded paired targets plus fallback coverage; dynamic normality notes and ELI5 jargon safety rule updated; all new target IDs resolve in the frontend contract test.
- **Frontend (`PairedTTestPane.tsx`, `PairedTTestOptionsPanel.tsx`, `workspaceStore.ts`, `contextAssembler.ts`, types, i18n):** Adds Wilcoxon checkbox, 1-click `Enable Wilcoxon rank` CTA (Ctrl/Cmd+Click explain-only without toggling), recommended badge, unified Student + Wilcoxon APA table, small-N CI note, standalone `paired-effect-table` when both tests are disabled with `cohens_d` on, `rank_biserial_r` / `recommended_test` propagation in explain payloads, and `13` new EN/ID `pair.*` keys.

## Non-Blocking Notes (Deferred)

- **NB1 (Normal-approximation CI critical rank for small samples):** `k_ci` uses the untied normal approximation at all `m`, matching the existing S4.1 NB3 convention. The Walsh averages themselves are exact for `m <= 631` (`m(m+1)/2 <= 200,000`) and bisected above; the critical rank can differ by one from the exact small-`m` `qwilcox(0.025, m)` value (for `m = 10`, `k_ci = 8` while exact is `9`), which makes the interval slightly wider/conservative rather than anti-conservative. Follow-up: exact small-`m` critical ranks or an explicit asymptotic-CI note.
- **NB2 (Wilcoxon-only still forwards `cohens_d`):** With `student_t=false, wilcoxon=true, cohens_d=true`, the API still returns top-level `cohens_d` (Cohen's `d_z`) and `contextAssembler` forwards it to explain payloads even though the table displays `r_rb` and the offline fallback prefers `r_rb`. Consider suppressing top-level `cohens_d` for Wilcoxon-only or wording the LLM rule to prefer `rank_biserial_r` in that mode.
- **NB3 (Wilcoxon-only table polish):** In the unified table with only the Wilcoxon row, an all-`—` `df` column remains, and the small-N CI note reuses `ind.mwSmallCi` ("unavailable for very small groups") rather than paired-samples wording. Cosmetic.
- **NB4 (Pre-existing static seed gap):** `paired.option.cohens_d` has an updated context-aware fallback concept (`option_cohens_d`) but no `SEED_STATIC_CONCEPTS` entry (the new test explicitly skips it); fallback output is valid, so this is a seed/audio cache gap rather than a slice regression.

## Verdict

**PASS** at `17145dde58a097e559a251493e9d3941939da7c5`.
`docs/ROADMAP.md` and `docs/FEATURE_MAP.md` updated to `PASS`/`VERIFIED`. Ready for `@poteto` to commit review/docs updates and present the 1-Screen Evidence Report for 1-Click Push approval.
