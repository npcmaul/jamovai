# JamovAI Milestone 1 - Independent Re-Validation & Root-Cause Audit Report

- **Validator:** `agy` (Independent Fresh-Context Auditor)
- **Scope Audited:** Milestone 1 Complete (Slices 1.1 through 1.7), `AGENTS.md`, `ROADMAP.md`, `DECISION_BRIEF.md`, `SECOND_BRAIN_DISTILL.md`, `.env.example`, `handoff/TASK_PROMPT.md`, and `handoff/BUILD_REPORT.md`
- **Verdict:** **`PASS`** (All 3 prior blocking findings B1-B3 and non-blocking findings N1-N6 are verified fixed with regression tests; privacy, cancellation, progressive UX, latency, and `< 1.0 GiB` RAM all pass fresh verification)

---

## 1. Prior Findings Closure Matrix

- **B1 (Frontend stale-frame resurrection & unbounded reconnect replay) -> CLOSED (`PASS`):**
  - `frontend/src/api/explainSocket.ts` (line 62) and `frontend/src/store/explainStore.ts` (line 463) drop any event with a non-empty `request_id` whenever `request_id !== activeRequestId`, including when `activeRequestId` is `null` after cancel or close.
  - `explainSocket.ts` (lines 74-123) clears both `activeRequestId` and `pendingFrame` on `onerror` and caps reconnect attempts at `MAX_RECONNECT_ATTEMPTS = 5`.
  - Regression proof: `frontend/tests/explainStoreB1.test.tsx` passes all 4 tests.
- **B2 (SQLite unclosed connection leak) -> CLOSED (`PASS`):**
  - `backend/app/explain/cache.py` wraps every SQLite handle in `contextlib.closing(self._connect(...))` around the transaction context manager.
  - Regression proof: `pytest -v -W error::ResourceWarning` passes all `59` tests with `0` `ResourceWarning`s (down from `17`).
- **B3 (`PiperTTSProvider` bounded-queue cancellation deadlock) -> CLOSED (`PASS`):**
  - `backend/app/tts/piper_provider.py` (lines 119-183) replaces blocking `fut.result()` with a cancellation-aware `0.05s` timeout loop (`_put_cancellable`) plus queue draining in `finally`.
  - Regression proof: `test_b3_piper_bounded_queue_cancellation_completes_under_500ms` passes cleanly.
- **Prior Non-Blocking Cleanups (N1-N6) -> CLOSED (`PASS`):**
  - N1: `frontend/tests/ResultsPane.test.tsx` emits `0` React `act(...)` warnings.
  - N2: `frontend/src/components/ResultsPane.tsx` matches Shapiro-Wilk active state on both `id` and `label` (verified in `explainStoreB1.test.tsx`).
  - N3: `backend/app/explain/service.py` uses a disconnect-safe `safe_send` guard catching `(WebSocketDisconnect, RuntimeError)`.
  - N4: `frontend/src/store/workspaceStore.ts` aborts stale preview fetches on rapid `selectDataset` switching.
  - N5: `backend/app/stats/datasets.py` enforces an LRU upload cap (`max_uploads=10`) while preserving `study_scores`.
  - N6: `backend/app/stats/syntax.py` guards non-numeric cells and zero-variance Welch `df`.

---

## 2. Independent Fresh Verification Results

All checks ran fresh and sequentially from the current workspace state.

| Gate | Command | Result | Key Evidence |
| :--- | :--- | :--- | :--- |
| **Backend Lint** | `cd backend && .venv/bin/ruff check app tests` | **PASS** | `All checks passed!` (`0` errors) |
| **Backend Tests (Strict Resource Warnings)** | `cd backend && .venv/bin/pytest -v -W error::ResourceWarning` | **PASS** | **`59 passed`** in `4.66s`, `0` skipped, **`0` `ResourceWarning`s** (only 1 benign upstream `StarletteDeprecationWarning`) |
| **Frontend Typecheck** | `cd frontend && npx tsc --noEmit` | **PASS** | Exit `0` (strict mode, `0` errors) |
| **Frontend Unit & Component Tests** | `cd frontend && npm test -- --run` | **PASS** | **`9` test files / `25` tests passed** in `3.88s`, **`0` React `act(...)` warnings** |
| **Frontend Production Build** | `cd frontend && npm run build` | **PASS** | Built in `1.45s` (`dist/assets/index-*.js` `356.99 kB` / `106.44 kB` gzip; CSS `27.43 kB` / `6.32 kB` gzip) |
| **Live Runtime, Progressive Loop, Kokoro & RAM Audit** | Isolated `uvicorn` on port `18765` (`audit_reval.py`; port `8000` untouched; real FP32 `kokoro-v1.0.onnx`) | **PASS** | Startup RSS **`127.2 MiB`** (`loaded=false`); `GET /api/dev/settings` locked at HTTP `403`; analyze **`2.499 ms`** compute (`3.772 ms` HTTP, `< 150 ms`); progressive loop `p0` (`58` words, Levene->Welch) -> `p1` (`32` words, `0` jargon) -> `p2` (`27` words `<= 45`, `0` jargon) -> `p3` (`52` words, technical); cold Kokoro TTFA `1936.0 ms`; warm Kokoro TTFA **`754.2 ms`** (`< 1200 ms`); Tier-1 cached TTFA **`1.559 ms`** (`< 100 ms`); `speak_text` mid-stream cancel verified (`true`); 3-click live barge-in cancelled `['barge_1', 'barge_2']` with zero interleaving; `uvicorn_stderr == ""`; peak `VmHWM` **`767.6 MiB`** (`< 1.0 GiB`) |
| **Git & Secret Hygiene** | `git status -uall --short` | **PASS** | `0` `.env`, `0` `.local/`, `0` `.db`, `0` `.onnx`, `0` `.bin` files in git status; `.env.example` contains template values only |

