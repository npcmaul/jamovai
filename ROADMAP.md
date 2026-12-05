# JamovAI — Milestone 1 Roadmap ("Vertical Walking Skeleton")

**Status:** Milestone 1.8 Complete — Interactive Citrus Landing Page ("Try" Gate), Sticky ELI5 Simplification, Independent-Scroll Branded Sidebar & Live Local LLM Verified (Ready for Final Validation / Milestone 2)  
**Architecture:** Option C — Standalone Local Web App (`React 19 + TypeScript + Vite + Tailwind + Zustand` + `Python 3.13 / FastAPI`)  
**Host Constraints:** 15 GiB RAM Linux (sequential turns only; never run heavy builds/tests in parallel; lazy-load ML weights; total runtime target < 1.0 GiB RAM)  
**Circuit Breaker:** `MAX_RETRIES = 3` per failing build/test gate before escalating to the user.

---

## Target Repository Layout

```text
jamovai-pilot/
├── AGENTS.md
├── DECISION_BRIEF.md
├── ROADMAP.md
├── SECOND_BRAIN_DISTILL.md
├── .gitignore
├── handoff/
│   ├── TASK_PROMPT.md
│   ├── BUILD_REPORT.md
│   └── VALIDATION_REPORT.md
├── backend/
│   ├── pyproject.toml
│   ├── app/
│   │   ├── main.py
│   │   ├── config.py
│   │   ├── schemas/
│   │   ├── stats/
│   │   ├── llm/
│   │   ├── explain/
│   │   └── tts/
│   └── tests/
└── frontend/
    ├── package.json
    ├── tsconfig.json
    ├── vite.config.ts
    ├── src/
    │   ├── store/
    │   ├── api/
    │   ├── audio/
    │   ├── explain/
    │   └── components/
    └── tests/
```

---

## Core Architectural Invariants (Enforced Across Every Slice)

1. **Privacy Invariant:** Raw dataset rows and raw per-observation arrays are NEVER sent to any external LLM or cloud TTS endpoint. Outbound LLM requests contain ONLY `ExplainContextPayload` (schema, group counts, summary stats, active options, diagnostic flags).
2. **Secret Hygiene:** BYOK LLM (`base_url`, `api_key`, `model`) and optional cloud TTS keys are stored exclusively in gitignored local storage (`backend/.local/settings.json`, `chmod 600`), never committed, never echoed back in plaintext on `GET /api/settings`, and never logged.
3. **Adapter Isolation:** `StatsEngine`, `LLMClient`, and `TTSProvider` each sit behind narrow Python `Protocol` interfaces so backends can be swapped in one file.
4. **Canonical Reactive State:** One Zustand store owns dataset selection, analysis options, computed results, settings metadata, and explanation state so UI, Syntax Preview, and `ExplainContextPayload` can never drift out of sync.
5. **Anti-Cheating Gate:** Every slice must pass strict typecheck, lint, unit/integration tests, and live smoke checks with zero skipped/weakened tests.

---

## Sequential Vertical Slices

### Slice 1.1 — Foundation Scaffold, Independent t-test Engine & BYOK Settings
**Goal:** Stand up the full-stack walking skeleton with reactive Independent Samples t-test computation and secure local BYOK settings.

- **Backend (`backend/`, managed by `uv`):**
  - FastAPI app with `/api/health`, `/api/datasets` (built-in `study_scores.csv` + CSV upload), `/api/analyze/independent-ttest`, and `/api/settings` (`GET` masked / `PUT` update).
  - Built-in `study_scores.csv` (48 rows: `study_method` = `Spaced` [n=24] vs `Crammed` [n=24], `exam_score` continuous) deterministically crafted so **Levene's test fails (`p < 0.05`)**, **Shapiro-Wilk passes (`p > 0.05`)**, and **Student's t is significant (`p < 0.05`)**.
  - `StatsEngine` protocol + `SciPyStatsEngine`: Student's t, Welch's t (with exact Welch-Satterthwaite `df`), Levene's test (`center='mean'`, matching Jamovi default), Shapiro-Wilk normality (both per-group and pooled within-group residuals), Cohen's d (pooled SD, `ddof=1`), group descriptives (`n`, `mean`, `sd`, `se`, `median`, `q1`, `q3`, `min`, `max`), and structured `diagnostics` (`levene_p`, `equal_variance_violated`, `shapiro_p_min`, `normality_violated`).
  - Local BYOK Settings persistence (`backend/.local/settings.json`, `0600` perms, `.gitignore` protected): `llm.base_url`, `llm.api_key`, `llm.model`, `tts.provider` (`kokoro` | `piper` | `cloud_ws`), `tts.voice`, `tts.speed`, `tts.cloud_ws_url`, `tts.cloud_api_key`.
