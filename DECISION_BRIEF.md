# JamovAI — Milestone 0 Architecture Decision Brief

**Status:** Milestone 1.6 Complete — Slices 1.5–1.6 Remediation & UX Redesign Verified (Ready for `agy` Re-Validation)  
**Target Environment:** 15 GiB RAM Linux (Omarchy / Wayland)  
**Goal:** A modernized Jamovi-style statistical workspace where clicking any UI component (test, option, assumption check, table cell, p-value, or plot) speaks and displays a concise, live-context-aware explanation.

---

## Executive Recommendation

**Choose Option C: Lightweight Standalone Jamovi-Inspired Local Web App** (`React + TypeScript + Vite` frontend + `Python FastAPI` statistical & AI/TTS backend), with a **pluggable Compute Adapter** (Python `scipy`/`statsmodels` first; optional R `jmv` later) and **local-first `kokoro-onnx` / `piper` TTS** (optional cloud streaming fallback).

- **Why it wins:** Full DOM and state-tree ownership is *mandatory* for deterministic, sub-second click-to-explain across every option, assumption check, table cell, and plot. Forking Jamovi (Option A) traps a solo student in a 4-language AGPLv3 build pipeline, while a companion/sidecar (Option B) cannot reliably read clicked controls or unsaved options inside Jamovi's closed UI sandbox.
- **Core CS fundamentals unlocked:** Reactive unidirectional state management, async producer-consumer streaming pipelines (LLM → sentence chunker → TTS → WebAudio), Adapter-based process/IPC decoupling, and structured semantic grounding.
- **15 GiB RAM Linux bottleneck avoided:** Skipping Electron saves ~200–350 MB of duplicate Chromium overhead immediately; total JamovAI footprint stays under **~0.6–0.9 GiB RAM** (browser tab + FastAPI + SciPy/Statsmodels + lazy-loaded `kokoro-onnx`), leaving >13 GiB free for your IDE, browser, and OS.
- **Upgrade path preserved:** Because the UI is standard web tech talking to a localhost HTTP/WebSocket API, you can wrap it in **Tauri 2.0** (~40–80 MB via system WebKitGTK) at Milestone 3+ or add `.omv` import/export later without rewriting core code.

---

## 1. Jamovi Internals & Core Architectural Options (A vs. B vs. C)

### How Jamovi Actually Works Under the Hood
Inspecting `jamovi/jamovi` reveals a **4-tier polyglot client-server architecture** wrapped in Electron:
1. **Desktop Shell (Electron):** Bundles Chromium + Node.js and points a browser window at a local web server.
2. **Client UI (`client/`):** Custom lightweight HTML/CSS/JavaScript (not standard React/Vue) rendering the spreadsheet, menus, and analysis panels. Analysis controls are compiled declaratively from `.u.yaml` schemas.
3. **Server Coordinator (`server/`):** Embedded Python **Tornado** async web server handling HTTP/WebSocket requests, session state, and module routing.
4. **Compute Bridge & Engine (`engine/` + R):** A C++ engine using **Google Protocol Buffers (Protobuf)** over IPC/sockets to orchestrate an embedded **R runtime** running `jmvcore` (R6 classes) and `jmv` (CRAN statistical routines). Saved `.omv` files are ZIP archives containing `metadata.json`, binary `data.bin`, `xdata.json`, and serialized analysis folders.
5. **Licensing & Module Sandbox:** Core `jamovi/jamovi` is licensed under **AGPLv3** (strong network copyleft). Community modules use `.a.yaml` (options), `.u.yaml` (UI layout), `.r.yaml` (result schema), and optional `.events.js` / inline JS (2.6.11+), but **cannot inject arbitrary DOM overlays, global click interceptors across core panels, custom React/WebAudio players, or cell-level listeners on core `jmv` tables**.

### Option A vs. Option B vs. Option C Comparison

