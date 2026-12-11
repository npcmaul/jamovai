# Codebase Gardening & Pattern Buffer Queue (`handoff/GARDENING_QUEUE.md`)

Do not patch systemic anti-patterns one-by-one reactively during feature work.
Append recurring shortcuts, nuanced API misuse, or review findings from `@interrogator` or human sampling to this buffer queue.
Every promoted pattern must pass both hard-enforcement steps: block new occurrences with an actionable lint/CI rule (`LINT_BLOCKED`), then sweep and delete all old occurrences in the same wave (`WEEDED`).

## Buffer Queue

| Date | Pattern / Anti-Pattern Observed | Where Seen (Files / PRs) | Count | Proposed Actionable Lint / Boundary Rule | Status |
|---|---|---|---:|---|---|
| `2026-12-11` | Legacy Python `# type: ignore` (`5`) and `# noqa` (`6`) suppressions | `backend/app/config.py:112`, `backend/app/main.py:88`, `backend/app/stats/engine.py:338`, `backend/app/explain/service.py:267,606`, `backend/app/tts/cloud_ws_provider.py:148`, `backend/app/tts/piper_provider.py:48,135,147`, `backend/tests/test_slice17_progressive_explain.py:185`, `backend/tests/test_slice18_eli5_and_local_llm.py:82` | `11` | New suppressions are already blocked by `verify-hygiene.sh`; add `PGH003`/`PGH004` to `backend/pyproject.toml` and sweep all 11 legacy occurrences in one gardening wave | `LINT_BLOCKED` |
| `2026-12-11` | Dead placeholder LLM client unused in production code | `backend/app/llm/local_placeholder.py`, `backend/app/llm/__init__.py:9`, `backend/tests/test_slice15_remediation.py:24` | `1` | Remove `local_placeholder.py` and migrate its env-config assertions to `OpenAICompatibleLLMClient` during a clean refactor slice | `OPEN` |
| `2026-12-11` | Imperative `useEffect` / `setTimeout` usage in frontend components and socket client | `frontend/src/App.tsx`, `ExplainBubble.tsx`, `SyntaxDrawer.tsx`, `SettingsModal.tsx`, `LandingPage.tsx`, `DeveloperSettingsModal.tsx`, `api/explainSocket.ts` | `9` | Audit which effects are genuine external subscriptions (DOM listeners, WebSocket timers) vs derivable state before introducing ESLint `no-restricted-syntax` boundaries | `OPEN` |
| `2026-12-11` | `npm ci` reports `3` dependency audit vulnerabilities (`1` moderate, `2` critical) and `esbuild@0.25.12` postinstall script notice | `frontend/package-lock.json` | `1` | Run targeted `npm audit` triage and lockfile update in a dedicated dependency maintenance slice with full `tsc` + `vitest` + `vite build` re-verification | `OPEN` |
| `2026-12-11` | Hardcoded fallback port `8000` in frontend Vite proxy and non-browser WS URL | `frontend/vite.config.ts:8`, `frontend/src/api/explainSocket.ts:16` | `2` | Keep `VITE_API_TARGET` override (`http://127.0.0.1:8015` locally) or switch default dev port once standardized in Milestone 2 DX config | `OPEN` |

## Two-Step Promotion Lifecycle (Lauren Tan V5)

- `OPEN` (`Count == 1`): logged in queue; fix locally only if blocking correctness.
- `LINT_BLOCKED` (`Count >= 2`): encode an actionable lint/compiler/boundary check that blocks new occurrences and instructs the agent how to fix the root cause.
- `WEEDED` (Done): sweep and delete all old occurrences from the repository so no stale anti-pattern survives for future agents to imitate.
