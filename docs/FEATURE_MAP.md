# Feature Map (`docs/FEATURE_MAP.md`)

Maintain this map from the real user's perspective as materialized technical memory inside the repository.
Strategic pre-code decisions live in `~/Projects/second-brain/20-projects/jamovai-requirements.md` and `handoff/BRIEF.md`; verified technical contracts, code locations, and gotchas live here.
Update this file in the same atomic commit whenever a route, shortcut, selector, schema, or operational invariant changes.

## 1. DX Foundations & Deterministic Bootstrap

- **Backend install (pinned Python 3.13 via `uv`):** `cd backend && uv sync --frozen`
- **Frontend install:** `cd frontend && npm ci`
- **Isolated local backend start (never reuse host port `8000` or live `llama-server` port `8088`):** `cd backend && .venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8015`
- **Frontend dev server bound to isolated backend:** `cd frontend && VITE_API_TARGET=http://127.0.0.1:8015 npm run dev`
- **Backend ready check:** `curl -sf http://127.0.0.1:8015/api/health`
- **Local LLM endpoint (host `llama-server`, optional, read-only):** `curl -sf http://127.0.0.1:8088/v1/models` (exposes model ID `qwen3-4b-intent`; keep `JAMOVAI_LOCAL_LLM_ENABLED=false` in committed `.env.example`).
- **Deterministic verification gates (run sequentially on 15 GiB RAM host, never in parallel):**
  - Hygiene: `bash ~/Projects/github/npcmaul/agent-stack/scripts/verify-hygiene.sh --json .`
  - Backend lint: `cd backend && .venv/bin/ruff check app tests`
  - Backend tests (strict SQLite handle check): `cd backend && .venv/bin/pytest -v -W error::ResourceWarning`
  - Frontend typecheck: `cd frontend && npx tsc --noEmit`
  - Frontend tests: `cd frontend && npm test -- --run`
  - Frontend build: `cd frontend && npm run build`

## 1.1 Pilot Scope Boundary (Clean Data Only)

The JamovAI pilot targets data that is already clean and ready for analysis.

- **In Scope (Clean-Data Analysis Workflow):** Industry-standard statistical analyses, assumption checks, effect size calculations, publication-ready visualizations, APA results reporting, a flexible workspace layout, and the zero-prompt `Ctrl/Cmd+Click` Click-to-Explain layer.
- **Out of Scope (Data Cleaning):** Missing-value imputation, bulk value recoding, computed-column or transformation pipelines, and row filtering or subsetting workflows. Inputs are expected to be clean, ready-to-use CSV files.
- **Intentional Exception:** The editable spreadsheet grid (`S2.2`) and `VariableEditor` (`S2.3`) stay enabled for minor adjustments (such as variable renaming, measure type/label edits, or light cell corrections), not for bulk data cleaning.

## 2. User-Facing Surface Topology (Verified & Active Slices)