| Dimension | Option A: Fork & Modify Jamovi | Option B: Jamovi Companion / Sidecar + Module | Option C: Standalone Jamovi-Inspired App (Recommended) |
| :--- | :--- | :--- | :--- |
| **Click-Any-Element Explainability** | Possible only via deep invasive patches to legacy JS client & result renderer | **Broken / Fragile** (module sandbox blocks core DOM interception; requires brittle Wayland OCR/a11y hacks) | **First-class** (every control, table cell, and plot owns semantic context hooks) |
| **Live App State Capture** | Coupled to Protobuf + Tornado + undocumented JS UI internals | Partial (`jmvconnect` reads dataset columns, not live clicked controls or unsaved options) | **Exact & Instant** (<1 ms snapshot from central reactive store) |
| **Build & Tech Complexity** | **Very High** (Electron + custom JS + Python Tornado + C++ + Protobuf + R + Docker/`just`) | Medium (external app + Jamovi IPC/file watcher + fragile screen bridge) | **Low & Clean** (TypeScript/React + Python/FastAPI) |
| **Statistical Breadth Day 1** | ✓ Huge (`jmv` + 100+ R modules) | ✓ Huge (delegates to Jamovi) | Small initially (expand test-by-test; optional R `jmv` adapter later) |
| **RAM Footprint (15 GiB Linux)** | Heavy (~500 MB–1.2 GB+ Electron + Python + C++ + R before AI/TTS) | Heavy (runs full Jamovi + separate companion + AI/TTS) | **Lean (~0.6–0.9 GiB total including local TTS)** |
| **License Flexibility** | Locked to **AGPLv3** | Mixed (your companion free; Jamovi AGPLv3) | **Permissive (MIT/BSD/Apache-2.0)** *(avoid GPLv3 `pingouin` if commercializing)* |
| **Learning Leverage (3rd-Sem CS)** | Low (fighting upstream build tooling & merge conflicts) | Low–Medium (fighting IPC/Wayland workarounds) | **Maximum** (state machines, streaming, WebAudio, API design, stats math) |

#### Mentor Takeaway (Why Option C Wins)
- **Architectural Law:** When a product's signature interaction (*click any UI element → explain live context*) cuts across every pixel of the interface, you **must own the rendering tree and state store**. Bolting it onto a closed/foreign UI framework creates permanent friction.
- **Hidden Bottleneck in Option A:** Rebasing custom UI hooks against upstream `jamovi/jamovi` commits + debugging cross-language Protobuf/Tornado/R crashes consumes 80% of development time before you even build TTS.
- **Hidden Bottleneck in Option B:** On Linux/Wayland (Omarchy), external windows are intentionally isolated from reading another app's pointer target or screen pixels without compositor permissions; falling back to screenshots + Vision LLMs adds 2–4 seconds of latency and misreads tiny decimals.

---

## 2. Broader Landscape Survey (Non-Exhaustive)

### A. Statistical GUIs & Computational Runtimes

| Tool / Stack | Core Stack | Paradigm | License | Key Lesson for JamovAI |
| :--- | :--- | :--- | :--- | :--- |
| **Jamovi** | Electron + JS + Python Tornado + C++/Protobuf + R (`jmv`) | Split-pane spreadsheet + reactive APA results + Syntax Mode | AGPLv3 | **Gold standard UX**: live reactive recomputation + Syntax Mode teaches users the code behind clicks. |
| **JASP** | C++ / Qt (QML) + Embedded R | Native desktop Bayesian & Frequentist GUI | AGPLv3 | Native C++/Qt is snappy, but heavy to develop/embed modern web/AI/WebAudio UX. |
| **BlueSky Statistics** | C# (.NET/WPF) + Embedded R/Python | SPSS-style dialog menus + StatGPT (Pro) | Proprietary | Proves demand for AI inside menu-driven stats, but modal dialogs feel dated vs. Jamovi's live split pane. |
| **Positron** | Code OSS (Electron/TS) + Modular R/Python Kernels | Code-first Data Science IDE + Positron Assistant | Elastic 2.0 | Great runtime-inspection pattern (reading live DataFrames/types), but designed for coders, not point-and-click learners. |
| **Orange3** | Python + PyQt + NumPy/scikit-learn | Visual drag-and-drop workflow canvas | GPLv3 | Excellent educational mental model for ML pipelines, less suited to Jamovi-style instant APA hypothesis testing. |
| **KNIME** | Java (Eclipse RCP) + Python/R bridges | Enterprise node-based ETL/analytics | GPLv3 / Commercial | Heavy JVM RAM footprint; overkill for a lightweight student workspace. |
| **PSPP** | C + GSL + GTK+ | Classical SPSS clone | GPLv3 | Ultra-low RAM, but rigid C/GTK UI makes rich AI/audio interactivity painful. |
| **Radiant** | R + Shiny (HTML/JS reactive server) | Browser-based R statistical GUI | AGPLv3 | Validates running a statistical GUI directly in localhost browser tabs. |
| **WebR + DuckDB-Wasm / Pyodide** | Pure Browser WebAssembly (WASM) | Zero-backend client-side compute | MIT / GPL / MPL | Great privacy & zero server install, **but** hits 2–4 GB 32-bit WASM RAM ceiling, 2–10s cold-start downloads, single-threaded R/Python workers, and cannot comfortably co-host local neural TTS in the same tab heap. |

