# Project Agent Contract (`backnotprop/pstack` + OpenBot 2-Bot `agy`)

## 1. Two-Layer Workflow & Boundaries

1. **Strategic Layer (Pre-Execution, in `second-brain`):**
   - Capture scope, **Trust Ladder Rung**, **Door Type** (`Two-Way Door` vs `One-Way Door`), and **Programmatic Verifiability** in `handoff/BRIEF.md`.
   - **Hard One-Way Door Rule:** Irreversible or low-verifiability changes (schema/data drops, auth/billing, production deploys) require explicit human approval and never auto-merge.
2. **Execution Layer (In-Repo, Unmodified `backnotprop/pstack`):**
   - Execute with unmodified `pstack` (`/poteto-mode`, 60 skills, 24 principles, `/architect`, `/tdd`, `/correct`, `/statechart`, `/interrogate`, `/no-comments`).
   - Map Cursor idioms to `agy` via `~/Projects/github/npcmaul/agent-stack/pstack/docs/harness/antigravity.md`.

## 2. Verification-First & Hard Constraints (Lauren Tan Principles)

- **No Meat Proxy:** Build and maintain `docs/FEATURE_MAP.md` + local verification skills (`/create-verification-skill`) so agents verify on the live app or CLI directly.
- **Hard Enforcement > Soft Rules:** Encode repeated review findings into types, linters, CI checks, or Git hooks; log recurring anti-patterns in `handoff/GARDENING_QUEUE.md` instead of patching symptoms one-by-one.
- **Atomic PRs:** Keep every change set small, self-contained, and trivially revertible; avoid mega-diffs and god files (prefer feature colocation).

## 3. OpenBot 2-Bot Pipeline (100% `agy`, Cross-Family)

- `@poteto` (`claude-sonnet-5-5-high` / `claude-opus-5-5-high`): primary `poteto-agent` owning research, architecture, implementation, live verification, `/no-comments`, and `verify-hygiene.sh` in one continuous context.
- `@interrogator` (`gemini-4-neon-xhigh`): fresh-context cross-family adversarial reviewer running `/interrogate`, `/blast-radius`, `/correct`, `comment-sicko`, and `/unslop`, writing `PASS` or `NEEDS_FIX` to `handoff/REVIEW.md` and appending systemic patterns to `handoff/GARDENING_QUEUE.md`.

## 4. Host Guardrails

- **15 GiB RAM Turn-Taking:** Only one bot runs heavy builds or test suites at a time; hand off sequentially via `@mention`.
- **Circuit Breaker (`MAX_RETRIES=3`):** After 2 failures with the same premise, apply `principle-attack-the-premise`; after 3 failures on the same gate, stop and escalate raw error evidence.
- **Anti-Cheating:** Never delete tests, inject skip/xfail markers, weaken assertions, or add lint/type suppressions (`@ts-ignore`, `eslint-disable`, `# type: ignore`, `# noqa`).
- **Strict Sandbox:** Stay inside this project workspace; never read or print `.env` secrets or host credentials.