---

## 3. Slice 1.5-1.7 Privacy, UX & Contract Audit (`PASS`)

- **Universal Click-to-Explain Privacy Guard:** `frontend/src/components/DatasetPanel.tsx` marks every raw data preview cell with `data-raw-data-cell="true"`, and `frontend/src/explain/contextAssembler.ts` intercepts those clicks before reading text content, emitting column-level schema metadata (`dataset.column.<name>`) with zero raw row values.
- **Schema Enforcement:** Every model in `backend/app/schemas/explain.py` keeps `ConfigDict(extra="forbid")`, rejecting unexpected raw-row fields at the boundary while validating `comprehension_tier`, `refinement_direction`, and `revision_step` (`0..6`).
- **Click-to-Explain UX & Visual Contract:** `Ctrl/Cmd+Click` triggers `@floating-ui/react` `ExplainBubble` with soft Citrus glow (`border: none`, `outline: none`, `box-shadow: none`, zero `outline: 2px solid`), outside-click and `Escape` dismissal, non-persistent bubble voice icon (`bubbleVoiceEnabled` resets to `false` on close/reopen), initial `"Did this make sense?"` 3-pill footer transitioning to `"Explain again?"` (`Simpler` / `More technical`), and explicit Jamovi control-sidebar (`--bg-sidebar`) vs continuous white output-document (`--bg-document`) split.
- **User vs Developer Settings Separation:** `SettingsModal.tsx` exposes only display preferences (Light/Dark, Font Size, Contrast), while `DeveloperSettingsModal.tsx` (`Ctrl+Shift+D`) stays hidden and returns HTTP `403` unless `JAMOVAI_DEV_SETTINGS_ENABLED=true`.

---

## 4. Non-Blocking Notes (Recommended Before Milestone 2)

- **Fix `.env.example` (and local `.env`) `JAMOVAI_LOCAL_LLM_BASE_URL`:** Line 9 of `.env.example` currently sets `JAMOVAI_LOCAL_LLM_BASE_URL=http://127.0.0.1:8018/v1/models` and line 8 sets `JAMOVAI_LOCAL_LLM_ENABLED=true`.
  Because `OpenAICompatibleLLMClient` (`backend/app/llm/client.py:75`) appends `/chat/completions` directly to `base_url`, `/v1/models` produces `http://127.0.0.1:8018/v1/models/chat/completions` (HTTP `404`).
  Remove `/models` so the base URL is `http://127.0.0.1:8018/v1`, and consider setting `JAMOVAI_LOCAL_LLM_ENABLED=false` in the committed `.env.example` template so fresh clones without a port-`8018` server fall back smoothly to `local_context_fallback` instead of raising `LLMStreamError`.
- **Gate or retire legacy `/api/settings` (`backend/app/main.py:121-127`):** `/api/dev/settings` enforces HTTP `403` when developer settings are disabled, while legacy `/api/settings` remains ungated for `test_settings_api.py` compatibility; migrate `test_settings_api.py` to `/api/dev/settings` and gate or remove `/api/settings` in Milestone 2.
- **Commit the validated Milestone 1 baseline:** The repository still has `0` git commits (`main` has untracked files only); create a clean Milestone 1 commit before starting Milestone 2 so future slices have clean `git diff` baselines.

---

## 5. Core Fundamentals Learned Across Milestone 1 (Slices 1.1-1.7)

- **Strict Ownership Beats Truthy Guards in Async UI State:** Checking `if (id && activeId && id !== activeId)` silently fails whenever cancellation resets `activeId` to `null`; always match incoming IDs directly against the current active ID (`id && id !== activeId`).
- **Explicit Resource Lifecycles & Backpressure Cancellation:** Python's `with sqlite3.connect(...)` manages transactions rather than closing connections (`contextlib.closing` closes handles), and OS threads writing to bounded `asyncio.Queue`s must poll timeouts against a `threading.Event` so consumer cancellation never deadlocks.
- **Structural Privacy Across Both DOM & Wire Boundaries:** Making raw rows unrepresentable requires defense in depth: DOM-level cell interception (`data-raw-data-cell="true"`) on the client plus Pydantic `ConfigDict(extra="forbid")` on the server.
- **Profile Real Hardware Before Choosing Quantization:** On AVX2-only CPUs without AVX-512 VNNI, FP32 ONNX with capped threads (`min(8, cpu_count)`) beat `int8` by ~2x (`754 ms` warm TTFA vs `2708 ms`) while staying comfortably under `768 MiB` peak RSS.
- **Progressive Pedagogy & Single-Source Reproducibility:** Driving APA tables, assumption-gated alerts (Levene -> Welch), 5-depth jargon-free explanations, and executable Python syntax from one canonical state store guarantees zero drift between GUI controls, explanations, and reproducible code.
