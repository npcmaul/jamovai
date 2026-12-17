# Adversarial review - Milestone 4 Slice 4.2.a (Bilingual EN/ID Foundation)

Verdict: **PASS**

Audited `HEAD`: `c0f31dff2fd33d8faf7caa9c516c33a05b52106c` (`feat/bilingual-foundation`).
Previous audited `HEAD`: `2060a8ce5c951be4af153f3f433f28da576c730a` (`NEEDS_FIX` on `B1`).
Base: `origin/main` (`d51f6ac948e3a41855b11e0011f99d719aa80620`).
Reviewer: `@interrogator` (fresh-context cross-family re-audit).

**Top Finding Fixed:** `B1` - Exempted `[data-testid="language-toggle"]` (via `Element.closest` so inner `<svg>`/`<path>` clicks match) from Floating UI `useDismiss`'s `outsidePress` in `ExplainBubble.tsx` and switched `BilingualFoundation.test.tsx` Test 3 to real `userEvent.click` (`pointerdown -> click`) on `<svg>`, `<span>`, and outside headings so clicking `EN / ID` keeps the bubble open and runs `reexplainForLanguage()`.

## Scope & Diff Footprint

- Cumulative `origin/main..c0f31df`: `22` files changed, `+1696 / -537`.
- Net production LoC (`backend/app` + `frontend/src`): **`+375` net LoC** (`+910 / -535`), strictly within the `<= 400` atomic slice limit.
- Incremental `2060a8c..c0f31df` (`B1` fix): `2` files (`frontend/src/components/ExplainBubble.tsx`, `frontend/tests/BilingualFoundation.test.tsx`), `+17 / -1`.
- `docs/ROADMAP.md` (`39 <= 60` lines): updated `S4.2.a` from `BUILDING` to `PASS`; `docs/FEATURE_MAP.md` updated with verified `S4.2.a` selectors, i18n/cache/Kokoro contracts, and milestone row.
- Zero `.github/workflows/` edits, zero lint/type suppressions, zero anti-cheating markers, zero workaround comments, and zero stray smoke ports (`8015`/`5173` clear via `ss -tlnp`; `8088` untouched).

No production code was edited by this review; only `handoff/REVIEW.md`, `docs/ROADMAP.md`, and `docs/FEATURE_MAP.md` were updated.

## Verification Artifacts (Independently Re-Run Sequentially at `c0f31df`)

| Gate | Command | Result |
|---|---|---|
| Hygiene | `bash /home/maul/Projects/github/npcmaul/agent-stack/scripts/verify-hygiene.sh --base origin/main /home/maul/Projects/github/jamovai` | `PASS` (`5/5`) |
| Workflow / comment / port audit | `git diff origin/main..HEAD` + `git diff 2060a8c..HEAD` + `ss -tlnp` (`8015`, `5173`, `8088`) | `PASS` (`0` workflow edits, `0` suppressions/workaround comments, `0` stray smoke ports) |
| Frontend types | `cd frontend && npx tsc --noEmit` | `PASS` (exit `0`) |
| Frontend tests | `cd frontend && npm test -- --run` | `PASS` (`20` files, `105` tests in `6.48s`; Test 3 exercises real `user.click` on inner `<svg>`, `"EN"` `<span>`, and outside heading) |
| Frontend build | `cd frontend && npm run build` | `PASS` (`1643` modules, `1.77s`) |
| Backend lint | `cd backend && .venv/bin/ruff check app tests` | `PASS` (`All checks passed!`) |
| Backend tests | `cd backend && .venv/bin/pytest -q -W error::ResourceWarning` | `PASS` (`294 passed, 1 warning in 29.81s`; pre-existing StarletteDeprecationWarning only, `0 ResourceWarning`) |

## Resolution Audit (`B1` Verified)

- **Fix (`frontend/src/components/ExplainBubble.tsx:113-121`):** `outsidePress` checks `!(event.ctrlKey || event.metaKey) && !(event.target instanceof Element && event.target.closest('[data-testid="language-toggle"]'))`.
  Using `Element` (not `HTMLElement`) catches `<svg>` and `<path>` targets inside the Lucide `<Languages />` icon as well as the `EN`/`ID` `<span>` labels and button element, while `Ctrl/Cmd+Click` remains non-toggling and clicking outside elsewhere still closes the bubble.
- **Regression lock (`frontend/tests/BilingualFoundation.test.tsx:180-313`):** Test 3 now uses `const user = userEvent.setup()` with `await user.click(toggleIcon!)` (`EN -> ID`), `await user.click(within(...).getByText("EN"))` (`ID -> EN`), and `await user.click(screen.getByRole("heading", { name: "JamovAI" }))` (outside dismiss), locking the real `pointerdown -> click` lifecycle.
- **Prior audited areas (`2060a8c`, untouched in `c0f31df`):** Backend `ExplainLanguage = Literal["en", "id"]` (`extra="forbid"`), idempotent SQLite v1 -> language-partitioned cache migration (`contextlib.closing`), read-through `"id"` write-back with zero offline/error cache pollution, Bahasa Indonesia prompts and speech operator verbalization, Kokoro `"id"` TTS unavailable guard across all 4 paths (Piper/Cloud WS pass-through), and frontend `uiPrefsStore`/chrome translations remain verified `PASS`.

## Verdict

**PASS** at `c0f31dff2fd33d8faf7caa9c516c33a05b52106c`.
`docs/ROADMAP.md` and `docs/FEATURE_MAP.md` updated to `PASS`/`VERIFIED`. Ready for `@poteto` to commit review/docs updates and present the 1-Screen Evidence Report for 1-Click Push approval.
