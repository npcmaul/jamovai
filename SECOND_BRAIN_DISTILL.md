---
title: JamovAI — Milestone 0 & Milestone 1 Architecture Synthesis
project: JamovAI
milestone: M1.6
status: remediated-and-redesigned-awaiting-agy-revalidation
updated: 2026-12-05
tags:
  - architecture
  - jamovai
  - statistical-gui
  - streaming-tts
  - context-aware-ai
  - onnx-cpu-tuning
---

# JamovAI — Second Brain Distill (Milestone 0 → Milestone 1)

High-signal architectural decisions, reusable engineering patterns, and empirical lessons validated through Milestone 1.

---

## 1. Architectural Decision Records (ADRs)

### ADR-001: Standalone Local Web App over Jamovi Fork or Sidecar
- **Decision:** Build a lightweight standalone Jamovi-inspired workspace (`React 19 + TypeScript + Vite + Zustand` + `Python 3.13 / FastAPI`), deferring desktop packaging (`Tauri 2.0`) to Milestone 3+.
- **Why not Fork Jamovi:** Jamovi's 4-tier polyglot stack (`Electron` + custom non-React JS + `Python Tornado` + `C++/Protobuf` + embedded `R`, **AGPLv3**) imposes heavy build/merge friction and high baseline RAM before AI/TTS.
- **Why not Companion/Sidecar:** Jamovi's module sandbox forbids arbitrary DOM overlays/click interception on core panels, and Wayland external OCR/VLM adds 2–4s latency.
- **M1 Validation:** Localhost React + FastAPI delivered `3.24 ms` reactive t-test + boxplot + syntax recomputation and `133 MiB` lazy startup RSS.

### ADR-002: Schema-Enforced Semantic Context Envelope (`ExplainContextPayload`)
- **Decision:** Tag every explainable UI element (option checkboxes, table cells, diagnostic badges, SVG boxplot regions) with `data-explain-*` attributes and assemble a typed `ExplainContextPayload` (~300–500 tokens) from the central `Zustand` store.
- **Privacy Invariant:** Enforced at *both* ends: frontend `ContextAssembler` reads only summary statistics (never `previewRows`, `outliers`, or `python_syntax`), and backend Pydantic v2 sets `ConfigDict(extra="forbid")` on every nested model so any raw-row field fails validation at the boundary.
- **Heuristic:** *Never trust prompt instructions alone for data privacy—make raw rows structurally unrepresentable in the outbound schema.*

### ADR-003: Local-First Streaming TTS via Adapter (`kokoro-onnx` Default)
- **Decision:** Isolate TTS behind an async `TTSProvider` Protocol (`KokoroONNXProvider`, `PiperTTSProvider`, `CloudWSTTSProvider`, `DeterministicStubTTSProvider`) routed dynamically from local `0600` BYOK settings (`TTSProviderRouter`).
- **Lazy-Load Rule:** Never load ONNX weights at server startup; load lazily on first synthesis via `asyncio.Lock` + `asyncio.to_thread(...)` so startup stays `~133 MiB` RSS and the event loop never stalls.
- **Empirical M1 Revision (AVX2 vs. AVX-512):** Never assume `int8` quantization is faster on every CPU. On AVX2-only laptop CPUs lacking AVX-512 VNNI (e.g., Intel i7-12650H), ONNX Runtime's INT8 `ConvInteger` path slowed warm TTFA to `2708 ms`, whereas **FP32 `kokoro-v1.0.onnx` + `intra_op_num_threads=min(8, cpu_count)` + lead-clause splitting** achieved **`924.7–975.4 ms`** warm TTFA at **`~732–799 MiB`** peak RSS.

### ADR-004: Python Statistical Core (`scipy` + `numpy`) + Single-Source Syntax Preview
- **Decision:** Isolate stats compute behind `StatsEngine` (`SciPyStatsEngine` using BSD/MIT `scipy` + `numpy`; no GPLv3 `pingouin`, no pandas overhead). Generate Jamovi-style runnable Python code server-side (`generate_independent_ttest_syntax`) from the exact same `IndependentTTestOptions` state and safely escape all identifiers via `repr(...)`.
- **Verification Pattern:** Executing the generated Python syntax in `pytest` via subprocess against `study_scores.csv` guarantees the Syntax Preview never drifts from live APA outputs.

---

## 2. Reusable Engineering Patterns (Validated in Milestone 1)

