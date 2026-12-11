# Feature Map (`docs/FEATURE_MAP.md`)

Maintain this map from the real user's perspective as materialized technical memory inside the repository.
Strategic pre-code decisions live in `~/Projects/second-brain/20-projects/jamovai-requirements.md` and `handoff/BRIEF.md`; verified technical contracts and gotchas live here.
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

## 2. User-Facing Surface Topology (Milestone 1 Verified)

| Feature / Flow | Entry Point (Route / Component / Shortcut) | Key Selectors / Endpoints / State | Expected Observable Outcome |
|---|---|---|---|
| **Interactive Citrus Landing Page** | `/` (`LandingPage.tsx`) | `[data-testid="landing-hero-scene"]`, `[data-testid="landing-try-button"]`, `hasEnteredApp` | Defers workspace `initialize()` until `"Try"` is clicked; 3 SVG hotspots preview `Standard` vs `ELI5` explanations; `"Home"` in `TopBar.tsx` returns to landing view. |
| **Dataset Selection & CSV Upload** | Left sidebar (`DatasetPanel.tsx`) | `GET /api/datasets`, `GET /api/datasets/{id}/preview`, `POST /api/datasets/upload`, `data-raw-data-cell="true"` | Loads built-in `study_scores.csv` (48 rows: `Spaced` vs `Crammed`) or uploaded `.csv` (`<= 5 MiB`, LRU max `10` uploads); preview cells mask raw row text on explain click. |
| **Independent Samples t-Test Controls** | Left sidebar (`TTestOptionsPanel.tsx`) | `POST /api/analyze/independent-ttest`, `[data-testid="control-sidebar"]`, `data-scroll-pane="controls"` | Toggling `Student's t`, `Welch's t`, `Levene's`, `Shapiro-Wilk`, `Cohen's d`, or `Boxplot` recomputes results reactively (`< 150 ms`; verified `6.79 ms` compute) with `AbortController` protection. |
| **APA Results Document & Assumptions** | Right document sheet (`ResultsPane.tsx`) | `[data-testid="results-document"]`, `data-scroll-pane="document"`, `data-explain-id` | Continuous pure-white Jamovi sheet with `0` `.rounded-2xl` outer table cards; flags Levene violation on `study_scores` (`p = 0.00821`) and recommends Welch's t (`p = 0.03061`). |
| **Interactive SVG Boxplot** | Right document sheet (`BoxplotSVG.tsx`) | `boxplot_groups`, `data-explain-id="ttest.plot.boxplot"` | Renders per-group IQR box, median, whiskers, mean, and outliers; `Ctrl/Cmd+Click` intercepts SVG `Element` primitives without sending raw `outliers` arrays to LLMs. |
| **Runnable Python Syntax Drawer** | Right document sheet (`SyntaxDrawer.tsx`) | `python_syntax` from analyze response | Displays runnable `scipy.stats` + `numpy` code escaped via `repr(...)` matching active options; verified via subprocess execution in pytest. |
| **Click-to-Explain Bubble & Sticky ELI5** | `Ctrl/Cmd+Click` any readable text (`App.tsx`, `ExplainBubble.tsx`) | `WS /ws/explain` (`explain_request`, `speak_text`, `cancel`), `@floating-ui/react`, `explainStore.ts` | Shows zero-border Citrus glow (`#FFED03`), streams diagnostic-aware explanation, refines across depths `0..4` (`<= 45` words zero-jargon ELI5 at depth `0`), persists simplified depth across close/reopen, always resets voice icon OFF on close, and cancels stale requests immediately. |
| **Streaming Audio (Local/Cloud TTS)** | Per-bubble voice icon (`webAudioPlayer.ts`, `backend/app/tts/`) | `GET /api/tts/status`, `WS /ws/explain` `speak_text`, `TTSProviderRouter` | Streams 24 kHz PCM16 over WebSocket using lazy-loaded `kokoro-onnx` (default), `piper` (optional fallback), or `cloud_ws`, backed by SQLite Tier-1 concept/audio cache and instant WebAudio barge-in. |
| **Display vs Developer Settings** | TopBar (`SettingsModal.tsx`, `DeveloperSettingsModal.tsx`) | `Ctrl+Shift+D`, `GET /api/dev/status`, `GET/PUT /api/dev/settings`, `GET/PUT /api/settings` | User Settings expose only theme, contrast, and font size; Developer Settings stay hidden and return HTTP `403` unless `JAMOVAI_DEV_SETTINGS_ENABLED=true`. |

## 3. Milestone Map & Dependencies (Map Only - Slice Specs Just-in-Time)

| Milestone | Scope Summary | Dependencies | Status |
|---|---|---|---|
| **Milestone 1** | Vertical walking skeleton: Option C standalone React 19 + FastAPI, Independent Samples t-test (`scipy`), interactive SVG boxplot, runnable Python syntax, `Ctrl/Cmd+Click` floating bubble, sticky ELI5 (`0..4`), `TTSProvider` streaming, local LLM SSE + fallback. | None | **VERIFIED** (`83/83` pytest, `26/26` vitest, `vite build`, smoke port `8015`) |
| **Milestone 2** | Draft scope pending Strategic Gate in `handoff/BRIEF.md`: editable full spreadsheet grid, variable editor (name/measure type/labels), and 1 additional statistical test (test selection decided by Maulana before coding). | Approved `handoff/BRIEF.md` (Wang Memo + kill criterion) | **PENDING GATE** |
| **Milestone 3+** | Optional desktop packaging (Tauri 2.0), `.omv` import/export, or optional R `jmv` compute adapter behind `StatsEngine`. | Milestone 2 completion | **ASPIRING** |