| Feature / Flow | Entry Point (Route / Component / Shortcut) | Key Selectors / Endpoints / State | Expected Observable Outcome |
|---|---|---|---|
| **Interactive Citrus Landing Page** | `/` (`LandingPage.tsx`) | `[data-testid="landing-hero-scene"]`, `[data-testid="landing-try-button"]`, `hasEnteredApp` | Defers workspace `initialize()` until `"Try"` is clicked; 3 SVG hotspots preview `Standard` vs `ELI5` explanations; `"Home"` in `TopBar.tsx` returns to landing view. |
| **Flexible Split-Pane Workspace Layout** | Desktop split divider & controls toggle (`App.tsx`, `AnalysisRibbon.tsx`, `SplitPaneDivider.tsx`) | `[data-testid="workspace-divider"]`, `[data-testid="sidebar-toggle-button"]`, `[data-testid="sidebar-collapse-button"]`, `layoutStore.ts`, `jamovai.layout.v1` | Lets users drag the vertical divider (`300px`-`680px`, default `410px`, keeping `>= 360px` results width) or collapse/expand the left controls panel for full results space while preserving state across page reloads. |
| **Dataset Selection, CSV Upload & Minor-Adjustment Grid** | Left sidebar (`DatasetPanel.tsx`, `EditableSpreadsheetGrid.tsx`) | `GET /api/datasets`, `GET /api/datasets/{id}/preview?limit=5000`, `POST /api/datasets/upload`, `PATCH /api/datasets/{id}/cells`, `[data-testid="spreadsheet-grid"]`, `[data-testid="toggle-sheet-expand"]`, `data-raw-data-cell="true"` | Loads clean built-in `study_scores.csv` (all 48 rows) or uploaded `.csv` (`<= 5 MiB`, LRU max `10`, up to `5000` windowed rows) for minor cell corrections (`< 150 ms` recompute) while `Ctrl/Cmd+Click` masks raw values on cells and inputs. |
| **Variable Editor** | Column chips or grid headers (`VariableEditor.tsx`) | `PATCH /api/datasets/{id}/variables/{column_name:path}`, `[data-testid="variable-editor"]`, `[data-testid^="variable-chip-"]`, `[data-testid^="column-header-"]` | Allows minor variable metadata edits (rename, `nominal`/`ordinal`/`continuous` measure types, variable labels, and value labels), serialized FIFO with cell edits and propagated into analyses and Python syntax. |
| **Independent Samples t-Test Controls** | Left sidebar (`TTestOptionsPanel.tsx`) | `POST /api/analyze/independent-ttest`, `[data-testid="control-sidebar"]`, `data-scroll-pane="controls"` | Toggling `Student's t`, `Welch's t`, `Levene's`, `Shapiro-Wilk`, `Cohen's d`, or `Boxplot` recomputes results reactively (`< 150 ms`; verified `6.79 ms` compute) with `AbortController` protection. |
| **APA Results Document & Assumptions** | Right document sheet (`ResultsPane.tsx`) | `[data-testid="results-document"]`, `data-scroll-pane="document"`, `data-explain-id` | Continuous pure-white Jamovi sheet with `0` `.rounded-2xl` outer table cards; flags Levene violation on `study_scores` (`p = 0.00821`) and recommends Welch's t (`p = 0.03061`). |
| **Analysis Ribbon & Exploration -> Descriptives** | Top ribbon (`AnalysisRibbon.tsx`), left sidebar (`DescriptivesOptionsPanel.tsx`), right sheet (`DescriptivesPane.tsx`) | `[data-testid="analysis-ribbon"]`, `[data-testid="analysis-descriptives"]`, `[data-testid="descriptives-options"]`, `[data-testid="descriptives-table"]`, `[data-testid="descriptives-shapiro-table"]`, `POST /api/analyze/descriptives` | Switches cleanly between `Exploration -> Descriptives` and `T-Tests -> Independent Samples`; computes `N`, `Missing`, `Mean`, `Median`, `SD`, `SE`, `Min`, `Max`, optional `Q1`/`Q3`/`IQR`, per-group `Shapiro-Wilk`, SVG boxplots, and runnable Python syntax across multiple numeric variables and optional `Split by` groups (`<= 20` levels), with `Ctrl/Cmd+Click` ELI5 depth `0..4` (`descriptives.*` targets) and zero raw-row leaks. |
| **Interactive SVG Boxplot** | Right document sheet (`BoxplotSVG.tsx`) | `boxplot_groups` / `boxplots`, `data-explain-id="ttest.plot.boxplot"` & `"descriptives.plot.boxplot"` | Renders per-group IQR box, median, whiskers, mean, and outliers; `Ctrl/Cmd+Click` intercepts SVG `Element` primitives without sending raw `outliers` arrays to LLMs. |
| **Runnable Python Syntax Drawer** | Right document sheet (`SyntaxDrawer.tsx`) | `python_syntax` from analyze response | Displays runnable `scipy.stats` + `numpy` code escaped via `repr(...)` matching active options; verified via subprocess execution in pytest. |
| **Click-to-Explain Bubble & Sticky ELI5** | `Ctrl/Cmd+Click` any readable text (`App.tsx`, `ExplainBubble.tsx`) | `WS /ws/explain` (`explain_request`, `speak_text`, `cancel`), `@floating-ui/react`, `explainStore.ts` | Shows zero-border Citrus glow (`#FFED03`), streams diagnostic-aware explanation, refines across depths `0..4` (`<= 45` words zero-jargon ELI5 at depth `0`), persists simplified depth across close/reopen, always resets voice icon OFF on close, and cancels stale requests immediately. |
| **Streaming Audio (Local/Cloud TTS)** | Per-bubble voice icon (`webAudioPlayer.ts`, `backend/app/tts/`) | `GET /api/tts/status`, `WS /ws/explain` `speak_text`, `TTSProviderRouter` | Streams 24 kHz PCM16 over WebSocket using lazy-loaded `kokoro-onnx` (default), `piper` (optional fallback), or `cloud_ws`, backed by SQLite Tier-1 concept/audio cache and instant WebAudio barge-in. |
| **Display vs Developer Settings** | TopBar (`SettingsModal.tsx`, `DeveloperSettingsModal.tsx`) | `Ctrl+Shift+D`, `GET /api/dev/status`, `GET/PUT /api/dev/settings`, `GET/PUT /api/settings` | User Settings expose only theme, contrast, and font size; Developer Settings stay hidden and return HTTP `403` unless `JAMOVAI_DEV_SETTINGS_ENABLED=true`. |

