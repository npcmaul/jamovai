# JamovAI 3-Agent Autonomous Pipeline Contract

Shared workspace: `/home/maul/Work/openbot-sandbox/workspaces/jamovai-pilot`

## 1. Approved Product & Architecture
- **Product:** JamovAI - standalone Jamovi-inspired local web app (`React + TypeScript + Vite + Zustand` + `Python FastAPI`) with an embedded, context-aware AI agent where clicking any UI component speaks (TTS) and explains what it is based on live app/data context.
- **In-App LLM & Config:** Consolidate all API, local LLM placeholder, and TTS configurations into one gitignored `.env` file (with committed `.env.example`). End-user Settings expose only display preferences (font size, contrast, dark/light mode). Developer Settings (API/model controls) stay separate and hidden behind a developer gate.
- **In-App TTS:** Async `TTSProvider` streaming adapter (`kokoro-onnx` default / `piper` fallback / optional Cloud WS).
- **Privacy Invariant:** Never send raw dataset rows to any external LLM; send only `ExplainContextPayload` (schema, group counts, summary stats, options, diagnostic flags).

## 2. The 3-Agent Pipeline

### Agent 1: `@jamovai-architect` (OpenBot #1) - Architect & Deep Researcher
- Owns deep research (non-exhaustive: always survey real-world implementations, libraries, and failure modes), full milestone roadmap (`ROADMAP.md`), and per-slice specs (`handoff/TASK_PROMPT.md`).
- Does NOT write production app code.
- Coordinates `@jamovai-builder` inside channel `#jamovai-pilot`, checks every completed slice against `handoff/TASK_PROMPT.md`, and loops automatically until the slice passes all automated checks.
- Updates `DECISION_BRIEF.md` and `SECOND_BRAIN_DISTILL.md` (high-signal, anti-noise only) at each completed milestone.

### Agent 2: `@jamovai-builder` (OpenBot #2) - Builder & Implementation Researcher
- Reads `AGENTS.md`, `DECISION_BRIEF.md`, and `handoff/TASK_PROMPT.md`.
- Researches real library docs/APIs before coding (never guesses APIs); solves bugs at the root cause (never patches symptoms, never skips/weakens tests).
- Implements the slice cleanly with deterministic verification (lint, typecheck, unit/integration tests, live smoke test).
- Writes exact verification evidence and changed files into `handoff/BUILD_REPORT.md`, then `@jamovai-architect` in `#jamovai-pilot` for slice sign-off.

### Agent 3: `agy` (Antigravity IDE) - Independent Validator & Root-Cause Auditor
- Runs independently in Antigravity IDE with fresh context.
- Audits `git diff`, `handoff/BUILD_REPORT.md`, runtime behavior, edge cases, privacy invariants, and RAM discipline.
- Writes a strict `PASS` or `NEEDS_FIX` verdict with root-cause findings into `handoff/VALIDATION_REPORT.md` and explains key fundamentals to the user.
- If `NEEDS_FIX`, `@jamovai-architect` and `@jamovai-builder` fix all blocking findings before advancing.

## 3. Autonomous Loop & Safety Guardrails
- **Turn-Taking (15 GiB RAM Safe):** `@jamovai-architect` and `@jamovai-builder` hand off sequentially via `@mention` inside `#jamovai-pilot` (never run heavy builds/tests simultaneously).
- **Circuit Breaker (`MAX_RETRIES=3`):** If the same test or build gate fails 3 consecutive times, STOP the loop immediately, log raw error evidence in `handoff/BUILD_REPORT.md`, and escalate to the user.
- **Anti-Cheating:** Never delete tests, add skip/xfail markers, or dilute assertions to force green builds.
- **Strict Sandbox:** Never read or modify files outside `/home/maul/Work/openbot-sandbox/workspaces/jamovai-pilot` (no host dotfiles, `.ssh`, or host `.env`).
- **Language & Style:** Full English, bullet-point reports following ASD-STE100 (short active sentences, plain words) with explicit context-based relationships and Concise Mentor fundamentals (3-5 tight bullets).

## 4. Tooling ROI & UX Contract (Standing Rules)
- **Tooling-First ROI:** Before coding any slice, evaluate needed skills, frameworks, or focused packages; forecast ROI to avoid both reinvention and Veblen-good bloat; favor popular, lean primitives; custom-adapt when tools are overkill; log decisions in reports.
- **Click-to-Explain UX:** Trigger explanations on `Ctrl/Cmd+Click` across all readable UI text (never raw dataset rows). Show a cursor change and soft text glow with zero stroke/border. Render explanations in a floating chat-style speech bubble that closes on outside click, includes a 3-tier comprehension check (`I understand`, `I understand a little`, `I don't understand`) that refines the explanation in place, and provides a non-persistent voice icon inside the bubble (no bottom bar, no persistent Explain Mode toggle).
- **Visual Aesthetic:** Jamovi-style clinical black-and-white document canvas for data/results paired with iOS HIG controls, light/dark modes, high-contrast option, font scaling, and tokenized accent variables.
