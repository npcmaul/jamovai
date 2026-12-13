## Why
<!-- 1-2 sentences: problem solved or milestone slice goal. -->

## What changed
<!-- Concise bullets naming real symbols/endpoints/components changed. -->

## Scope
<!-- Net logic LoC (excluding lockfiles/fixtures): Small (<=100) | Standard (101-400) | Split rationale if >400. -->

## Tradeoffs
<!-- Rejected alternatives a reviewer would otherwise ask about (omit if none). -->

## Blast Radius
<!-- Affected callers, state contracts, schemas, or privacy/resource boundaries. -->

## Verification Artifacts
<!-- Exact sequential commands run, pass/fail counts, live smoke proof, verify-hygiene.sh PASS, and @interrogator PASS in handoff/REVIEW.md. -->

## Review Focus (Active Mastery)
- **Boundary files to inspect first (2-3 max):** `path/to/schema_or_contract`, `path/to/core_state_or_logic`, `path/to/regression_test`
- **Invariant / failure question:** <!-- 1 concrete question: what breaks if assumption X fails or input Y arrives? -->

## Human Merge Gate
Protocol: [Human Merge Gate & Active Mastery](https://github.com/npcmaul/agent-stack/blob/main/docs/HUMAN_MERGE_GATE.md)
- [ ] **Step 1 (Failure History):** Inspected `handoff/REVIEW.md` Round-1 findings and root-cause fixes.
- [ ] **Step 2 (Boundaries):** Traced the 2-3 boundary files, error paths, and any new dependencies.
- [ ] **Step 3 (Live Smoke):** Ran the real artifact for ~60s across 1 happy path and 1 hostile/edge input.
- [ ] **Step 4 (Ownership):** Answered the invariant question and passed the 2-Sentence Ownership Test.