### 2.1 Non-Negotiable UX & Visual Design Contract

- **Citrus Palette on Clinical B&W Surfaces (`frontend/src/index.css`):** Deep Indigo `#2B3378`, Cerulean `#0278C2`, pale Citrus tint `#F0FEA6` (strictly paired with dark ink `#111827`), and diffused halo `#FFED03` across Light, Dark, and High-Contrast themes.
- **Zero-Border Explain Highlight:** Active `.explain-active-target` uses soft text/SVG glow with `border: none`, `outline: none`, and `box-shadow: none` (never solid rings or strokes).
- **Jamovi Split-Pane Hierarchy:** Desktop shell locks viewport (`lg:h-screen lg:overflow-hidden`) with an Indigo-tinted resizable and collapsible left control sidebar (`data-scroll-pane="controls"`, `300px`-`680px` width clamped to keep `>= 360px` for results alongside the `8px` divider) separated by a draggable vertical divider (`workspace-divider`) from a pure-white continuous right output document (`data-scroll-pane="document"`, `0` `.rounded-2xl` outer table cards).
- **Sticky Depth vs Silent Voice Reset:** `savedTargetLevels` and `preferredSimplifiedLevel` in `explainStore.ts` survive `closeBubble()`, whereas `bubbleVoiceEnabled` always resets to `false` on close or new target open.

## 3. Codebase Subsystem Map (Fast Orientation for Fresh Agents)

