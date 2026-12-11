# Strategic Brief (`handoff/BRIEF.md`)

Complete this brief in `second-brain` before `@poteto` starts non-trivial project or feature work.
Small local bug fixes (`< 30` min) may skip this brief and start directly in `/poteto-mode`.

## 1. One-Line Sanity Check

- **What we are building (1 sentence):**
- **Decision or workflow that changes if it succeeds:**
- **Measurable outcome metric (baseline -> target):**
- **Explicit kill criterion:**

## 2. Trust Ladder, Door Type & Verifiability Boundary

- **Trust Ladder Rung:** `Rung 1 (In-the-Loop)` | `Rung 2 (Local Verification + Feature Map)` | `Rung 3 (Hard CI + Anti-Bias Evals)` | `Rung 4 (Overnight + Daily Sampling)`
- **Door Type:** `Two-Way Door (Reversible)` | `One-Way Door (Irreversible / High-Stakes -> Mandatory Human Gate, No Auto-Merge)`
- **Programmatic Verifiability:** `High (CLI / Tests / Live App / Formal Proof)` | `Low (Requires Human Domain Judgment)`

## 3. Alexandr Wang 4-Step Stage

- **Current Stage:** `Memo` | `Fast PoC` | `Harden` | `Make It Memorable`
- **Named Real User:**
- **Launch-Blocking vs Good-Enough Thresholds:**

## 4. AI Project Health Scorecard (Gates A-H)

Any `RED` gate forces overall `RED`.
PoC minimum: Gates A, B, C + Block 1 `GREEN`.

- **Gate A (Impact & Adoption):** `GREEN` | `YELLOW` | `RED`
- **Gate B (Data & Governance):** `GREEN` | `YELLOW` | `RED`
- **Gate C (QA / Evals):** `GREEN` | `YELLOW` | `RED`
- **Gates D-H (Production only - Safety, Day-2 Ops, Buy vs Build, Unit Economics, Vendor Volatility):** `N/A (PoC)` | `GREEN`

## 5. Day-1 Greenfield Hard Constraints & Acceptance Criteria

- [ ] `docs/FEATURE_MAP.md` populated for live verification (stop being a meat proxy)
- [ ] Hard enforcement active (strict types, linter, Git `pre-commit` hygiene hook, CI red on violations)
- [ ] Atomic PR scope settled (one clean unit of change, trivially revertible)
- [ ] Real runtime command proving behavior works (`principle-prove-it-works`)
- [ ] Hygiene gate passes (`scripts/verify-hygiene.sh`)
- [ ] Cross-family `@interrogator` verdict (`PASS` in `handoff/REVIEW.md`)