### B. Agentic Data-Analysis Tools (Where JamovAI Differentiates)

| Tool | Interaction Model | How It Grounds Context | Gap That JamovAI Fills |
| :--- | :--- | :--- | :--- |
| **Julius AI** | Chat-first web SaaS | Uploads file → sandboxed Python codegen & self-correction | Hides statistical controls behind chat; users don't learn *what* assumptions/options mean. |
| **Positron Assistant** | IDE sidebar + code-in-place | Queries live R/Python kernel variables, types, summaries (`ellmer`/`chatlas`) | Assumes user already writes R/Python code. |
| **Marimo AI** | Reactive DAG Python notebooks | `@df` variable references + deterministic reactive cell graph | Still code-centric; no point-and-click statistical workspace or voice tutor. |
| **Hex Magic** | Collaborative SQL/Python notebooks | Warehouse schemas + dbt semantic layer | Enterprise BI focus, not student statistical pedagogy. |

**JamovAI's Unique Wedge:** Every major AI data tool is **chat-first or code-first**. JamovAI is **workspace-first, zero-prompt, and spoken**—you never have to type *"What does Levene's test p = 0.012 mean for my Student's t-test?"*; you just click the cell and hear the answer in under a second.

### C. Context-Aware UI Explainer Patterns

| Pattern | Mechanism | Latency / Token Cost | Verdict for JamovAI |
| :--- | :--- | :--- | :--- |
| **1. Semantic DOM Attributes + Reactive Store Snapshot** *(e.g., `data-explain-*` + Zustand, inspired by CopilotKit `useCopilotReadable` + DevTools Inspector)* | Components emit typed IDs/keys; clicking in Explain Mode joins the clicked target with the live analysis & summary-stat store. | **<1 ms capture; ~300–600 tokens** | **Winner.** Deterministic, zero hallucinated values, works identically on controls, cells, and SVG plots. |
| **2. Accessibility Tree (ARIA / AT-SPI)** | Scrapes OS/DOM accessibility labels at click coordinates. | Fast, noisy (~1–3k tokens) | Good fallback for external apps, but lacks statistical formulas, assumption flags, and dataset summaries. |
| **3. Screenshot + Vision-Language Model (VLM)** | Captures viewport crop around click and sends image to multimodal LLM. | Slow (+1.5–3.5s), expensive, misreads dense numeric tables | Avoid for core UI/tables; only consider optionally for arbitrary external images later. |

### D. Low-Latency TTS Benchmark (15 GiB RAM Linux / Omarchy Focus)

*RTF (Real-Time Factor) = compute time / audio duration (< 1.0 means faster than real-time; lower is faster).*

| Engine | Type | Linux RAM Footprint | Speed / Latency | Voice Quality | Cost & License | Best Role in JamovAI |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`kokoro-onnx` (Kokoro-82M)** | Local CPU (ONNX) | **~250–450 MB** (~330 MB model) | **RTF ~0.40–0.57** on CPU (real-time streaming capable) | Very natural, human-like prosody | Free / **Apache-2.0** | **Primary Local Default** (best quality-per-MB on 15 GiB Linux) |
| **Piper TTS (VITS ONNX)** | Local CPU (ONNX) | **~150–250 MB** (~60–110 MB/voice) | **RTF ~0.08–0.15** (blazing fast, <100 ms first chunk) | Clear, slightly flat/robotic | Free / GPL-3.0+ | **Ultra-Fast / Low-Power Local Fallback** |
| **Browser Web Speech API** | OS/Browser native | ~0 MB extra | Instant | **Poor/unreliable on Linux** (eSpeak or missing voices) | Free | Zero-dep dev stub only (never rely on for Linux UX) |
| **Cartesia Sonic** | Cloud WebSocket (SSM) | ~0 MB local | ~90 ms spec / ~270–440 ms median TTFA | Top-tier conversational realism | ~$20–49 / 1M chars | Best optional cloud upgrade for maximum realism |
| **Deepgram Aura-2** | Cloud WebSocket | ~0 MB local | ~90–150 ms TTFA | Crisp, reliable | ~$27–30 / 1M chars | Best low-latency budget cloud option |
| **ElevenLabs Flash v2.5** | Cloud WebSocket | ~0 MB local | ~75 ms spec / ~185 ms measured median TTFA | High naturalness + huge voice library | ~$40 / 1M chars | Strong optional cloud upgrade |
| **OpenAI TTS / Realtime** | Cloud HTTP / WebRTC | ~0 MB local | ~200–400 ms (variable tail on HTTP; fast on Realtime) | Natural | ~$15 / 1M chars (standard) | Convenient if already locked into OpenAI Realtime |
| **Heavy Local TTS (XTTS-v2, Orpheus, PyTorch)** | Local GPU/CPU | 1.5–4+ GB RAM/VRAM | Too slow on CPU without dedicated GPU | High | Open weights | **Skip** — crowds out 15 GiB RAM Linux laptops |

