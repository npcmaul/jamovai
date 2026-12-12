# Project Agent Contract (`backnotprop/pstack` + OpenBot 2-Bot `agy`)

## 1. Two-Layer Workflow & Boundaries

1. **Strategic Layer (Pre-Execution, in `second-brain`):**
   - Capture scope, **Trust Ladder Rung**, **Door Type** (`Two-Way Door` vs `One-Way Door`), and **Programmatic Verifiability** in `handoff/BRIEF.md`.
   - **Hard One-Way Door Rule:** Merging to `main`, pushing directly to `main`, editing `.github/workflows/`, schema/data drops, privacy contract shifts, license shifts, and production deploys require explicit human approval and never auto-merge. Pushing a verified feature branch (`feat/<slice>`) and opening a PR after `@interrogator PASS` is an allowed `Two-Way Door` under Model 2 (repo-scoped PAT + protected `main` ruleset).
2. **Execution Layer (In-Repo, Unmodified `backnotprop/pstack`):**
   - Execute with unmodified `pstack` (`/poteto-mode`, 60 skills, 24 principles, `/architect`, `/tdd`, `/correct`, `/statechart`, `/interrogate`, `/no-comments`).
   - Map Cursor idioms to `agy` via `~/Projects/github/npcmaul/agent-stack/pstack/docs/harness/antigravity.md`.

## 2. Verification-First & Hard Constraints (Lauren Tan Principles)

- **No Meat Proxy:** Build and maintain `docs/FEATURE_MAP.md` + local verification skills (`/create-verification-skill`) so agents verify on the live app or CLI directly.
- **Hard Enforcement > Soft Rules:** Encode repeated review findings into types, linters, CI checks, or Git hooks; log recurring anti-patterns in `handoff/GARDENING_QUEUE.md` instead of patching symptoms one-by-one.
- **Atomic PRs:** Keep every change set small, self-contained, and trivially revertible; avoid mega-diffs and god files (prefer feature colocation).

## 3. OpenBot 2-Bot Pipeline (100% `agy`, Cross-Family)

- `@poteto` (`claude-sonnet-5-5-high` / `claude-opus-5-5-high`): primary `poteto-agent` owning research, architecture, implementation on a feature branch (`feat/<slice>` / `fix/<slug>`), live verification, `/no-comments`, `verify-hygiene.sh`, and post-review PR delivery (`git push -u origin <branch>`, `gh pr create` with Verification Artifacts + 3-5 bullet Learning Summary, `gh run watch`).
- `@interrogator` (`gemini-4-neon-xhigh`): fresh-context cross-family adversarial reviewer running `/interrogate`, `/blast-radius`, `/correct`, `comment-sicko`, and `/unslop`, writing `PASS` or `NEEDS_FIX` to `handoff/REVIEW.md` and appending systemic patterns to `handoff/GARDENING_QUEUE.md`.
- **Human Merge Gate (Model 2):** Never push directly to `main`, never force-push, never merge PRs autonomously, and never edit `.github/workflows/` from the sandbox PAT; Maulana reviews the PR diff + Learning Summary and performs the final merge to protected `main`.

## 4. Host Guardrails

- **15 GiB RAM Turn-Taking:** Only one bot runs heavy builds or test suites at a time (never run backend pytest/uvicorn alongside frontend vitest/vite build); hand off sequentially via `@mention`.
- **Circuit Breaker (`MAX_RETRIES=3`):** After 2 failures with the same premise, apply `principle-attack-the-premise`; after 3 failures on the same gate, stop and escalate raw error evidence.
- **Anti-Cheating:** Never delete tests, inject skip/xfail markers, weaken assertions, or add lint/type suppressions (`@ts-ignore`, `eslint-disable`, `# type: ignore`, `# noqa`).
- **Strict Sandbox:** Stay inside this project workspace; never read or print `.env` secrets or host credentials.

## 5. JamovAI Product & Runtime Context (Mandatory Read Order)

Read in exact order before starting any slice: `AGENTS.md` -> `handoff/BRIEF.md` -> `docs/FEATURE_MAP.md` -> `handoff/GARDENING_QUEUE.md` (strategic vision also lives in `~/Projects/second-brain/20-projects/jamovai-requirements.md`).

- **Product North Star:** Standalone Jamovi-inspired local statistical web app (`React 19 + TypeScript + Vite + Tailwind v4 + Zustand + @floating-ui/react` + `Python 3.13 + FastAPI + SciPy`) built incrementally toward Jamovi UX parity from easiest-to-integrate first for momentum, with zero-prompt `Ctrl/Cmd+Click` spoken Click-to-Explain as the core wedge.
- **Non-Negotiable UX Contract:** Preserve Citrus palette (`#2B3378`, `#0278C2`, `#F0FEA6` + `#111827`, `#FFED03` glow), zero border/outline/stroke on active explain highlights, shaded independent-scroll Indigo left sidebar vs pure-white continuous right Jamovi document (`0` `.rounded-2xl` outer table cards), `"Try"` landing gate deferring `initialize()`, sticky session-scoped ELI5 depth (`0..4`, `<= 45` words zero-jargon at depth `0`), non-persistent bubble voice icon (always resets `false` on close/reopen), and display-only User Settings vs hidden `Ctrl+Shift+D` Developer Settings (`HTTP 403` when disabled).
- **Structural Privacy & Resource Invariants:** Never send raw dataset rows to any LLM (`data-raw-data-cell="true"` on frontend + Pydantic `ConfigDict(extra="forbid")` on backend); reject stale WebSocket frames where `event.request_id !== activeRequestId` even when `null`; close SQLite handles via `contextlib.closing(...)` (`pytest -W error::ResourceWarning`); keep ONNX TTS lazy-loaded (`< 1.0 GiB` peak RSS) behind `StatsEngine` / `LLMClient` / `TTSProvider` protocols.
- **Isolated Ports & Commit Style:** Run dev/smoke backends on isolated port `8015` (`VITE_API_TARGET=http://127.0.0.1:8015`); never kill or reuse host port `8000` or live local `llama-server` on port `8088` (`qwen3-4b-intent`). Format commits as `<emoji> <type>(<scope>): <concise ASD-STE100 imperative action + purpose>` (`💠 feat`, `🔧 fix`, `📐 refactor`, `🎨 ui`, `📄 docs`, `🧪 test`, `🛡️ security`, `⚡ perf`, `⚙️ chore`), with zero agent names or `Co-Authored-By` trailers.
