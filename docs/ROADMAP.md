# Slice Roadmap (`docs/ROADMAP.md`)

Keep this roadmap compact (`<= 60` lines) so every session reads a 1-screen execution map instead of monolithic history.
Milestone 1 (`S1.1`-`S1.8`) and Milestone 2 (`S2.1`-`S2.3`) are verified on `main`.

## Active Milestone: Milestone 3 - Clean-Data Core Analyses

- **Real-World Reference:** Jamovi UX parity on clean CSV data
- **Walking Skeleton Status:** `VERIFIED`
- **Active Slice Limit:** `<= 400` net logic LoC per new slice (split `.a`/`.b` if larger)

| ID | Slice | Depends On | Est. Scope | Status |
|---|---|---|---|---|
| `S3.1` | Flexible split-pane workspace layout | `S2.3` | `<= 400` LoC | `PASS` |
| `S3.2` | ANOVA -> One-Way (Fisher/Welch, post-hoc, explain) | `S3.1` | 1-unit slice | `PASS` |
| `S3.3` | T-Tests -> Paired Samples (paired t, d_z, explain) | `S3.2` | 1-unit slice | `PASS` |
| `S3.4` | T-Tests -> One Sample (pre-400-LoC WIP unit) | `S3.3` | 1-unit slice | `PASS` |
| `S3.5.a` | Regression -> Correlation Matrix backend, syntax & `study_habits.csv` | `S3.4` | `<= 400` LoC | `PASS` |
| `S3.5.b` | Regression -> Correlation Matrix UI & heatmap | `S3.5.a` | `<= 400` LoC | `PASS` |
| `S3.5.c` | Regression -> Correlation Matrix Click-to-Explain (5 depths + privacy) | `S3.5.b` | `<= 400` LoC | `PASS` |
| `S3.6.a` | Frequencies -> Contingency Tables (Chi-Square) backend, syntax & `course_outcomes.csv` | `S3.5.c` | `<= 400` LoC | `PASS` |
| `S3.6.b` | Frequencies -> Contingency Tables UI, APA tables & Citrus Bar SVG | `S3.6.a` | `<= 400` LoC | `PASS` |
| `S3.6.c` | Frequencies -> Contingency Tables Click-to-Explain (5 depths + privacy) | `S3.6.b` | `<= 400` LoC | `BUILDING` |

## Operator Interrupts & Mid-Stream Ideas

Insert new ideas or mid-stream scope changes here before the next Pre-Slice `/slice-grill`:

- Pure Python (`scipy`/`statsmodels`) vs R `jmv` adapter checkpoint requires explicit approval before non-SciPy modules.
- Optional Tauri 2.0 desktop packaging remains parked until M3+ core analyses stabilize.

## Status Legend

- `TODO` - Queued; starts with 1 round of `/slice-grill` before coding
- `GRILLING` - Frontier design options presented; awaiting operator `yes` or override
- `BUILDING` - `@poteto` executing `/poteto-mode` on `feat/<slice>`
- `PASS` - `@interrogator PASS` recorded + merged to `main`
- `DEFERRED` - Explicitly parked by operator
