# Slice Roadmap (`docs/ROADMAP.md`)

Keep this roadmap compact (`<= 60` lines) so every session reads a 1-screen execution map instead of monolithic history.
Milestone 1 (`S1.1`-`S1.8`), Milestone 2 (`S2.1`-`S2.3`), and Milestone 3 (`S3.1`-`S3.6.c`) are verified on `main` (`9b95ca0`).

## Active Milestone: Milestone 4 - Hardening & Non-Parametric Parity (Pure Python)

- **Real-World Reference:** Jamovi desktop core UX parity + Inverse Pyramid hardening on clean CSV data
- **Compute Engine Lock:** Pure Python (`scipy`/`numpy`, optional `statsmodels` only if needed; R `jmv` adapter deferred)
- **Active Slice Limit:** `<= 400` net logic LoC per new slice (split `.a`/`.b`/`.c` if larger)

| ID | Slice | Depends On | Est. Scope | Status |
|---|---|---|---|---|
| `S4.0` | Hardening & Gardening Wave (`LINT_BLOCKED` guardrails, zero-variance sweep, explain parity, `npm audit`) | `S3.6.c` | `<= 400` LoC | `PASS` |
| `S4.1` | T-Tests -> Independent Samples Non-Parametric Parity (Mann-Whitney U + Hodges-Lehmann + Rank-Biserial r + Explain) | `S4.0` | `<= 400` LoC | `PASS` |
| `S4.2.a` | Bilingual EN/ID Foundation (EN/ID symbol toggle left of Settings/Display, uiPrefsStore, chrome + ExplainBubble LLM translation & language-partitioned cache) | `S4.1` | `<= 400` LoC | `PASS` |
| `S4.2.b` | Bilingual EN/ID Static Dictionary across analysis panels & APA tables (universal APA symbols preserved; English offline fallback note) | `S4.2.a` | `<= 400` LoC | `PASS` |
| `S4.3.a` | T-Tests -> Paired Samples Non-Parametric Parity (Shared Wilcoxon Signed-Rank, Walsh HL/CI, Rank-Biserial r, Explain & Effect Coupling Fix) | `S4.2.b` | `<= 400` LoC | `PASS` |
| `S4.3.b` | T-Tests -> One-Sample Non-Parametric Parity (Wilcoxon Signed-Rank reusing shared primitives + Explain) | `S4.3.a` | `<= 400` LoC | `PASS` |
| `S4.4` | ANOVA -> One-Way Non-Parametric Parity (Kruskal-Wallis + DSCF Post-Hoc + Explain) | `S4.3.b` | `<= 400` LoC | `PASS` |
| `S4.5.a` | Regression -> Linear Regression OLS backend, reference-coded factors, complete-case handling & coefficient estimates | `S4.4` | `<= 400` LoC | `PASS` |
| `S4.5.b` | Regression -> OLS diagnostics & runnable Python syntax (residual normality, heteroskedasticity, autocorrelation, VIF) | `S4.5.a` | `<= 400` LoC | `TODO` |
| `S4.5.c` | Regression -> Linear Regression UI, APA tables & residual/scatter SVG | `S4.5.b` | `<= 400` LoC | `TODO` |
| `S4.5.d` | Regression -> Linear Regression Click-to-Explain (5 depths + privacy) | `S4.5.c` | `<= 400` LoC | `TODO` |

## Operator Interrupts & Mid-Stream Ideas

Insert new ideas or mid-stream scope changes here before the next Pre-Slice `/slice-grill`:

- Pure Python (`scipy`/`numpy`, optional `statsmodels` only if needed) is locked for Milestone 4+; R `jmv` adapter remains deferred unless explicitly reopened.
- Locked EN/ID bilingual spec (`Q1: A` queued after `S4.1`; `Q2: A` compact `EN/ID` symbol toggle left of Settings/Display keeping universal APA symbols intact; `Q3: A` auto-translated LLM ExplainBubble + language-partitioned SQLite cache, keeping offline fallbacks English with a subtle Indonesian note).
- `Frequencies -> Proportion Tests` (2-Outcome Binomial & N-Outcome Chi-Square Goodness-of-Fit) is available on demand via roadmap interrupt.
- Optional Tauri 2.0 desktop packaging remains parked until core statistical coverage stabilizes.

## Status Legend

- `TODO` - Queued; starts with 1 round of `/slice-grill` before coding
- `GRILLING` - Frontier design options presented; awaiting operator `yes` or override
- `BUILDING` - `@poteto` executing `/poteto-mode` on `feat/<slice>`
- `PASS` - `@interrogator PASS` recorded + merged to `main`
- `DEFERRED` - Explicitly parked by operator
