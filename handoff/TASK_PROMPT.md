# Slice 1.8 — Builder Task Brief: Interactive Citrus Landing Page ("Try" Gate), Sticky ELI5 Simplification, Independent-Scroll Branded Sidebar & Live Local LLM

> **From:** `@jamovai-architect`
> **To:** `@jamovai-builder`
> **Workspace:** `/home/maul/Work/openbot-sandbox/workspaces/jamovai-pilot`
> **Tooling & ROI Constraint:** Add **zero** new npm or Python dependencies (`0` packages). Build the interactive animated robot + speech bubbles using inline SVG + CSS `@keyframes` + React state, and implement independent scrolling / card borders via CSS custom properties + Tailwind v4.
> **Runtime Discipline (15 GiB RAM Cap):** Execute all heavy checks **sequentially** (never run `pytest`/`uvicorn` alongside `npm test`/`vite build`). Enforce `MAX_RETRIES = 3`. **Never** kill or touch user processes on port `8000` or the user's running `llama-server` on port `8018`! Run any temporary smoke backend server ONLY on isolated port `8015` and terminate it cleanly (`ZERO_SMOKE_UVICORN_8015`). **Never** run `git commit`, `checkout`, `reset`, or `rebase`.

---

## 1. Preserve All Slice 1.5–1.7 Guarantees
- `Ctrl/Cmd+Click` explains any readable text target across the active workspace with `cursor: help` (`data-explain-modifier="true"`).
- Active explain highlight MUST have **zero visible border, outline, stroke, or box ring** (`border: none`, `outline: none`, `box-shadow: none`, zero `outline: 2px solid`).
- `ExplainBubble` closes on outside click or `Escape`.
- Bubble Voice icon (`bubbleVoiceEnabled`) resets to **off (`false`)** whenever the bubble closes or opens a new target.
- Strict `request_id` correlation guard (`B1`): reject stale/late WebSocket frames whose `request_id !== activeRequestId`.
- Strict privacy boundary (`ConfigDict(extra="forbid")` on `ExplainContextPayload`; `data-raw-data-cell="true"` interception in `DatasetPanel` -> `dataset.column.*` only).
- Clean User Display Settings (`SettingsModal.tsx`) vs hidden Developer Settings (`DeveloperSettingsModal.tsx` on `Ctrl+Shift+D`, HTTP `403` when `JAMOVAI_DEV_SETTINGS_ENABLED=false`).

---

## 2. Requirement 1: Live Local LLM Wiring & `agy` Audit Closure

### A. Root `.env` & `.env.example`
1. Create gitignored root `.env` (`/home/maul/Work/openbot-sandbox/workspaces/jamovai-pilot/.env`) matching the active local `llama-server` verified on port `8018` (`Qwen3-4B-Instruct-2507`):
   ```env
   JAMOVAI_DEV_SETTINGS_ENABLED=false
   JAMOVAI_LOCAL_LLM_ENABLED=true
   JAMOVAI_LOCAL_LLM_BASE_URL=http://127.0.0.1:8018/v1
   JAMOVAI_LOCAL_LLM_MODEL=Qwen3-4B-Instruct-2507
   JAMOVAI_LOCAL_LLM_API_KEY=local
   JAMOVAI_TTS_PROVIDER=kokoro
   JAMOVAI_TTS_VOICE=af_heart
   JAMOVAI_TTS_SPEED=1.0
   ```
   Confirm `.env` is ignored by `.gitignore` and never shows in `git status --short`.