### Pattern 1: Concurrent WebSocket Producer-Consumer Pipelining & Cooperative Barge-In
- **Trap avoided:** `await`-ing an LLM stream directly inside a WebSocket receive loop blocks `cancel` and rapid re-click frames until generation finishes.
- **Solution:** Keep a non-blocking receive loop that spawns one `active_task` per request and serializes sends via `asyncio.Lock`. Inside `active_task`, connect sibling `producer` (LLM SSE -> `ClauseChunker`) and `consumer` (`TTSProvider` -> base64 PCM16) tasks via `asyncio.Queue[str | None]`. On `cancel`, new click, or disconnect, cancel and `await asyncio.gather(producer, consumer, return_exceptions=True)` so zero orphaned tasks survive.
- **Frontend mirror:** Synchronously call `WebAudioStreamPlayer.prepareForRequest(reqId)` (which calls `source.stop()` on all active `AudioBufferSourceNode`s and resets `nextStartTime`) *inside* the user click gesture—guaranteeing instant barge-in and browser autoplay compliance.

### Pattern 2: Decimal-Safe Incremental Speech Sanitization & Clause Chunking
- Naive sentence splitting on `.` breaks statistical decimals (`0.029`, `.001`, `33.83`) and abbreviations (`e.g.`, `vs.`).
- Hold lookahead on `.` until a non-digit + whitespace confirms sentence end; split long lead clauses (>44–120 chars) on natural phrase boundaries (`,`, `;`, `:`, `—`) and strip Markdown/verbalize math (`p < .001` → `p less than 0.001`, `χ²` → `chi squared`) *before* TTS synthesis.

### Pattern 3: 2-Tier SQLite Explanation & Audio Cache
- **Tier 1 (`static_concepts` + `static_concept_audio`):** Serves pre-seeded spoken concept text + cached 24 kHz PCM audio keyed by `(concept_id, provider, voice, speed_key)` in **`1.36–1.42 ms` TTFA** with zero LLM/TTS compute. Only persist audio on clean, non-cancelled completion.
- **Tier 2 (Live Grounded Stream):** Streams diagnostic-aware explanations grounded in `ExplainContextPayload` (e.g., auto-injecting a Levene variance-violation alert redirecting Student's *t* clicks to Welch's *t*).

### Pattern 4: Capture-Phase `Element` Click Interception for Mixed HTML + SVG UIs
- Intercepting click-to-explain in **capture phase (`onClickCapture`)** prevents checkboxes from toggling during Explain Mode or `Alt+Click`.
- **DOM Gotcha Caught in M1:** `SVGElement` inherits from `Element`, **not** `HTMLElement`. Always check `event.target instanceof Element` and read `element.getAttribute("data-explain-*")` rather than `instanceof HTMLElement` + `.dataset`, or clickable SVG chart primitives silently fail.

### Pattern 5: Portable Python Wheel Hygiene on Nix/Hybrid Linux Hosts
- Host Nix-profile Python binaries can lack `/usr/lib/libstdc++.so.6` in RPATH, breaking `numpy`/`scipy` imports. Pinning `backend/.python-version` (`3.13`) + `[tool.uv] python-preference = "only-managed"` ensures every local shell and IDE resolves standard glibc CPython cleanly without `LD_LIBRARY_PATH` hacks.
- `kokoro-onnx` bundles `espeakng-loader` (`libespeak-ng.so` inside the wheel), eliminating root/system package requirements on Linux.

---

### Pattern 6: Strict Cancellation Guards Must Reject Stale IDs When Active State Is `null`
- **Trap caught by `agy` (`B1`):** Checking `if (event.id && activeId && event.id !== activeId)` silently fails open after `Stop` sets `activeId = null`, letting in-flight WebSocket frames resurrect a cancelled UI state.
- **Fix:** Always enforce `if (event.id && event.id !== activeId) return;` across both socket and store layers, clear queued outbound frames on error, and cap reconnect retries.

### Pattern 7: Deterministic Resource Teardown Across SQLite and Thread-to-Asyncio Bridges
- **SQLite (`B2`):** In Python `sqlite3`, `with conn:` commits or rolls back transactions but never closes the handle. Always wrap connections in `contextlib.closing(connect(...))` and gate CI with `pytest -W error::ResourceWarning`.
- **Thread Bridge (`B3`):** Never call blocking `run_coroutine_threadsafe(bounded_queue.put(...), loop).result()` without a timeout from an OS worker thread. Poll `fut.result(timeout=0.05)` against a `threading.Event`, cancel the future on abort, and drain the bounded queue in `finally` before awaiting `worker_task`.

