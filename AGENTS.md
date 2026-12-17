# Project Agent Contract (`backnotprop/pstack` + Seamless OpenBot 2-Bot `agy`, `agent-stack` v2.3.0)

## 1. Two-Layer Workflow & Boundaries

1. **Strategic Layer (Pre-Execution, Alexandr Wang 4-Step):**
   - Qualify scope, real-world best reference, and kill criterion in `handoff/BRIEF.md` (keep `<= 55` lines; archive completed milestones to `docs/archive/`).
   - For novel `0 -> 1` UX/behavior forks with no precedent, run `playbooks/prototype.md` (`principle-exhaust-the-design-space`, 2-3 throwaway variants in a scratch dir -> pick direction -> discard scratch) before locking `docs/ROADMAP.md` (`playbooks/multi-phase-plan.md`).
   - **Solo Evidence Mode (Default):** Human steering happens at **two seamless OpenBot touchpoints** (Pre-Slice `/slice-grill` and Post-Slice 1-Screen Evidence Report + 1-Click Push), eliminating heavy external GitHub PR ceremonies. Direct pushes to `main`, non-`origin` remotes, and `.github/workflows/` edits remain blocked by managed Git `pre-push` hooks and PAT scope.
2. **Execution Layer (In-Repo, Unmodified `backnotprop/pstack` + `/slice-grill`):**
   - Start every queued slice in `docs/ROADMAP.md` with 1 frontier round of `/slice-grill` (`/reframe` + `/sharpen` polished real-world defaults).
   - Execute with unmodified `pstack` (`/poteto-mode`, 60 skills, 24 principles, `/architect`, `/tdd`, `/correct`, `/statechart`, `/interrogate`, `/no-comments`).
   - Map Cursor idioms to `agy` via `~/Projects/github/npcmaul/agent-stack/pstack/docs/harness/antigravity.md`.

## 2. Verification-First, Read-Tax Hygiene & Hard Constraints

- **No Meat Proxy & Lean Context:** Keep `docs/ROADMAP.md` (`<= 60` lines) and `docs/FEATURE_MAP.md` indexed so agents do not burn context reading monolithic history; archive `WEEDED` rows out of `handoff/GARDENING_QUEUE.md` into `docs/archive/GARDENING_QUEUE_WEEDED.md`.
- **Hard Enforcement > Soft Rules:** Encode recurring anti-patterns (`Count >= 2` in `handoff/GARDENING_QUEUE.md`) into shared contract tests, strict types, linters, or Git hooks so bug classes cannot repeat across slices.
- **Atomic Slices (`<= 400` net logic LoC):** Keep every slice small and trivially revertible; split large vertical slices into `.a` (backend/contracts) and `.b` (frontend/UI) or `.c` (Click-to-Explain).

## 3. OpenBot 2-Bot Seamless Loop (100% `agy`, Cross-Family)

- **`@poteto`** (`claude-sonnet-5-5-high` / `claude-opus-5-5-high`): runs `/slice-grill` before coding -> builds on `feat/<slice>` (or `fix/<slug>`) -> verifies live artifact -> `/no-comments` -> `verify-hygiene.sh --base origin/main` -> hands off to `@interrogator`. After `@interrogator PASS` matching `HEAD` SHA, presents a **1-Screen Evidence Report** (diff stat, top `@interrogator` fix, live smoke/URL/screenshot) and waits for **1-Click Push** in OpenBot. Once approved, runs `git push -u origin <branch>` and (with sandbox `gh` repo-scoped PAT active) `gh pr create --fill && gh pr merge --squash --delete-branch && git checkout main && git pull --ff-only`, then immediately opens `/slice-grill` for the next `TODO` slice in `docs/ROADMAP.md`.
- **`@interrogator`** (`gemini-4-neon-xhigh`): fresh-context cross-family adversarial reviewer running `/interrogate`, `/blast-radius`, `/correct`, `comment-sicko`, and `/unslop`; writes `PASS` or `NEEDS_FIX` + 1-line Top Finding Fixed to `handoff/REVIEW.md`, appends systemic patterns to `handoff/GARDENING_QUEUE.md`, and on `PASS` updates the slice status directly in `docs/ROADMAP.md` and `docs/FEATURE_MAP.md`.