#### Mentor Takeaway (TTS Architecture)
- **Hide TTS behind a 20-line `TTSProvider` interface** (`stream_audio(sentence_iter) -> AsyncIterator[pcm_bytes]`). Start with **`kokoro-onnx`** (lazy-loaded on first click, unloaded after idle timeout if desired) plus a toggle for **`piper`** or **Cloud WebSocket TTS**.
- **2-Tier Caching beats raw hardware speed:** Static concept definitions (e.g., clicking a checkbox label with no dataset loaded) can be served from a local SQLite text+audio cache in **<50 ms** with zero LLM or TTS compute!

---

## 3. Core Technical Mechanism: Click-to-Explain + Low-Latency Voice

### End-to-End Architecture & Dataflow Diagram

```mermaid
flowchart LR
    subgraph UI["Frontend (React + TS + Zustand + WebAudio)"]
        A["1. Click Tagged UI Element\n(Explain Mode / Alt+Click)"] --> B["2. Context Assembler\n(DOM data-explain-* + Store Snapshot)"]
        B --> C["3. Cancel Previous Request\n(AbortController + Stop AudioNodes)"]
        C -->|"WS JSON: ExplainContextPayload"| WS_IN
        WS_OUT -->|"Binary PCM Chunks + Text Deltas"| P["9. WebAudio Schedule Queue\n(Gapless AudioContext Playback)"]
        WS_OUT -->|"Text Deltas"| D["Explain Drawer\n(Live Markdown + Highlight)"]
    end

    subgraph BE["Local Backend (Python FastAPI)"]
        WS_IN["WebSocket /ws/explain"] --> CACHE{"4. Tier-1 Cache?\n(Static Concept Key)"}
        CACHE -->|"Hit (<50 ms)"| WS_OUT["WebSocket Streamer"]
        CACHE -->|"Miss (Live Data Context)"| LLM["5. Streaming LLM Client\n(Compact Prompt, 2-4 Spoken Sentences)"]
        LLM -->|"Raw Tokens"| SAN["6. Markdown/Math Sanitizer\n+ Sentence Chunker (. ! ? / 140ch)"]
        SAN -->|"Clean Text Deltas"| WS_OUT
        SAN -->|"Complete Clause/Sentence"| TTS["7. TTS Adapter\n(kokoro-onnx / piper / Cloud WS)"]
        TTS -->|"8. Streaming PCM 24kHz Audio"| WS_OUT
    end

    subgraph STATS["Pluggable Stats Engine"]
        S1["FastAPI /api/analyze"] --> S2["Python Engine\n(SciPy + Statsmodels)"]
        S2 -.->|"Future Adapter"| S3["Optional R jmv Bridge\n(.omv & 100+ modules)"]
    end

    UI <-->|"POST Analysis Spec -> JSON Tables + Plot Data"| STATS
```

### The `ExplainContextPayload` Schema (Structured Grounding)
Never send raw DOM HTML or raw dataset rows to the LLM. Send a deterministic, privacy-safe JSON envelope (~300–500 tokens):