## 4. Critical Edge Cases, Privacy & Architectural Invariants

- **Structural Zero-Raw-Row Privacy:** Outbound LLM payloads use strict Pydantic v2 `ConfigDict(extra="forbid")` (`backend/app/schemas/explain.py`) with scalar-only `ExplainTarget.value`; frontend `ContextAssembler` intercepts `data-raw-data-cell="true"` and never reads `previewRows`, `outliers`, or `python_syntax`.
- **Strict Ownership Cancellation (`B1`):** `frontend/src/api/explainSocket.ts` and `frontend/src/store/explainStore.ts` drop every frame where `event.request_id !== activeRequestId`, including when `activeRequestId === null` after Stop/close; reconnect attempts are capped at `MAX_RECONNECT_ATTEMPTS = 5`.
- **Deterministic Resource Teardown (`B2` / `B3`):** `backend/app/explain/cache.py` wraps every SQLite connection in `contextlib.closing(...)` (gated by `pytest -W error::ResourceWarning`); `backend/app/tts/piper_provider.py` polls bounded queue writes with `0.05s` timeout against `threading.Event` and drains in `finally`.
- **Incremental Reasoning-Tag Stripping:** `ThinkTagStreamFilter` (`backend/app/llm/client.py`) strips `<think>...</think>` spans split across SSE token boundaries so internal reasoning never leaks into bubbles or TTS; `normalize_chat_completions_url` handles trailing `/models` safely.
- **Adapter Isolation & Honest Licensing:** Compute (`StatsEngine`), LLM (`LLMClient`), and TTS (`TTSProvider`) sit behind narrow Python protocols.
  Core app dependencies (`React`, `Vite`, `Zustand`, `FastAPI`, `scipy`, `numpy`) are permissive MIT/BSD, `kokoro-onnx` code is MIT and Kokoro-82M weights are Apache-2.0, while `kokoro-onnx`'s transitive `espeakng-loader` / `phonemizer` bundles `libespeak-ng` (**GPL-3.0-or-later**) and optional `piper-tts` (`OHF-Voice/piper1-gpl`) is **GPL-3.0-or-later**; both stay isolated behind `TTSProvider`.
- **Why Standalone Over Jamovi Fork/Sidecar:** Upstream `jamovi/jamovi` is AGPLv3 (`client/`, `server/` on `aiohttp`, `electron/`) + GPL2+ (`engine/`, `jmv`), and its module sandbox plus Wayland isolation block reliable core DOM click interception across tables and controls.
- **15 GiB RAM Discipline:** Lazy-load ONNX weights on first speech click via `asyncio.Lock` + `asyncio.to_thread` (startup RSS `~127 MiB`, ceiling `< 1.0 GiB`); execute backend and frontend heavy checks sequentially.

## 5. Gotchas & Error Recovery

- **Gotcha 1 (`SVGElement` vs `HTMLElement`):** `SVGElement` inherits from `Element`, not `HTMLElement`.
  Always check `event.target instanceof Element` and read `getAttribute("data-explain-*")` in capture-phase handlers or SVG boxplot clicks fail silently.
- **Gotcha 2 (AVX2 CPU ONNX Quantization):** On AVX2-only laptop CPUs without AVX-512 VNNI, ONNX Runtime INT8 slowed warm Kokoro TTFA (`~2708 ms`), whereas FP32 `kokoro-v1.0.onnx` with `intra_op_num_threads=min(8, cpu_count)` achieved sub-second warm TTFA (`~750-975 ms`) under `~770 MiB` peak RSS.
- **Gotcha 3 (Host Ports `8000` & `8088`):** Host `llama-server` runs on `127.0.0.1:8088` (`qwen3-4b-intent`) and port `8000` is reserved.
  Always run temporary smoke/dev backends on isolated port `8015` and pass `VITE_API_TARGET=http://127.0.0.1:8015` when starting Vite; never kill host `llama-server`.
- **Gotcha 4 (Python Wheel RPATH on Hybrid Linux):** Keep `backend/.python-version` (`3.13`) and `[tool.uv] python-preference = "only-managed"` in `backend/pyproject.toml` so `numpy`/`scipy` resolve glibc CPython cleanly without `LD_LIBRARY_PATH` hacks.
- **Gotcha 5 (SQLite `with conn:` Does Not Close):** Python's `with sqlite3.connect(...)` commits/rolls back transactions without closing the file descriptor.
  Always wrap handles with `contextlib.closing(...)` and keep `-W error::ResourceWarning` in pytest and CI.
- **Gotcha 6 (Local TTS Weights Not Committed):** Local `.onnx`/`.bin` files under `backend/.local/models/` are gitignored; without local weights, `KokoroONNXProvider` reports unavailable cleanly and unit tests use `DeterministicStubTTSProvider`.