## 4. Host Guardrails

- **15 GiB RAM Turn-Taking:** Only one bot runs heavy builds or test suites at a time (never run backend pytest/uvicorn alongside frontend vitest/vite build); hand off sequentially via `@mention`.
- **Circuit Breaker (`MAX_RETRIES=3`):** After 2 failures with the same premise, apply `principle-attack-the-premise`; after 3 failures on the same gate, stop and escalate raw error evidence.
- **Anti-Cheating:** Never delete tests, inject skip/xfail markers, weaken assertions, or add lint/type suppressions (`@ts-ignore`, `eslint-disable`, `# type: ignore`, `# noqa`).
- **Strict Sandbox:** Stay inside this project workspace; never read or print `.env` secrets, private keys, `~/.config/gh/*`, `gh auth token`, `GH_TOKEN`/`GITHUB_TOKEN`, or host credentials; never force-push, use `--no-verify`, push directly to `main`, or edit `.github/workflows/`.

## 5. JamovAI Product & Runtime Context (Mandatory Read Order)

Read in exact order before starting any slice: `AGENTS.md` -> `handoff/BRIEF.md` -> `docs/ROADMAP.md` -> `docs/FEATURE_MAP.md` -> `handoff/GARDENING_QUEUE.md` (strategic vision also lives in `~/Projects/second-brain/20-projects/jamovai-requirements.md`).

- **Product North Star:** Standalone Jamovi-inspired local statistical web app (`React 19 + TypeScript + Vite + Tailwind v4 + Zustand + @floating-ui/react` + `Python 3.13 + FastAPI + SciPy`) built incrementally toward Jamovi UX parity from easiest-to-integrate first for momentum, with zero-prompt `Ctrl/Cmd+Click` spoken Click-to-Explain as the core wedge.
- **Non-Negotiable UX Contract:** Preserve Citrus palette (`#2B3378`, `#0278C2`, `#F0FEA6` + `#111827`, `#FFED03` glow), zero border/outline/stroke on active explain highlights, shaded independent-scroll Indigo left sidebar vs pure-white continuous right Jamovi document (`0` `.rounded-2xl` outer table cards), `"Try"` landing gate deferring `initialize()`, sticky session-scoped ELI5 depth (`0..4`, `<= 45` words zero-jargon at depth `0`), non-persistent bubble voice icon (always resets `false` on close/reopen), and display-only User Settings vs hidden `Ctrl+Shift+D` Developer Settings (`HTTP 403` when disabled).
- **Structural Privacy & Resource Invariants:** Never send raw dataset rows to any LLM (`data-raw-data-cell="true"` on frontend + Pydantic `ConfigDict(extra="forbid")` on backend); reject stale WebSocket frames where `event.request_id !== activeRequestId` even when `null`; close SQLite handles via `contextlib.closing(...)` (`pytest -W error::ResourceWarning`); keep ONNX TTS lazy-loaded (`< 1.0 GiB` peak RSS) behind `StatsEngine` / `LLMClient` / `TTSProvider` protocols.
- **Isolated Ports & Commit Style:** Run dev/smoke backends on isolated port `8015` (`VITE_API_TARGET=http://127.0.0.1:8015`); never kill or reuse host port `8000` or live local `llama-server` on port `8088` (`qwen3-4b-intent`). Format commits as `<emoji> <type>(<scope>): <concise ASD-STE100 imperative action + purpose>` (`💠 feat`, `🔧 fix`, `📐 refactor`, `🎨 ui`, `📄 docs`, `🧪 test`, `🛡️ security`, `⚡ perf`, `⚙️ chore`), with zero agent names or `Co-Authored-By` trailers.