```json
{
  "request_id": "exp_9f2a",
  "mode": "spoken_concise",
  "user_level": "beginner",
  "target": {
    "id": "ttest.results.student.p",
    "kind": "table_cell",
    "label": "Student's t p-value",
    "value": 0.032,
    "parent_component": "Independent Samples T-Test Results Table"
  },
  "analysis": {
    "test_id": "independent_ttest",
    "dependent_var": "exam_score",
    "grouping_var": "study_method",
    "groups": [
      { "name": "Spaced", "n": 24, "mean": 82.4, "sd": 7.1 },
      { "name": "Crammed", "n": 24, "mean": 76.8, "sd": 13.9 }
    ],
    "options_enabled": ["student_t", "welch_t", "levene", "shapiro_wilk", "cohens_d"]
  },
  "diagnostics": {
    "levene_p": 0.011,
    "equal_variance_violated": true,
    "shapiro_p_min": 0.41,
    "normality_violated": false
  },
  "results_summary": {
    "student_t": 2.21, "student_df": 46, "student_p": 0.032,
    "welch_t": 2.21, "welch_df": 34.2, "welch_p": 0.034,
    "cohens_d": 0.51
  }
}
```

**Why this schema is the secret sauce:** When the user clicks `Student's t p = 0.032`, the AI immediately sees `equal_variance_violated: true` (`levene_p: 0.011`) and speaks:
> *"This p-value of 0.032 suggests a statistically significant gap in exam scores between Spaced and Crammed groups, but watch out—Levene's test failed at p = 0.011 because the Crammed scores spread out much wider. Read Welch's row right below it (p = 0.034) instead, which stays accurate when group variances differ."*

### Latency & Cancellation Engineering (Target TTFA: 450–900 ms)
1. **Prompt Budget:** System prompt enforces **2–3 short spoken sentences**, plain spoken math (*"p equals zero point zero three two"* or normalized via sanitizer; no raw LaTeX/asterisks/tables).
2. **Markdown & Math Sanitizer:** Strips `**`, `` ` ``, `#`, and converts symbols (`p < 0.05` → `p less than 0.05`, `α` → `alpha`, `χ²` → `chi squared`) *before* TTS so the voice never speaks awkward punctuation.
3. **Clause/Sentence Chunker:** Flushes the first clause to TTS at the very first `.`, `!`, `?` (or `,` / `;` if >120 chars), overlapping LLM generation of sentence #2 with TTS synthesis + playback of sentence #1!
4. **Instant Barge-In (Cancellation):** Clicking another element sends `{ type: "cancel", request_id }` over WebSocket, cancels the Python `asyncio.Task` (stopping LLM + TTS compute immediately), calls `source.stop()` on all queued WebAudio nodes, and starts the new click with zero voice overlap.

---

## 4. Recommended MVP Stack & RAM Budget (15 GiB Linux)

| Layer | MVP Choice | Why Over Alternatives | Est. RAM |
| :--- | :--- | :--- | :--- |
| **App Shell** | **Localhost Web App** (wrap in Tauri 2.0 at Milestone 3+) | Zero extra browser RAM during dev; native DevTools & WebAudio; zero WebKitGTK/Wayland friction early | ~150–250 MB (browser tab) |
| **Frontend** | **React 19 + TypeScript + Vite + Tailwind + Zustand** | Massive ecosystem; Zustand gives clean non-React-coupled store snapshots for `ExplainContextPayload` | Included above |
| **Data Grid & Plots** | **TanStack Table** + **Custom SVG / Recharts** | Custom SVG boxplots/histograms let you attach `data-explain-id` directly onto median lines, whiskers, and outlier dots! | Included above |
| **Backend & API** | **Python 3.12+ + FastAPI + Uvicorn (WebSocket)** | Single async Python process orchestrates stats, LLM streaming, and ONNX TTS without extra microservices | ~45–60 MB |
| **Stats Engine** | **`scipy.stats` + `statsmodels` + `polars`/`numpy`** (behind `StatsEngine` interface) | Permissive BSD/MIT licenses, fast C/Rust/Fortran math, exact control over assumption checks & APA formatting; `jmv` R adapter optional later | ~80–160 MB |
| **TTS Engine** | **`kokoro-onnx`** (lazy-loaded) + **`piper`** fallback + Cloud WS adapter | Best local naturalness on Linux CPU, Apache-2.0, offline, $0 API cost | ~250–450 MB (`piper`: ~150–250 MB) |
| **LLM Provider** | **OpenAI-compatible streaming client** (Gemini Flash / GPT-4o-mini / local Ollama) | Fast TTFT (~200–400 ms on small cloud models) with zero vendor lock-in; strict zero-raw-rows privacy rule | ~0 MB (cloud) |
| **Total Footprint** | — | **Fits comfortably with >13 GiB free on a 15 GiB Omarchy machine** | **~0.55–0.92 GiB** |