- **Frontend (`frontend/`, Vite + React 19 + TypeScript + Tailwind + Zustand):**
  - Jamovi-inspired split-pane workspace:
    - Top bar with JamovAI title, dataset status, and **Settings** button opening the BYOK Settings modal.
    - Left pane: Built-in `study_scores.csv` selector + CSV upload + compact scrollable data preview (first 10 rows / column summary) + Independent Samples t-test options panel (Dependent Var, Grouping Var, checkboxes: `Student's t`, `Welch's t`, `Levene's test`, `Shapiro-Wilk normality`, `Cohen's d`, `Boxplot`).
    - Right pane: Live reactive APA Results Table + Assumption Checks Table + Group Descriptives Table, showing an explicit variance-violation warning badge when `equal_variance_violated` is true.
  - Every toggle triggers reactive recomputation via `/api/analyze/independent-ttest` in **< 150 ms** (with `AbortController` to prevent stale out-of-order responses).
- **Exit Gate:** `pytest` (math verified against analytical reference values + CSV upload + settings masking/permissions), `tsc --noEmit`, `vitest`, `vite build`, and live localhost smoke check (`< 150 ms` analyze latency).

---

### Slice 1.2 — Semantic Grounding (`ExplainContextPayload`) & Click-to-Explain Text Stream
**Goal:** Make every statistical control, assumption check, and result table cell clickable to stream a diagnostic-aware explanation without leaking raw data.

- **Frontend:**
  - Attach typed `data-explain-id` and `data-explain-kind` attributes to all 11 non-plot targets (5 option checkboxes + 6 result/assumption cells).
  - Build `ContextAssembler`: intercepts `Alt+Click` (always) or normal click when **Explain Mode** is toggled on; joins clicked target metadata with the Zustand store snapshot into a strict `ExplainContextPayload` (~300–500 tokens, zero raw rows).
  - Build collapsible **Voice Explainer Bar** (live streaming transcript, active target pill, Explain Mode toggle, Stop button, clear BYOK configuration prompt if no API key is set).
  - WebSocket client for `/ws/explain` with `request_id` correlation and instant cancel event on new click.