### Pattern 8: Tooling ROI — Focused Primitives Over Veblen Suites
- **Anchored Speech Bubbles:** Installing `@floating-ui/react` (`+18.27 kB` gzipped) delivers high-ROI DOM/SVG anchoring, viewport collision (`flip`/`shift`), `<FloatingArrow />`, and outside-press dismissal without the bloat of MUI/Chakra or trigger-wrapper constraints of `@radix-ui/react-popover`.
- **Single `.env` Config:** `pydantic-settings` (~25 kB) consolidates API, local LLM placeholder, TTS, and developer-gate flags into one gitignored `.env` (+ committed `.env.example`) with fail-fast typing and `SecretStr` masking.
- **Display Preferences:** A 0-dependency Zustand `uiPrefsStore` toggling `data-theme`, `data-contrast`, and `data-font-size` CSS variables beats SSR-oriented theme libraries in a Vite SPA.

### Pattern 9: Privacy-Safe Universal Text Interception
- Supporting `Ctrl/Cmd+Click` on *all* readable text requires an explicit exclusion boundary around raw data tables (`data-raw-data-cell="true"` -> emit column metadata only, never cell `textContent`), preserving the structural zero-raw-row invariant even under universal click coverage.

---

### Pattern 10: Progressive Explanation Depth & Surface-Role Hierarchy Without Bloat
- **Deterministic Depth State Machine:** Pair `comprehension_tier` + `refinement_direction` + `revision_step` into bounded depths (`0..4`) with an explicit forbidden-jargon rule (`SD`, `df`, `heteroscedasticity`, `Type I error`, `pooled`, etc.) at lower depths so both live LLMs and offline fallbacks genuinely simplify instead of paraphrasing jargon.
- **Surface-Role Hierarchy Over Card Clutter:** Separating a shaded utility sidebar (`--bg-sidebar` + grouped control cards) from a continuous white report sheet (`--bg-document` with APA rules and zero outer table cards) achieves authentic Jamovi workflow clarity with `0` extra packages.
- **WCAG-Safe Luminous Accents:** Bright pale/yellow brand stops (`#F0FEA6`, `#FFED03`) preserve clinical readability when restricted strictly to dark-ink fills and diffused zero-border text/SVG glow halos.

---

### Pattern 11: Session-Sticky Learning Depth, Independent Scroll Shells & Chunk-Safe Reasoning Filters
- **Sticky Level vs Non-Persistent Audio:** Separating session-scoped learning preferences (`savedTargetLevels` + `preferredSimplifiedLevel`) from transient active-bubble state (`isOpen`, `bubbleVoiceEnabled = false`) lets learners resume directly at ELI5 after closing a bubble without ever causing unexpected auto-playing audio.
- **Viewport-Locked Independent Scroll Split:** Using `lg:h-screen lg:overflow-hidden` with `flex-1 min-h-0` and `lg:h-full lg:overflow-y-auto lg:overscroll-contain` on sibling panes gives true independent scroll behavior and custom themed scrollbars on desktop while collapsing gracefully to natural scroll on mobile (`0` extra deps).
- **Chunk-Boundary Stream Filtering (`ThinkTagStreamFilter`):** Reasoning models can split `<think>` or `</think>` across SSE token deltas; holding only trailing tag-prefix suffixes strips reasoning spans incrementally without delaying regular text tokens or leaking tags into TTS.

---

## 3. Landscape Mental Map (Quick Reference)
- **Point-and-Click Stats GUIs:** Jamovi (Electron/Python/C++/R, AGPLv3), JASP (C++/Qt/R, AGPLv3), BlueSky (C#/R/Python, Proprietary), Orange3 (Python/PyQt, GPLv3), KNIME (Java/Eclipse, heavy), PSPP (C/GTK, legacy), Radiant (R Shiny).
- **Agentic Data Tools:** Julius AI (chat SaaS), Positron Assistant (IDE kernel-aware), Marimo AI (reactive DAG notebooks), Hex Magic (enterprise SQL/Python notebooks).
- **JamovAI Niche:** *Workspace-first, zero-prompt, spoken statistical tutor* combining Jamovi's reactive split-pane + runnable Python Syntax Mode with instant click-to-explain live assumption diagnostics.