| Subsystem | Key Files | Responsibility |
|---|---|---|
| **Backend Entry & Security Gates** | `backend/app/main.py`, `backend/app/config.py`, `backend/app/schemas/*.py` | FastAPI HTTP + WS routes (`independent-ttest`, `descriptives`), `JAMOVAI_DEV_SETTINGS_ENABLED` HTTP `403` gate, `pydantic-settings` root `.env`, `0600` local settings store, strict `extra="forbid"` schemas. |
| **Statistical Engine & Datasets** | `backend/app/stats/engine.py`, `primitives.py`, `descriptives.py`, `datasets.py`, `syntax.py`, `backend/data/study_scores.csv` | `StatsEngine` protocol, `SciPyStatsEngine` (`compute_group_descriptives`, `compute_boxplot_group`, `compute_descriptives`, Levene, Shapiro-Wilk, Student/Welch t-test, Cohen's d), CSV registry (LRU max `10`), runnable Python syntax generator. |
| **Explain & LLM Pipeline** | `backend/app/explain/service.py`, `fallback.py`, `descriptives_fallback.py`, `prompts.py`, `cache.py`, `text_pipeline.py`, `backend/app/llm/client.py` | Concurrent WS producer-consumer streaming, 5-depth deterministic fallback + zero-jargon ELI5 (`<= 45` words) for t-test and descriptives, `ELI5 MODE` prompt builder, SQLite Tier-1 cache (`contextlib.closing`), decimal-safe sanitizer/chunker, OpenAI-compatible SSE + `ThinkTagStreamFilter`. |
| **TTS Streaming Adapters** | `backend/app/tts/base.py`, `router.py`, `kokoro_provider.py`, `piper_provider.py`, `cloud_ws_provider.py`, `stub_provider.py` | Async `TTSProvider` protocol, lazy-loaded ONNX Kokoro default, cancellable-queue Piper fallback, Cloud WS adapter, deterministic test stub. |
| **Frontend Stores & Transports** | `frontend/src/store/workspaceStore.ts`, `explainStore.ts`, `uiPrefsStore.ts`, `layoutStore.ts`, `api/client.ts`, `api/explainSocket.ts`, `audio/webAudioPlayer.ts`, `explain/contextAssembler.ts` | Reactive dataset/analysis state (`activeAnalysis`, `AbortController` guards), FIFO dataset mutations, persistent split-pane layout state (`jamovai.layout.v1`), strict `request_id` WebSocket client (`MAX_RECONNECT_ATTEMPTS=5`), gapless 24 kHz WebAudio barge-in player, capture-phase `Element`-safe zero-raw-row context assembler. |
| **Frontend Workspace UI** | `frontend/src/App.tsx`, `frontend/src/index.css`, `frontend/src/components/*.tsx` | `LandingPage`, `TopBar`, `AnalysisRibbon`, `SplitPaneDivider`, `DatasetPanel`, `EditableSpreadsheetGrid`, `VariableEditor`, `DescriptivesOptionsPanel`, `DescriptivesPane`, `TTestOptionsPanel`, `OptionCheckboxGroup`, `ResultsPane`, `BoxplotSVG`, `SyntaxDrawer`, `ExplainBubble`, `SettingsModal`, `DeveloperSettingsModal`. |

## 4. Milestone Map & Dependencies (Momentum-First - Slice Specs Just-in-Time)

| Milestone / Slice | Scope Summary | Dependencies | Status |
|---|---|---|---|
| **Milestone 1** | Walking skeleton: Option C standalone React 19 + FastAPI, Independent Samples t-test (`scipy`), interactive SVG boxplot, runnable Python syntax, `Ctrl/Cmd+Click` floating bubble, sticky ELI5 (`0..4`), `TTSProvider` streaming, local LLM SSE + fallback. | None | **VERIFIED** (`83/83` pytest, `26/26` vitest, `vite build`, smoke `8015`, CI green) |
| **M2 - Slice 2.1** | **Exploration -> Descriptives:** easiest momentum win reusing `compute_group_descriptives`, `compute_boxplot_group`, and `scipy_stats.shapiro` in `stats/primitives.py`; adds Jamovi's `AnalysisRibbon`, Descriptives options, split-by group, APA table, Shapiro-Wilk, boxplot, Python syntax, and ELI5 click targets. | Approved `handoff/BRIEF.md` | **VERIFIED** (`152/152` pytest, `39/39` vitest, `vite build`, smoke `8015`, `@interrogator` PASS) |
| **M2 - Slice 2.2** | **Editable Spreadsheet Grid:** replaces 15-row read-only preview with full windowed editable cell grid wired to `PATCH /api/datasets/{id}/cells`, preserving `data-raw-data-cell="true"` privacy masking and `< 150 ms` reactive recomputation. | Slice 2.1 | **VERIFIED** (`158/158` pytest, `47/47` vitest, `vite build`, 500-row smoke `8015`, `@interrogator` PASS) |
| **M2 - Slice 2.3** | **Variable Editor:** variable rename, measure type (`nominal` / `ordinal` / `continuous`), and variable/value labels wired to `PATCH /api/datasets/{id}/variables/{column_name:path}`, `VariableEditor`, and `source_columns` syntax remapping, propagating reactively across spreadsheet, Descriptives, Independent t-Test, and Python syntax. | Slice 2.2 | **VERIFIED** (`164/164` pytest, `53/53` vitest, `vite build`, live `5173`/`8015` smoke, `@interrogator` PASS) |
| **M3 - Slice 3.1** | **Flexible Split-Pane Layout:** draggable desktop vertical divider (`300px`-`680px` width clamped to reserve `>= 360px` results pane + `8px` divider), keyboard/double-click reset, collapsible left controls panel granting full results width, and `localStorage` persistence (`jamovai.layout.v1`) without changing backend or explain logic. | Slice 2.3 | **VERIFIED** (`164/164` pytest, `57/57` vitest, `vite build`, live `5173`/`8015` smoke, `@interrogator` PASS) |
| **M3+ Clean-Data Analysis Expansion** | Industry-standard clean-data analyses by integration leverage (`Paired / One-Sample t-Test` -> `Correlation Matrix` -> `One-Way ANOVA` -> `Chi-Square`, expanded effect sizes, assumption checks, and publication-grade visualizations/reporting). Explicit human approval required for pure Python vs R `jmv` compute adapter checkpoint and optional Tauri 2.0 packaging. | Slice 3.1 | **IN SCOPE (ASPIRING)** |
| **Pilot Boundary Exclusions** | Data cleaning workflows: missing-value imputation, bulk value recoding, transformation or computed-column pipelines, row filtering or subsetting, and `.omv` binary parsing. | Pilot clean-data mandate | **OUT OF SCOPE** |

## 5. Critical Edge Cases, Privacy & Architectural Invariants

- **Structural Zero-Raw-Row Privacy:** Outbound LLM payloads use strict Pydantic v2 `ConfigDict(extra="forbid")` (`backend/app/schemas/explain.py`) with scalar-only `ExplainTarget.value`; frontend `ContextAssembler` intercepts `data-raw-data-cell="true"` and never reads `previewRows`, `outliers`, or `python_syntax`.
- **Strict Ownership Cancellation (`B1`):** `frontend/src/api/explainSocket.ts` and `frontend/src/store/explainStore.ts` drop every frame where `event.request_id !== activeRequestId`, including when `activeRequestId === null` after Stop/close; reconnect attempts are capped at `MAX_RECONNECT_ATTEMPTS = 5`.
- **Deterministic Resource Teardown (`B2` / `B3`):** `backend/app/explain/cache.py` wraps every SQLite connection in `contextlib.closing(...)` (gated by `pytest -W error::ResourceWarning`); `backend/app/tts/piper_provider.py` polls bounded queue writes with `0.05s` timeout against `threading.Event` and drains in `finally`.
- **Incremental Reasoning-Tag Stripping:** `ThinkTagStreamFilter` (`backend/app/llm/client.py`) strips `<think>...</think>` spans split across SSE token boundaries so internal reasoning never leaks into bubbles or TTS; `normalize_chat_completions_url` handles trailing `/models` safely.
- **Adapter Isolation & Honest Licensing:** Compute (`StatsEngine`), LLM (`LLMClient`), and TTS (`TTSProvider`) sit behind narrow Python protocols.
  Core app dependencies (`React`, `Vite`, `Zustand`, `FastAPI`, `scipy`, `numpy`) are permissive MIT/BSD, `kokoro-onnx` code is MIT and Kokoro-82M weights are Apache-2.0, while `kokoro-onnx`'s transitive `espeakng-loader` / `phonemizer` bundles `libespeak-ng` (**GPL-3.0-or-later**) and optional `piper-tts` (`OHF-Voice/piper1-gpl`) is **GPL-3.0-or-later**; both stay isolated behind `TTSProvider`.
- **Why Standalone Over Jamovi Fork/Sidecar:** Upstream `jamovi/jamovi` is AGPLv3 (`client/`, `server/` on `aiohttp`, `electron/`) + GPL2+ (`engine/`, `jmv`), and its module sandbox plus Wayland isolation block reliable core DOM click interception across tables and controls.
- **15 GiB RAM Discipline:** Lazy-load ONNX weights on first speech click via `asyncio.Lock` + `asyncio.to_thread` (startup RSS `~127 MiB`, ceiling `< 1.0 GiB`); execute backend and frontend heavy checks sequentially.

## 6. Gotchas & Error Recovery

- **Gotcha 1 (`SVGElement` vs `HTMLElement`):** `SVGElement` inherits from `Element`, not `HTMLElement`.
  Always check `event.target instanceof Element` and read `getAttribute("data-explain-*")` in capture-phase handlers or SVG boxplot clicks fail silently.
- **Gotcha 2 (AVX2 CPU ONNX Quantization):** On AVX2-only laptop CPUs without AVX-512 VNNI, ONNX Runtime INT8 slowed warm Kokoro TTFA (`~2708 ms`), whereas FP32 `kokoro-v1.0.onnx` with `intra_op_num_threads=min(8, cpu_count)` achieved sub-second warm TTFA (`~750-975 ms`) under `~770 MiB` peak RSS.
- **Gotcha 3 (Host Ports `8000` & `8088`):** Host `llama-server` runs on `127.0.0.1:8088` (`qwen3-4b-intent`) and port `8000` is reserved.
  Always run temporary smoke/dev backends on isolated port `8015` and pass `VITE_API_TARGET=http://127.0.0.1:8015` when starting Vite; never kill host `llama-server`.
- **Gotcha 4 (Python Wheel RPATH on Hybrid Linux):** Keep `backend/.python-version` (`3.13`) and `[tool.uv] python-preference = "only-managed"` in `backend/pyproject.toml` so `numpy`/`scipy` resolve glibc CPython cleanly without `LD_LIBRARY_PATH` hacks.
- **Gotcha 5 (SQLite `with conn:` Does Not Close):** Python's `with sqlite3.connect(...)` commits/rolls back transactions without closing the file descriptor.
  Always wrap handles with `contextlib.closing(...)` and keep `-W error::ResourceWarning` in pytest and CI.
- **Gotcha 6 (Local TTS Weights Not Committed):** Local `.onnx`/`.bin` files under `backend/.local/models/` are gitignored; without local weights, `KokoroONNXProvider` reports unavailable cleanly and unit tests use `DeterministicStubTTSProvider`.