---

## 5. Tiny Milestone 1 Slice ("Vertical Walking Skeleton")

Keep Milestone 1 ruthlessly small—build one complete end-to-end loop before adding a second statistical test:

### Scope
1. **Workspace Layout (Jamovi-Inspired Split Pane):**
   - Left pane: Built-in sample dataset selector (e.g., `study_scores.csv`, 48 rows) + CSV file upload + compact data preview + **Independent Samples t-test** options panel (Dependent Var, Grouping Var, checkboxes: `Student's t`, `Welch's t`, `Levene's test`, `Shapiro-Wilk normality`, `Cohen's d`, `Boxplot`).
   - Right pane: Live reactive APA Results Table + SVG Boxplot (auto-recomputes on any checkbox toggle) + collapsible bottom/side **Voice Explainer Bar** (live transcript + Stop/Mute + Explain Mode toggle).
2. **12 Explainable Targets (`data-explain-id`):**
   - Options: `Student's t`, `Welch's t`, `Levene's test`, `Shapiro-Wilk`, `Cohen's d`.
   - Result cells: `t-statistic`, `df`, `p-value` (Student & Welch), `Cohen's d`, `Levene p-value` (with automatic variance-violation badge), `Shapiro-Wilk p-value`.
   - Plot: Clickable group boxplot median/spread region.
3. **End-to-End Voice Pipeline:**
   - `Alt+Click` (or toggle **Explain Mode** cursor) on any of the 12 targets → builds `ExplainContextPayload` → streams LLM text + `kokoro-onnx` (or stub/piper) PCM audio over `/ws/explain` → plays via WebAudio with instant click-to-interrupt barge-in.
4. **Syntax Preview Drawer (Jamovi Signature Feature):**
   - Displays the exact equivalent Python (`scipy`/`statsmodels`) code for the current checkboxes so you learn stats + code simultaneously.

### Milestone 1 Exit Criteria (Definition of Done — All Passed)
- [x] Toggling any option recomputes APA tables + SVG boxplot + Python syntax in **3.24 ms** (`< 150 ms` target).
- [x] Clicking `Student's p-value` on `study_scores.csv` (Levene `p = 0.00821`) warns about unequal variances and points to `Welch's p-value` (`0.03061`, `df = 33.83`) using real active dataset numbers.
- [x] Warm local CPU `kokoro-v1.0.onnx` TTFA measured at **924.7–975.4 ms** (`< 1.2s` target), and Tier-1 SQLite cached static audio TTFA measured at **1.36–1.42 ms** (`< 100 ms` target).
- [x] Rapidly clicking 3 targets cancels prior LLM + TTS tasks and stops all queued WebAudio nodes with zero overlapping audio streams.
- [x] Automated privacy audit confirms **zero raw dataset rows, `student_id`s, or `outliers` arrays** in outbound LLM requests and **zero secrets/weights** in git (`0600` masked local settings).

---

## 6. Five Core Fundamentals You Will Master Building Milestone 1