2. In `.env.example`, verify `JAMOVAI_LOCAL_LLM_BASE_URL=http://127.0.0.1:8018/v1` (never `/v1/models`) and set `JAMOVAI_LOCAL_LLM_ENABLED=false` (so fresh clones without a running local LLM fall back smoothly to `local_context_fallback`, per `agy` non-blocking Note #1).

### B. Client URL Normalization, Read Timeout & `<think>` Stripping (`backend/app/llm/client.py`, `backend/app/explain/text_pipeline.py`)
1. In `backend/app/llm/client.py`:
   - Implement `normalize_chat_completions_url(base_url: str) -> str`:
     - Strip whitespace and trailing `/`.
     - If ending in `/chat/completions`, return it as is.
     - If ending in `/models`, strip `/models` first before appending `/chat/completions` (handles accidental `/v1/models` pastes safely!).
     - Otherwise append `/chat/completions`.
   - Use `normalize_chat_completions_url(base_url)` when building `endpoint`.
   - Increase `httpx.Timeout` `read` timeout to `45.0` (keep `connect=10.0, write=10.0, pool=10.0`) and `max_tokens` to `320` so local GGUF cold model loading and Qwen responses complete without truncation.
   - Filter out `<think>...</think>` reasoning spans cleanly in `stream_explanation(...)` using a small stateful incremental filter (handles `<think` / `</think>` split across SSE delta chunks, never yields internal reasoning tokens to UI bubbles or TTS).
2. In `backend/app/explain/text_pipeline.py`:
   - In `sanitize_for_speech(...)`, strip any `<think>...</think>` (case-insensitive, `re.DOTALL`) or stray closing/opening think tags before TTS normalization.

### C. Gate Legacy `/api/settings` (`backend/app/main.py`, `backend/tests/test_settings_api.py`, and affected tests)
1. Close `agy` non-blocking Note #2: gate both `GET /api/settings` and `PUT /api/settings` in `backend/app/main.py` with the same `if not settings.is_dev_settings_enabled(): raise HTTPException(status_code=403, ...)` guard used by `/api/dev/settings`.
2. Update `backend/tests/test_settings_api.py` (plus check `rg "/api/settings" backend/tests` for any other callers such as `test_milestone1_e2e.py` or `test_explain_ws.py`) to test both locked (`403` when `JAMOVAI_DEV_SETTINGS_ENABLED=false`) and unlocked (`200` when `JAMOVAI_DEV_SETTINGS_ENABLED=true`) behavior cleanly.

---

## 3. Requirement 2: True ELI5 Floor & Sticky Simplified Level Persistence

### A. True ELI5 (Explain Like I'm 5) Ceiling-Free Simplification (`backend/app/explain/fallback.py`, `backend/app/explain/prompts.py`)
1. **Strict ELI5 Depth `0` (`fallback.py`):**
   - Tighten Depth `0` across ALL handlers (`student` / `welch` options & results, `cohens_d`, `levene`, `shapiro_wilk`, `boxplot`, `descriptives`, `dataset.*`, `syntax.*`, generic `ui_text`, and unloaded datasets) to **true ELI5**:
     - `<= 45` words, warm, vivid everyday kid-friendly analogies (e.g., two teams playing basketball / tossing beanbags, height charts, ruler comparing fair teams, flipping a coin for luck).
     - **ZERO statistical or math-class jargon**! Explicitly forbid ALL of: `"SD"`, `"df"`, `"n equals"`, `"p equals"`, `"p-value"`, `"p <"`, `"t-test"`, `"Student's"`, `"Welch's"`, `"Levene"`, `"Shapiro-Wilk"`, `"Cohen's d"`, `"variance"`, `"standard deviation"`, `"degrees of freedom"`, `"heteroscedasticity"`, `"homoscedasticity"`, `"Type I error"`, `"pooled"`, `"residual"`, `"standardized"`, `"Satterthwaite"`, `"distribution"`, `"statistically significant"`, `"median"`, `"whisker"`, `"quartile"`, `"boxplot"`.
   - Give Depth `0` an alternate fresh analogy when `payload.revision_step % 2 == 1` vs `0`, so clicking `"Simpler"` again at ELI5 delivers a genuinely fresh simple picture instead of repeating identically.
2. **LLM Prompt `ELI5 MODE` (`prompts.py`):**
   - Define `is_eli5 = (payload.comprehension_tier == "confused" and payload.refinement_direction == "simpler") or (payload.refinement_direction == "simpler" and payload.revision_step >= 2)`.
   - When `is_eli5` is `True`, prepend an explicit **`ELI5 MODE (EXPLAIN LIKE I'M 5)`** block that strictly forbids ALL statistical terms (`p-value`, `t-test`, `Student's`, `Welch's`, `Levene`, `Shapiro-Wilk`, `Cohen's d`, `variance`, `distribution`, `statistically significant`, `SD`, `df`, `median`, `quartile`, `whisker`, `n equals`), insists on <= 2 short sentences (`<= 45` words total) with a toy/game/classroom/sports analogy for a 5-year-old, and rewrites any `ACTIVE DIAGNOSTIC ALERT` / `ACTIVE NORMALITY ALERT` in plain kid words (e.g., "one group's scores bounce around wildly like a bumpy trampoline, so use the fairer second check instead").

### B. Sticky Simplification Across Bubble Close & Reopen (`frontend/src/store/explainStore.ts`, `frontend/src/components/ExplainBubble.tsx`)
When a user simplifies or clicks an ELI5/simple explanation, closes that bubble, and clicks **any** element again (same target or another element), the learner MUST resume at their simplified level instead of jumping back to technical explanations:
1. **`frontend/src/store/explainStore.ts`:**
   - Add session-scoped persistent map & preference in store state (kept across `closeBubble()`, cleared ONLY in `resetForTests()`):
     ```ts
     export interface SavedExplanationLevel {
       comprehensionTier: ComprehensionTier;
       refinementDirection: RefinementDirection;
       revisionStep: number;
     }
     ```
     - `savedTargetLevels: Record<string, SavedExplanationLevel>` (`{}` initially)
     - `preferredSimplifiedLevel: SavedExplanationLevel | null` (`null` initially)
   - Update `refineExplanation(tier)`:
     - Save `{ comprehensionTier: tier, refinementDirection: "none", revisionStep: 1 }` in `savedTargetLevels[state.activeTarget.id]`.
     - If `tier === "confused" || tier === "partial"`, set `preferredSimplifiedLevel` to that saved object; if `tier === "understand"`, clear `preferredSimplifiedLevel = null`.
   - Update `explainAgain(direction)`:
     - Compute `nextStep = Math.min(state.revisionStep + 1, 6)` and `nextTier = mapNextTier(state.comprehensionTier, direction)`.
     - Save `{ comprehensionTier: nextTier, refinementDirection: direction, revisionStep: nextStep }` in `savedTargetLevels[state.activeTarget.id]`.
     - If `direction === "simpler"` or `nextTier !== "understand"`, set `preferredSimplifiedLevel` to that saved object; if `direction === "technical"` and `nextTier === "understand"`, clear `preferredSimplifiedLevel = null`.
   - Update `closeBubble()`:
     - Preserve `savedTargetLevels` and `preferredSimplifiedLevel` while resetting active bubble state (`isOpen: false`, `hasSelectedComprehension: false`, `streamText: ""`, `bubbleVoiceEnabled: false`, etc.). Notice: **voice MUST still reset to `false`**!
   - Update `openAndExplain(payload, anchorElement)`:
     - Look up `resumed = payload.comprehension_tier !== "initial" ? null : (state.savedTargetLevels[payload.target.id] ?? state.preferredSimplifiedLevel)`.
     - If `resumed` is non-null:
       - Send `comprehension_tier: resumed.comprehensionTier`, `refinement_direction: resumed.refinementDirection`, `revision_step: resumed.revisionStep` in the outbound WebSocket payload!
       - Set store state `comprehensionTier: resumed.comprehensionTier`, `refinementDirection: resumed.refinementDirection`, `revisionStep: resumed.revisionStep`, `hasSelectedComprehension: true` so the reopened bubble immediately displays `"Explain again?"` (`Simpler` | `More technical`) instead of resetting to `"Did this make sense?"`!
     - If `resumed` is `null`: open at `"initial"`, `refinement_direction: "none"`, `revision_step: 0`, `hasSelectedComprehension: false` (`"Did this make sense?"`).
2. **`frontend/src/components/ExplainBubble.tsx`:**
   - Render a clean level indicator pill in the bubble header whenever `hasSelectedComprehension` is true or `comprehensionTier !== "initial"`:
     - Show `"ELI5"` when `(comprehensionTier === "confused" && (refinementDirection === "simpler" || revisionStep >= 2))`
     - Show `"Plain"` when `comprehensionTier === "confused"` (initial confused / step 1) or `(comprehensionTier === "partial" && refinementDirection === "simpler")`
     - Show `"Guided"` when `comprehensionTier === "partial"` (non-simpler)
     - Show `"Technical"` when `comprehensionTier === "understand"` / `refinementDirection === "technical"`
   - Style `ELI5` / `Plain` badge subtly using Citrus `--accent-soft` + `--accent-soft-ink`, and `Guided` / `Technical` using `--bg-subtle` + `--ink-secondary`.

---

## 4. Requirement 3: Distinct Brand-Accented Control Sidebar, Independent Scroll & Colored Card Borders

1. **Brand-Accented Left Sidebar Surface (`frontend/src/index.css`, `frontend/src/App.tsx`):**
   - Differentiate `<aside data-testid="control-sidebar">` unmistakably from `<section data-testid="results-document">` (which remains pure crisp clinical white `--bg-document: #ffffff` in Light mode):
     - Light `--bg-sidebar`: `#e3eaf7` with subtle top-to-bottom Indigo-tinted gradient `--bg-sidebar-gradient: linear-gradient(180deg, #dbe5f8 0%, #e7eef9 52%, #eff4fb 100%)` and crisp `2px` Indigo divider border on desktop (`lg:border-r-2`, `borderColor: "var(--accent-indigo)"` or `--divider-workspace` `#b8c7e4`).
     - Dark `--bg-sidebar`: `#0e1426` (`--bg-sidebar-gradient: linear-gradient(180deg, #0b1122 0%, #10172c 100%)`) vs `--bg-document: #181a20`.
     - High-Contrast: preserve clean `>= 7:1` contrast with distinct `#dde5f2` sidebar vs `#ffffff` pure-white document (Light HC) and `#070b18` vs `#000000` (Dark HC).
   - Inside `<aside data-testid="control-sidebar">`, upgrade the header label to an explicit Indigo-branded section banner (`Data & Analysis Controls` with a compact Indigo badge/bar).
2. **Independent Left/Right Scroll Behavior (`frontend/src/App.tsx`, `frontend/src/index.css`):**
   - When the user has entered the workspace (`hasEnteredApp === true`):
     - Root workspace shell uses `lg:flex lg:h-screen lg:flex-col lg:overflow-hidden` on desktop.
     - `<main>` uses `grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[410px_minmax(0,1fr)] lg:overflow-hidden`.
     - `<aside data-testid="control-sidebar" data-scroll-pane="controls">` uses `sidebar-scroll lg:h-full lg:overflow-y-auto lg:overscroll-contain`.
     - `<section data-testid="results-document" data-scroll-pane="document">` uses `document-scroll lg:h-full lg:overflow-y-auto lg:overscroll-contain`.
   - Define distinct scrollbar CSS rules in `frontend/src/index.css`:
     - `.sidebar-scroll` -> compact `6px` scrollbar with Citrus Indigo/Cerulean thumb (`rgba(43, 51, 120, 0.35)`, hover `#0278C2`).
     - `.document-scroll` -> `10px` clean clinical paper scrollbar (`rgba(17, 24, 39, 0.22)` neutral slate thumb over `#ffffff`).
3. **Colored Card Borders Grouping Components (`frontend/src/components/DatasetPanel.tsx`, `frontend/src/components/TTestOptionsPanel.tsx`):**
   - In `DatasetPanel.tsx`: add a colored left accent border (`data-card-accent="indigo"`, `border-l-4`, `borderLeftColor: "var(--accent-indigo)"`) + soft indigo-tinted card header background (`rgba(43, 51, 120, 0.06)` light / `rgba(63, 74, 166, 0.14)` dark).
   - In `TTestOptionsPanel.tsx`: add a colored left accent border (`data-card-accent="cerulean"`, `border-l-4`, `borderLeftColor: "var(--accent)"`) + soft cerulean-tinted header background (`rgba(2, 120, 194, 0.06)` light / `rgba(43, 163, 236, 0.14)` dark), AND group each sub-section (`Variables`, `Tests`, `Additional Statistics`, `Assumption Checks`, `Plots`) in clean accent-bordered component boxes (`rounded-lg border border-l-2`, alternating/semantic `--accent-indigo` for Variables/Tests and `--accent` for Statistics/Assumptions/Plots).
   - Keep `<section data-testid="results-document">` pure academic B&W document sheet with **zero** `.rounded-2xl` outer cards, and keep `.explain-active-target` strictly zero-border (`border: none; outline: none; box-shadow: none;`).

---

## 5. Requirement 4: Professional Interactive Citrus Brand Landing Page Gating the App Behind `"Try"`

1. **Create `frontend/src/components/LandingPage.tsx` (`0` new packages) + Animations (`frontend/src/index.css`):**
   - **Theme & Branding:** Editorial Citrus brand hero combining `#2B3378` (deep indigo), `#0278C2` (cerulean), subtle tasteful highlights of `#F0FEA6` (paired strictly with dark ink `#111827`), and `#FFED03` glow accents across Light and Dark modes.
   - **Access Gate Controls:**
     - Clean top nav with JamovAI Citrus emblem, concise tagline, Display Settings button (`onOpenSettings`), and a `"Try"` button.
     - Prominent hero CTA button with **`data-testid="landing-try-button"`** and exact accessible label **`"Try"`** that enters the main statistical workspace on click.
   - **Interactive Hero Scene (`data-testid="landing-hero-scene"`):**
     - Interactive animated scene featuring a sleek custom inline-SVG **JamovAI Tutor Robot reading a white miniature APA statistical document**:
       - GPU-friendly CSS animations (`landing-robot-float`, `landing-scan-beam` sweeping gently over the APA table rows, `landing-pulse-wave` voice wave bars, `landing-bubble-fade` smooth speech transitions) wrapped carefully in `@media (prefers-reduced-motion: reduce)` so reduced-motion users experience zero dizzy motion!
       - **3 clickable interactive hotspots** right on the miniature statistical document (`"p = 0.031"` / Welch's row, `"Levene's Test"`, `"Cohen's d = -0.65"`) + auto-cycling showcase (pauses on user interaction).
       - Interactive **`Standard` / `ELI5`** mode switcher right beside/inside the animated speech bubble so visitors experience real JamovAI ELI5 vs Standard statistical clarity right on the landing page before clicking `"Try"`!
   - **3 Core Feature Pillars Below Hero:** Compact editorial cards with colored Indigo/Cerulean/Citrus top/left border accents explaining (1) `Click Any Result -> Speech Bubble`, (2) `ELI5 to Technical On Demand`, and (3) `Private Local LLM + Jamovi Split Sheet & Python Code`.
2. **Gate App Entry in `frontend/src/App.tsx` & `frontend/src/components/TopBar.tsx`:**
   - Update `export function App({ initialEntered = false }: { initialEntered?: boolean })` (ensure `frontend/src/main.tsx` mounts `<App />` cleanly with default `false`).
   - When `!hasEnteredApp`:
     - Render ONLY `<LandingPage onTry={() => setHasEnteredApp(true)} onOpenSettings={openSettings} />` plus `<SettingsModal />` and `<DeveloperSettingsModal />` (so theme/contrast/font size settings work on the landing page too!).
     - **Do NOT** mount `control-sidebar`, `results-document`, `DatasetPanel`, `TTestOptionsPanel`, `ResultsPane`, or `ExplainBubble`, and **do NOT** call `initialize()` until `hasEnteredApp` becomes `true`!
   - Pass optional `onGoHome?: () => void` to `TopBar.tsx` so users inside the app can click a subtle `"Home"` / JamovAI mark to return to the Landing Page anytime (closing any open bubble on leave).

---

## 6. Verification Gates & Deliverables (Execute Sequentially!)
1. **Backend Checks:**
   - Add/update tests across `test_settings_api.py` (locked `403` + unlocked `200` on `/api/settings`), `test_slice17_progressive_explain.py` or a new `test_slice18_eli5_and_local_llm.py` covering:
     - `normalize_chat_completions_url` for `/v1`, `/v1/`, `/v1/models`, `/v1/chat/completions`.
     - Streaming & post-sanitize `<think>...</think>` stripping even when split across chunks.
     - Depth `0` strict ELI5 validation across all targets: `<= 45` words, `0` forbidden jargon terms (including `p-value`, `p equals`, `t-test`, `Student's`, `Welch's`, `Levene`, `Shapiro-Wilk`, `Cohen's d`, `variance`, `SD`, `df`, `median`, `boxplot`, etc.), and distinct analogies between `revision_step=1` and `revision_step=2` (`% 2`).
     - `build_explain_prompts` emits `ELI5 MODE` and hides technical test names when `is_eli5` is active.
   - Run: `cd backend && uv run ruff check app tests && uv run pytest -v -W error::ResourceWarning` -> `0` lint errors, `0` failures, `0` `ResourceWarning`s.
2. **Frontend Checks (Run AFTER backend finishes):**
   - Update existing app-rendering unit specs (`ExplainBubble.test.tsx`, `explainInteraction.test.tsx`, `SettingsModal.test.tsx` dev-shortcut spec) to pass `<App initialEntered />` where testing the workspace directly.
   - Add `frontend/tests/LandingPage.test.tsx` asserting:
     - Bare `<App />` locks out `control-sidebar` and `results-document` until clicking `"Try"`, deferring `initialize()`.
     - Landing page interactive hero scene renders the animated robot SVG + hotspots + speech bubble and switches live bubble text when toggling `Standard` <-> `ELI5`.
     - Clicking `"Try"` enters the workspace and mounts `control-sidebar` and `results-document`.
   - Expand `ExplainBubble.test.tsx` asserting:
     - Closing a simplified/ELI5 bubble (`"I don't understand"` -> `"Simpler"`) and reopening on the same OR a different target resumes automatically at the saved ELI5 level (`refinement_direction: "simpler"`, `"Explain again?"` footer, `"ELI5"` badge) while keeping `bubbleVoiceEnabled: false`.
     - Explicit `"Understand"` / `"More technical"` updates saved state upward and clears `preferredSimplifiedLevel`.
     - `control-sidebar` and `results-document` carry distinct independent-scroll panes (`data-scroll-pane="controls"` vs `data-scroll-pane="document"`, `lg:overflow-y-auto overscroll-contain`), colored card borders (`data-card-accent="indigo"` / `"cerulean"`), zero `.rounded-2xl` inside `results-document`, and zero solid borders on `.explain-active-target`.
   - Run: `cd frontend && npx tsc --noEmit && npm test -- --run && npm run build` -> `0` TS errors, `0` failed tests, `0` `act(...)` warnings, clean Vite production build.
3. **Isolated Live Smoke Check (Port `8015` ONLY; do NOT touch ports `8000` or `8018`):**
   - Launch `uvicorn app.main:app --host 127.0.0.1 --port 8015` briefly in one command:
     - Verify `GET /api/settings` returns HTTP `403` when `JAMOVAI_DEV_SETTINGS_ENABLED=false` (`.env` active).
     - Verify live local LLM streaming via `/ws/explain` against the running `Qwen3-4B-Instruct-2507` server on `127.0.0.1:8018` (`source == "llm_stream"`, clean non-empty text, `0` `<think>` tags leaked) on both `initial` AND ELI5 (`confused` + `simpler`) requests! (Note if `llama-server` fails/times out on cold load, record exact timing/behavior honestly!)
     - Verify deterministic fallback `initial -> confused -> simpler (step 2) -> simpler (step 3)` yields distinct ELI5 analogies with `<= 45` words and zero jargon.
     - Terminate port `8015` server cleanly (`ZERO_SMOKE_UVICORN_8015`) without touching ports `8000` or `8018`.
4. **Hygiene & Report:**
   - Verify `.env` is ignored (`git status --short` shows `0` `.env`, `.db`, `.onnx`, `.bin`, or scratch files).
   - Write crisp ASD-STE100 `/home/maul/Work/openbot-sandbox/workspaces/jamovai-pilot/handoff/BUILD_REPORT.md` documenting Requirement -> Fix -> Verified Outputs and exact command results.