- **Backend:**
  - Strict Pydantic v2 `ExplainContextPayload` (`extra="forbid"`, rejects any unexpected/raw-row fields).
  - **Tier-1 Static Concept Cache** (SQLite/JSON): serves instant (< 50 ms) explanations when clicking a control with no active dataset or requesting static concept mode.
  - OpenAI-compatible async streaming `LLMClient` (`httpx` SSE streaming against configured `base_url` / `api_key` / `model`) with a diagnostic-aware system prompt (2–3 spoken sentences, plain spoken math, explicitly cross-checks `diagnostics` so clicking `Student's t p-value` when `equal_variance_violated=true` warns the user and points to Welch's row with actual numbers).
  - **Markdown & Math Sanitizer** (`**`, `` ` ``, `#`, `p < 0.05` → `p less than 0.05`, `α` → `alpha`, `χ²` → `chi squared`) + **Clause/Sentence Chunker** (`.`, `!`, `?` or `,`/`;` > 120 chars).
  - WebSocket `/ws/explain` endpoint supporting cooperative `asyncio.Task` cancellation on `{ type: "cancel", request_id }`.
- **Exit Gate:** Privacy audit test proving outbound LLM body contains zero raw rows, sanitizer/chunker unit tests, mocked streaming LLM + cancellation WebSocket tests, diagnostic-grounding verification test, frontend component tests.

---

### Slice 1.3 — Async `TTSProvider` Streaming (`kokoro-onnx` / `piper` / Cloud WS) + WebAudio Barge-In
**Goal:** Turn the streamed explanation sentences into gapless, low-latency spoken audio with instant click-to-interrupt barge-in.

- **Backend:**
  - Async `TTSProvider` protocol: `stream_pcm(sentences: AsyncIterator[str], voice: str, speed: float) -> AsyncIterator[AudioChunk]`.
  - Concrete adapters:
    1. `KokoroONNXProvider` (default; lazy-loaded on first speech click; uses `kokoro-onnx` `create_stream`; auto-checks local `backend/.local/models/` and provides clean fallback/error if weights are missing).
    2. `PiperProvider` (ultra-fast local ONNX fallback).
    3. `CloudWSTTSProvider` (optional configurable WebSocket streaming TTS adapter).
    4. `DeterministicStubTTSProvider` (zero-weight PCM provider for fast unit/CI tests).
  - Upgrade Tier-1 static concept cache to store/serve cached PCM audio (< 100 ms TTFA).
  - Wire `/ws/explain` producer-consumer pipeline: `LLM stream → Sanitizer → Clause Chunker → TTSProvider → PCM chunks` over WebSocket, ensuring `cancel` terminates both LLM and TTS tasks immediately with zero leaked tasks.
- **Frontend:**
  - `WebAudioStreamPlayer`: manages `AudioContext`, decodes incoming 24 kHz Float32/Int16 PCM chunks, schedules gapless playback via `source.start(nextTime)`, tracks active `AudioBufferSourceNode`s.
  - Instant barge-in: clicking a new target (or Stop) immediately calls `source.stop()` on all queued nodes, resets the audio clock, sends `{ type: "cancel" }`, and begins the new request with zero overlapping voices.
  - Mute/Unmute, Volume/Speed indicator, and TTS provider status badge in the Voice Explainer Bar.
- **Exit Gate:** Rapid 3-click barge-in cancellation test (backend + frontend, zero overlapping streams), TTFA benchmark (< 100 ms Tier-1 cache; < 1.2s local CPU TTS documented with real measurement), RSS RAM measurement (< 1.0 GiB).

---

### Slice 1.4 — Interactive SVG Boxplot, Python Syntax Preview & Milestone 1 E2E Verification
**Goal:** Complete the 12th explainable target (SVG Boxplot), add Jamovi's signature Syntax Preview, and run full Milestone 1 E2E acceptance checks for `agy` validation.

- **Frontend & Backend:**
  - Custom responsive **SVG Boxplot** in the Results pane (rendered when `Boxplot` checkbox is checked) showing per-group IQR box, median line, whiskers, mean diamond, and jittered/outlier markers, with `data-explain-id` hooks on each group's median/spread region so clicking explains real group distribution and spread (including why variance differs when Levene fails!).
  - **Syntax Preview Drawer** (collapsible toggle in Results pane): dynamically renders exact, runnable Python (`scipy.stats` + `numpy`) code matching the current checkboxes, active dataset name, and selected columns, with a one-click Copy button.
  - Full E2E verification script / automated test suite verifying all 5 Milestone 1 Exit Criteria.
- **Documentation & Handoff:**
  - `@jamovai-architect` updates `DECISION_BRIEF.md` (status + measured metrics) and `SECOND_BRAIN_DISTILL.md` (Milestone 1 distilled architecture lessons & trade-offs).
  - Notify user for independent `agy` (Antigravity IDE) audit into `handoff/VALIDATION_REPORT.md`.

---

## Milestone 1 Exit Criteria (Definition of Done)

- [x] **Reactive Speed:** Toggling any t-test option recomputes APA tables + SVG boxplot + Python syntax in `< 150 ms` *(measured live: `3.237 ms`)*.
- [x] **Diagnostic-Aware Grounding:** Clicking `Student's p-value` on `study_scores.csv` (Levene `p = 0.00821`) explicitly injects an assumption alert citing `levene_p`, `student_p = 0.02883`, `welch_p = 0.03061`, and `welch_df = 33.83`.
- [x] **Voice Latency:** Local CPU `kokoro-v1.0.onnx` warm TTFA `< 1.2s` *(measured: `924.7–975.4 ms`)* and Tier-1 SQLite cached audio TTFA `< 100 ms` *(measured: `1.357–1.417 ms`)*.
- [x] **Instant Barge-In:** Rapidly clicking 3 targets cancels prior LLM + TTS tasks cleanly (`llm.cancelled == 2`, `tts.cancelled_count == 2`, live `cancelled=['barge_1','barge_2']`) and stops all prior WebAudio nodes with zero overlap.
- [x] **Zero-Leak Privacy:** Strict Pydantic `extra="forbid"` + `httpx.MockTransport` audit confirms 0 raw `student_id`s, 0 raw rows, and 0 `outliers` arrays outbound; `0600` masked BYOK settings; `git status` confirms 0 `.env*`/`.local/`/`.db`/`.onnx`/`.bin` files.
- [x] **15 GiB RAM Discipline:** Measured backend startup RSS `133.3 MiB` (lazy-loaded) and peak RSS `732.4 MiB` (`< 1.0 GiB` ceiling).

---

## Milestone 1.5 Remediation & UX Upgrade Plan (Post-`agy` Audit + User Spec)

### Tooling & Framework ROI Forecast (Evaluated Before Coding)

| Need | Chosen Tool / Approach | Social Proof & Footprint | ROI Verdict | Rejected Alternatives |
| :--- | :--- | :--- | :--- | :--- |
| Single `.env` config + typed validation | `pydantic-settings` (Slice 1.5) | Official FastAPI standard (~25 kB, wraps `python-dotenv`) | **Install** — Peak ROI: fail-fast typing + `SecretStr` masking, minimal code | Raw `os.getenv` (manual parsing bugs) |
| Anchored chat speech bubble (`Ctrl/Cmd+Click` any text) | `@floating-ui/react` (Slice 1.6) | Engine behind Radix, shadcn/ui, MUI (~10–15 kB tree-shaken gzip) | **Install** — Peak ROI: virtual/DOM anchoring, `flip`, `shift`, `FloatingArrow`, outside-click `useDismiss` | Full UI suites (MUI/Chakra = Veblen bloat); `@radix-ui/react-popover` (trigger-wrapper friction across arbitrary DOM text) |
| Light/Dark mode, contrast & font size (iOS HIG) | Custom Zustand `uiPrefsStore` + CSS variables (Slice 1.6) | 0 extra deps, native Tailwind v4 tokens | **Custom Adaptation** — Peak ROI: ~45 lines, instant reactivity, no SSR overhead | `next-themes` (Next.js SSR overkill for Vite SPA) |
| Citrus palette, Jamovi sidebar/document split & progressive depth | CSS custom properties + Tailwind v4 + Pydantic/Zustand (Slice 1.7) | 0 extra deps (+0.86 kB gzip JS) | **Custom Adaptation** — Peak ROI: zero bundle bloat, deterministic 5-level fallback & WCAG-safe tokens | `react-resizable-panels` (deferred to Milestone 2 spreadsheet), extra theme/prompt frameworks |
| Interactive Citrus landing page, independent scroll & sticky ELI5 | Inline SVG + CSS `@keyframes` + Zustand session memory (Slice 1.8) | 0 extra deps, GPU-composited animations, prefers-reduced-motion safe | **Custom Adaptation** — Peak ROI: interactive animated robot + speech bubbles with zero runtime library bloat | `framer-motion` (~40 kB gzip), `lottie-web` (~55 kB gzip), `three.js` (~150 kB gzip) |

### Slice 1.5 — `agy` Validation Fixes (`B1`–`B3`, `N1`–`N6`), Single `.env` Consolidation & Comprehension Backend (SIGNED OFF)
- **Root-Cause Fixes:** Resolve all 3 blocking `agy` defects (`B1` stale-frame resurrection + unbounded reconnect; `B2` SQLite connection handle leaks verified via `pytest -W error::ResourceWarning`; `B3` `PiperTTSProvider` bounded-queue deadlock) and 6 non-blocking items (`N1`–`N6`).
- **Single `.env` & Local LLM Placeholder:** Install `pydantic-settings`; consolidate all LLM/local-LLM/TTS/dev-gate settings into one gitignored root `.env` (+ committed `.env.example`); add explicit `LocalLLMPlaceholderClient` hook; separate developer settings API (`/api/dev/settings`, gated by `JAMOVAI_DEV_SETTINGS_ENABLED`).
- **Comprehension & On-Demand Voice Backend:** Extend `ExplainContextPayload` (`extra="forbid"`) with `comprehension_tier` (`initial` | `understand` | `partial` | `confused`), `previous_explanation`, and `dataset_loaded`; support WS `speak_text` frame so the per-bubble voice icon speaks existing bubble text without re-calling the LLM; support context-aware answers for any UI text whether a dataset is loaded or empty.

### Slice 1.6 — Jamovi B&W + iOS HIG Redesign: `Ctrl/Cmd+Click` Glow, Floating Speech Bubble & Clean User/Dev Settings (SIGNED OFF)
- **Interaction:** Replace `Alt+Click` and persistent Explain Mode toggle with `Ctrl/Cmd+Click` on all readable text; cursor cue on modifier hold; soft text glow highlight with zero stroke/border; mask raw preview data cells to column metadata to preserve zero-raw-row privacy.
- **Speech Bubble (`@floating-ui/react`):** Floating chat bubble with `<FloatingArrow />` tail anchored to clicked element; closes on outside click or `Escape`; includes 3-tier comprehension pills (`I understand`, `I understand a little`, `I don't understand`) that update the explanation in place; includes non-persistent per-bubble voice icon (resets off when closed).
- **Settings & Visual System:** Remove bottom `VoiceExplainerBar`; limit user Settings modal to Font Size, Contrast, and Dark/Light mode (iOS HIG controls); move API/model configuration into hidden Developer Settings (`Ctrl+Shift+D` when `JAMOVAI_DEV_SETTINGS_ENABLED=true`); apply clinical black-and-white Jamovi document styling with tokenized CSS accent variables (`--accent*`, defaulting to iOS System Blue until exact palette hexes are provided).

### Slice 1.7 — Citrus Branding, Jamovi Document/Control Split & Progressive "Explain again?" Loop (SIGNED OFF)
- **Citrus Palette:** Apply attached `citrus-palette.jpg` branding (`#2B3378` deep indigo, `#0278C2` cerulean accent, `#F0FEA6` soft citrus fill tint, `#FFED03` glow halo) cleanly on clinical black-and-white Jamovi surfaces with WCAG-safe contrast and zero borders/strokes on explain highlights.
- **Layout Distinction:** Separate desktop layout into a shaded left control workspace sidebar (`control-sidebar`) with grouped control cards and a continuous pure-white right Jamovi output document sheet (`results-document`) where academic tables render directly without outer rounded cards.
- **Accessible Progressive Explanations:** Rewrite `fallback.py` (full `ttest.option.*` and stats coverage, zero jargon on simpler tiers) and strengthen `prompts.py` with forbidden-jargon rules; transition the bubble footer after comprehension selection to `"Explain again?"` with adaptive `Simpler` and `More technical` controls backed by `refinement_direction` and `revision_step`.
- **Tooling ROI:** `0` new dependencies added (`CSS` custom properties, existing Tailwind v4 + Zustand + Pydantic stack).

### Slice 1.8 — Interactive Citrus Landing Page ("Try" Gate), Sticky ELI5 Simplification, Independent-Scroll Branded Sidebar & Live Local LLM (SIGNED OFF)
- **Live Local LLM & `agy` Closure:** Create gitignored root `.env` pointing to active `http://127.0.0.1:8018/v1` (`Qwen3-4B-Instruct-2507`), add `normalize_chat_completions_url` + `ThinkTagStreamFilter` in `backend/app/llm/client.py` and `text_pipeline.py`, and gate legacy `/api/settings` behind `JAMOVAI_DEV_SETTINGS_ENABLED`.
- **True ELI5 Floor & Sticky Simplification:** Tighten `fallback.py` Depth `0` (`<= 45` words) and `prompts.py` `ELI5 MODE` to zero statistical jargon with cycling analogies; persist session-scoped simplified/ELI5 levels per target and across targets in `explainStore.ts` so closing and reopening preserves simplified depth and resumes directly on `"Explain again?"` (while keeping bubble voice OFF on close).
- **Branded Sidebar, Independent Scroll & Colored Card Accents:** Upgrade `control-sidebar` to a Citrus Indigo-tinted surface with independent desktop viewport scrolling (`lg:overflow-y-auto overscroll-contain`), distinct scrollbars from `results-document`, and Indigo/Cerulean colored left card borders (`DatasetPanel`, `TTestOptionsPanel`).
- **Interactive Citrus Landing Page ("Try" Gate):** Add `LandingPage.tsx` with animated inline-SVG tutor robot reading an APA statistical document, clickable hotspots, interactive `Standard` / `ELI5` speech bubble toggle, and `"Try"` gate deferring workspace mount/initialization until clicked (`0` new packages).