1. **Unidirectional Reactive State (`Store → Derived Compute → UI`):** Why Jamovi, Marimo, and Zustand keep all parameters in one canonical state object so UI, stats results, syntax preview, and AI context can never drift out of sync.
2. **Async Producer-Consumer Streaming & Cancellation:** How chaining `LLM tokens → Sentence Chunker → TTS PCM chunks → WebAudio scheduled buffers` cuts perceived latency by 3–5×, and why cooperative cancellation (`asyncio.Task.cancel()` + `AbortController`) prevents race conditions and memory leaks.
3. **Adapter Pattern & Boundary Isolation:** Defining strict interfaces (`StatsEngine`, `TTSProvider`, `LLMClient`) so swapping Python↔R or Kokoro↔Cartesia changes one adapter file instead of your entire codebase.
4. **Structured Semantic Grounding vs. Unstructured Scraping:** Why emitting typed JSON state envelopes (`ExplainContextPayload`) beats DOM scraping or vision models on accuracy, latency, token cost, and data privacy.
5. **Statistical Assumption Gating:** Understanding how diagnostic checks (Levene's equality of variances, Shapiro-Wilk normality) govern whether Student's *t*, Welch's *t*, or Mann-Whitney *U* is statistically valid—turning UI metadata into real domain intelligence.

---

## Milestone 1.5–1.6 Remediation, UX Redesign & Tooling ROI Actuals
- **Validation Remediation (`agy` `NEEDS_FIX` -> Resolved):** Fixed `B1` (strict `event.request_id !== activeRequestId` drop even when `null` + capped reconnects), `B2` (`contextlib.closing` eliminated all 17 SQLite handle leaks under `pytest -W error::ResourceWarning`), `B3` (non-blocking `PiperTTSProvider` cancellation `< 0.5s`), plus all 6 cleanups (`N1`–`N6`, `0` React `act` warnings).
- **Tooling ROI Decisions:**
  - `pydantic-settings` (~25 kB wheel) -> consolidated all API, local LLM placeholder, TTS, and dev-gate config into one gitignored root `.env` (+ committed `.env.example`) with `SecretStr` masking.
  - `@floating-ui/react` (`+18.27 kB` gzipped; total bundle `105.82 kB` gzip) -> powers viewport-safe floating chat speech bubbles, `<FloatingArrow />` tail, and outside-press dismissal without full UI suite bloat.
  - Custom Zustand `uiPrefsStore` (`0` extra deps) -> drives Light/Dark, Font Size (`sm`/`md`/`lg`), and Contrast (`standard`/`high`) over Jamovi B&W + iOS HIG CSS tokens with an isolated top Accent Palette block (`frontend/src/index.css`).
- **UX & Privacy Actuals:** Replaced bottom bar, `Alt+Click`, and persistent Explain Mode with `Ctrl/Cmd+Click` cursor/glow (zero stroke/border), floating speech bubble with non-persistent per-bubble voice icon (`speak_text`), 3-tier comprehension refinement (`I understand` / `I understand a little` / `I don't understand`), universal readable text coverage (dataset loaded vs unloaded), raw-data-cell masking in `DatasetPanel`, clean Display Settings, and hidden `Ctrl+Shift+D` Developer Settings (`403` when locked).
- **Latest Measured Gates:** Backend `ruff` `0` errors, `pytest -W error::ResourceWarning` **43/43 passed** (`0` warnings); Frontend `tsc --noEmit` `0` errors, `vitest` **25/25 passed** across 9 files (`0` `act` warnings), `vite build` clean (`105.82 kB` gzip); isolated live smoke (port `8015`) measured `5.84 ms` analyze, `953.69 ms` warm Kokoro `speak_text` TTFA, `126.9 MiB` startup RSS, and `737.8 MiB` peak RSS (`< 1.0 GiB`).
- **Next Gate:** Independent re-validation by `agy` (Antigravity IDE) into `handoff/VALIDATION_REPORT.md` to confirm `PASS`.

---

## Milestone 1.7 Actuals — Citrus Brand, Jamovi Document Split & Progressive Simplification

- **Citrus Palette (`Requirement -> Design`):** Applied `#2B3378` (deep indigo), `#0278C2` (cerulean), `#F0FEA6` (pale citrus tint paired strictly with dark `#111827` ink), and `#FFED03` (diffused zero-border glow halo) across Light, Dark, and High-Contrast themes in `frontend/src/index.css` and `TopBar.tsx`.
- **Jamovi Workspace Distinction (`Finding -> Root Cause -> Fix`):** Split desktop layout (`App.tsx`) into shaded left `<aside data-testid="control-sidebar">` (`--bg-sidebar`, grouped `--bg-control-card` controls) and continuous pure-white right `<section data-testid="results-document">` (`--bg-document`), removing outer `rounded-2xl` per-table cards in `ResultsPane.tsx` and `BoxplotSVG.tsx`.
- **Progressive Jargon-Free Explanations (`Finding -> Root Cause -> Fix`):** Added `refinement_direction` (`none` | `simpler` | `technical`) and `revision_step` (`0..6`) under `extra="forbid"`, bypassed Tier-1 cache on refinements, implemented 5-level `resolve_explanation_depth` (`0..4`) across all option/result/diagnostic/plot/UI targets in `fallback.py` (`0` forbidden jargon at Depths `0..1`, `<= 45` words at Depth `0`), added `FORBIDDEN JARGON RULE` in `prompts.py`, and transitioned `ExplainBubble.tsx` post-selection from `"Did this make sense?"` to `"Explain again?"` (`Simpler` / `More technical`).
- **Tooling ROI (`Tool -> ROI`):** `0` new npm or Python packages added (`+0.86 kB` gzipped JS delta; total `106.68 kB` gzip).
- **Verified Gates:** Backend `ruff` `0` errors + `pytest -W error::ResourceWarning` **59/59 passed** (`0` `ResourceWarning`s); Frontend `tsc --noEmit` `0` errors + `vitest` **9 files / 25 tests passed** (`0` React `act` warnings) + `vite build` (`106.68 kB` gzip); isolated port-`8015` live smoke (builder-verified: `6.10 ms` analyze, `initial 58w -> confused 32w -> simpler 27w -> technical 52w`, peak RSS `128.1 MiB`, `ZERO_SMOKE_UVICORN_8015`, port `8000` untouched).
- **Local LLM & Scope Status:** Only `citrus-palette.jpg` arrived (no `.env` or `backend/.local/settings.json` attached yet); Milestone 1 covers layout and feature-slice testing (Independent Samples t-test walking skeleton), with full multi-test Jamovi spreadsheet/modules planned for Milestone 2+.
- **Next Gate:** Independent re-validation by `agy` into `handoff/VALIDATION_REPORT.md` (and optional local LLM `.env` wiring once user shares local endpoint/model).

---

## Milestone 1.8 Actuals — Citrus Interactive Landing Page, Sticky ELI5, Independent-Scroll Sidebar & Live Local LLM

- **Independent Validation (`PASS`):** `handoff/VALIDATION_REPORT.md` passed Slices 1.1–1.7; Slice 1.8 closed remaining non-blocking notes (`normalize_chat_completions_url` for `/models`, `.env.example` default `JAMOVAI_LOCAL_LLM_ENABLED=false`, and gating legacy `/api/settings` at HTTP `403`).
- **Live Local LLM (`Requirement -> Fix`):** Created gitignored root `.env` targeting running `Qwen3-4B-Instruct-2507` at `http://127.0.0.1:8018/v1`, raised `httpx` read timeout to `45s` (`max_tokens=320`), and added incremental `ThinkTagStreamFilter` + `sanitize_for_speech()` `<think>` stripping.
- **Sticky ELI5 Simplification (`Requirement -> Design`):** Tightened Depth `0` across all target handlers to zero-jargon ELI5 analogies (`<= 45` words, cycling on `revision_step % 2`), added `ELI5 MODE` to `prompts.py`, and persisted session-scoped `savedTargetLevels` + `preferredSimplifiedLevel` in `explainStore.ts` across `closeBubble()` while still resetting `bubbleVoiceEnabled` to `false`.
- **Distinct Branded Independent-Scroll Sidebar (`Requirement -> Design`):** Upgraded `control-sidebar` (`data-scroll-pane="controls"`, `.sidebar-scroll`, Indigo-tinted `--bg-sidebar-gradient`, `2px` Indigo divider) with Indigo/Cerulean colored left card borders (`DatasetPanel`, `TTestOptionsPanel`) scrolling independently opposite pure-white `results-document` (`data-scroll-pane="document"`, `.document-scroll`, `0` `.rounded-2xl` outer cards).
- **Interactive Citrus Landing Page (`Requirement -> Design`):** Added `LandingPage.tsx` (`prefers-reduced-motion`-safe inline SVG Tutor Robot reading a miniature APA document with 3 clickable hotspots and live `Standard` / `ELI5` speech bubble demo) gating `App.tsx` and deferring `initialize()` until `"Try"` is clicked, with a `"Home"` return button in `TopBar.tsx`.
- **Tooling ROI (`Tool -> ROI`):** `0` new npm or Python dependencies added (`+4.69 kB` gzipped JS delta; total `111.37 kB` gzip).
- **Verified Gates:** Backend `ruff` `0` errors + `pytest -W error::ResourceWarning` **83/83 passed** (`0` `ResourceWarning`s); Frontend `tsc --noEmit` `0` errors + `vitest` **10 files / 26 tests passed** (`0` `act` warnings) + `vite build` (`111.37 kB` gzip); builder port-`8015` smoke verified live `Qwen3-4B-Instruct-2507` SSE (`58`w initial, `34`w ELI5, `0` `<think>` tags), `/api/settings` `403`, peak RSS `137.8 MiB`, `ZERO_SMOKE_UVICORN_8015`, `.env` gitignored.
- **Next Gate:** Ready for clean user-approved Milestone 1 git commit (per `agy` Note #3) and Milestone 2 expansion (full Jamovi spreadsheet grid, variable editor, and additional statistical tests).
