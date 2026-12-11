<div align="center">

# JamovAI

**Standalone Jamovi-inspired statistical workspace with zero-prompt `Ctrl/Cmd+Click` context-aware explanations, progressive ELI5 simplification, and local-first streaming TTS.**

[![CI](https://github.com/npcmaul/jamovai/actions/workflows/ci.yml/badge.svg)](https://github.com/npcmaul/jamovai/actions/workflows/ci.yml)
[![Backend: FastAPI + SciPy](https://img.shields.io/badge/Backend-FastAPI%20%2B%20SciPy-009688.svg)](backend/pyproject.toml)
[![Frontend: React 19 + Vite](https://img.shields.io/badge/Frontend-React%2019%20%2B%20Vite-0278C2.svg)](frontend/package.json)
[![Milestone 1: Verified](https://img.shields.io/badge/Milestone%201-83%20Pytest%20%7C%2026%20Vitest-2E8555.svg)](#4-empirical-validation)

[Purpose](#1-system-purpose-and-scope) · [Architecture](#2-architecture-and-workflow) · [Structure](#3-repository-structure) · [Validation](#4-empirical-validation) · [Quickstart](#5-quickstart) · [Reading Order](#6-reading-order-and-licensing)

</div>

JamovAI is a local-first statistical web workspace built for students and analysts who want Jamovi's reactive split-pane workflow paired with an embedded spoken tutor.
Instead of writing chat prompts about statistical output, users `Ctrl/Cmd+Click` any readable control, assumption check, APA result cell, or SVG boxplot region to open an anchored explanation grounded in live summary statistics.

---

## 1. System Purpose and Scope

### Inside Scope (Milestone 1 Verified)

- **Reactive Statistical Analysis:** Built-in `study_scores.csv` plus `.csv` upload (`<= 5 MiB`, LRU cap `10` uploads) running Independent Samples t-test (`Student's t`, `Welch's t`, `Levene's` homogeneity check, `Shapiro-Wilk` normality check, `Cohen's d`), interactive SVG boxplot, and runnable Python (`scipy`/`numpy`) syntax generation.
- **Zero-Prompt Click-to-Explain:** Capture-phase `Element`-safe `Ctrl/Cmd+Click` across HTML and SVG targets opens a floating `@floating-ui/react` bubble with a 3-tier comprehension loop (`0..4` depth), zero-jargon ELI5 analogies (`<= 45` words), session-sticky simplified depth, and instant click-to-interrupt barge-in.
- **Structural Zero-Raw-Row Privacy:** Raw dataset rows never leave the local machine; preview cells mark `data-raw-data-cell="true"` on the frontend and backend Pydantic models enforce `ConfigDict(extra="forbid")` on `ExplainContextPayload`.
- **Local-First Streaming Voice & LLM:** Pluggable `StatsEngine`, `LLMClient` (local OpenAI-compatible SSE with `<think>` stream stripping, optional remote endpoint, or deterministic offline fallback), and lazy-loaded `TTSProvider` (`kokoro-onnx`, optional `piper`, or `cloud_ws`) backed by a SQLite Tier-1 concept/audio cache.
- **Clean Settings Boundary:** End-user Settings expose only theme, contrast, and font size, while Developer Settings (`Ctrl+Shift+D`) remain hidden and return HTTP `403` unless `JAMOVAI_DEV_SETTINGS_ENABLED=true`.

### Outside Scope (Milestone 1)

- Jamovi `.omv` binary format parsing, embedded R / `jmv` runtime integration, and desktop packaging (deferred to later milestones).
- Multi-user authentication, cloud database sync, or raw-row transmission to external LLM APIs.

---

## 2. Architecture and Workflow

```text
Frontend (React 19 + TypeScript + Vite + Zustand + @floating-ui/react + WebAudio)
  |-- POST /api/analyze/independent-ttest --> FastAPI + SciPyStatsEngine --> APA tables + SVG Boxplot + Python syntax
  |-- Ctrl/Cmd+Click (Element capture) -----> ContextAssembler (zero raw rows)
  |-- WS /ws/explain (explain_request / speak_text / cancel)
        v
Backend (Python 3.13 + FastAPI + Uvicorn)
  |-- Tier-1 SQLite Cache (contextlib.closing) --> instant concept/audio hit
  |-- Tier-2 Pipeline: OpenAI-compatible SSE (ThinkTagStreamFilter) or Deterministic Fallback
        --> Speech Sanitizer + Clause Chunker --> Lazy TTSProvider (kokoro-onnx / piper / cloud_ws)
        --> 24 kHz PCM16 chunks + text deltas back to WebAudio barge-in queue
```

Engineering execution in this repository follows `agent-stack` (`backnotprop/pstack` + OpenBot 2-bot `@poteto` / `@interrogator` workflow) defined in [AGENTS.md](AGENTS.md), [handoff/BRIEF.md](handoff/BRIEF.md), and [docs/FEATURE_MAP.md](docs/FEATURE_MAP.md).

---

## 3. Repository Structure

```text
jamovai/
├── .env.example                 # Consolidated config template (no secrets, local LLM disabled by default)
├── .github/workflows/ci.yml     # Automated backend, frontend, and repo hygiene CI
├── AGENTS.md                    # Active project agent contract (agent-stack Layer 4)
├── README.md                    # System overview, validation scoreboard, and quickstart
├── backend/
│   ├── pyproject.toml           # Python 3.13 deps (FastAPI, SciPy, kokoro-onnx, pydantic-settings)
│   ├── data/study_scores.csv    # Deterministic 48-row demo dataset (Levene fails -> recommends Welch)
│   ├── app/
│   │   ├── main.py              # FastAPI HTTP + WebSocket entrypoint and dev settings gate
│   │   ├── config.py            # Typed pydantic-settings .env + 0600 local settings store
│   │   ├── schemas/             # Strict extra="forbid" contracts (dataset, stats, explain, settings)
│   │   ├── stats/               # StatsEngine protocol, SciPyStatsEngine, datasets, Python syntax
│   │   ├── llm/                 # Async OpenAI-compatible SSE client + ThinkTagStreamFilter
│   │   ├── explain/             # WS pipeline, SQLite cache, 5-depth fallback, prompts, chunker
│   │   └── tts/                 # Async TTSProvider adapters (kokoro, piper, cloud_ws, stub)
│   └── tests/                   # 13 test modules (83 parametrized tests)
├── frontend/
│   ├── package.json             # React 19, Vite 6, Tailwind v4, Zustand, @floating-ui/react, Vitest
│   ├── src/
│   │   ├── api/                 # REST client + strict request_id WebSocket transport
│   │   ├── audio/               # Gapless WebAudio 24 kHz PCM player with instant barge-in
│   │   ├── components/          # LandingPage, DatasetPanel, TTestOptionsPanel, ResultsPane, BoxplotSVG, ExplainBubble
│   │   ├── explain/             # Capture-phase zero-raw-row ContextAssembler
│   │   └── store/               # Zustand stores (workspace, explain sticky ELI5, UI prefs)
│   └── tests/                   # 10 Vitest test suites (26 tests)
├── docs/
│   ├── FEATURE_MAP.md           # Materialized technical memory, DX commands, invariants, gotchas
│   └── archive/m1-legacy/       # Archived M1 3-agent contract and historical reports
└── handoff/
    ├── BRIEF.md                 # Approved Milestone 2 Wang Memo (momentum-first plan)
    └── GARDENING_QUEUE.md       # Pattern Buffer Queue for systemic lint and debt sweeps
```

---

## 4. Empirical Validation

All checks below were executed sequentially on Linux (`x86_64`, `15 GiB` RAM) against the cloned Milestone 1 codebase:

| Gate | Command | Result | Status |
|---|---|---|---|
| **Backend Lint** | `cd backend && .venv/bin/ruff check app tests` | `0` errors | **PASS** |
| **Backend Tests (Strict Resource Warnings)** | `cd backend && .venv/bin/pytest -v -W error::ResourceWarning` | `83 / 83` passed (`0` skipped, `0` `ResourceWarning`s) | **PASS** |
| **Frontend Typecheck** | `cd frontend && npx tsc --noEmit` | `0` errors (`strict: true`) | **PASS** |
| **Frontend Tests** | `cd frontend && npm test -- --run` | `10` files / `26 / 26` passed | **PASS** |
| **Frontend Build** | `cd frontend && npm run build` | `375.94 kB` JS (`111.37 kB` gzip) | **PASS** |
| **Isolated Live Smoke (Port `8015`)** | Live `uvicorn` + `POST /api/analyze/independent-ttest` + `WS /ws/explain` | `6.786 ms` compute, Levene `p = 0.00821` -> Welch `p = 0.03061`, ELI5 `24` words, startup `127.0 MiB` / peak `128.3 MiB` RSS, `/api/settings` HTTP `403` | **PASS** |
| **Hygiene Gate** | `bash ~/Projects/github/npcmaul/agent-stack/scripts/verify-hygiene.sh --json .` | `5 / 5` checks passed (`0` failures) | **PASS** |

---

## 5. Quickstart

### Prerequisites

- `uv` (`>= 0.13`, manages pinned Python `3.13`)
- `node` (`>= 22`) and `npm`

### Run Locally (Isolated Port `8015`)

```bash
# 1. Optional local config (keep .env gitignored; defaults fall back cleanly without a local LLM)
cp .env.example .env

# 2. Start backend on isolated port 8015
cd backend
uv sync --frozen
.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8015

# 3. In a second terminal, start frontend bound to port 8015
cd frontend
npm ci
VITE_API_TARGET=http://127.0.0.1:8015 npm run dev
```

Open `http://127.0.0.1:5173`, click **Try**, toggle t-test options, and `Ctrl+Click` (or `Cmd+Click` on macOS) any label, result cell, or boxplot region.

---

## 6. Reading Order and Licensing

- **Reading Order:** [README.md](README.md) -> [docs/FEATURE_MAP.md](docs/FEATURE_MAP.md) -> [handoff/BRIEF.md](handoff/BRIEF.md) -> [handoff/GARDENING_QUEUE.md](handoff/GARDENING_QUEUE.md) -> [AGENTS.md](AGENTS.md).
- **Dependency License Notice:** Core web and statistical dependencies (`React`, `Vite`, `Zustand`, `FastAPI`, `SciPy`, `NumPy`) use permissive MIT/BSD licenses.
  Default local TTS (`kokoro-onnx`, MIT wrapper + Apache-2.0 Kokoro-82M weights) pulls transitive `espeakng-loader` / `phonemizer` bundling `libespeak-ng` (**GPL-3.0-or-later**), and optional `piper-tts` (`OHF-Voice/piper1-gpl`) is **GPL-3.0-or-later**; both are isolated behind `backend/app/tts/base.py` (`TTSProvider`).
