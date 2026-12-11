# Feature Map (`docs/FEATURE_MAP.md`)

Maintain this map from the **real user's perspective** as materialized technical memory inside the codebase (strategic pre-code decisions live in `second-brain`; technical memory lives here).
Update this file in the same atomic PR whenever a route, command, shortcut, selector, or contract changes.
When the app grows large, split per-feature details into `docs/features/<feature>.md` and link them from this index.

## 1. DX Foundations & Deterministic Bootstrap

- **Dev DB seeding / fixture reset:** `<e.g., bash scripts/seed-dev.sh --reset>`
- **Test-user auth / credentials stub:** `<e.g., local-only test fixture account, zero prod secrets>`
- **Local / staging API routing:** `<e.g., mock server or local port>`
- **Start command:** `<e.g., npm run dev / python -m app>`
- **Ready check:** `<e.g., curl -sf http://localhost:3000/health>`
- **Deterministic verification CLI (Build the Lever):** `<e.g., scripts/verify-cli.sh (--help, --dry-run, --json)>`

## 2. User-Facing Surface Topology

| Feature / Flow | Entry Point (Route / CLI Command / Shortcut) | Key Selectors / Flags / State | Expected Observable Outcome |
|---|---|---|---|
| `<Core Flow 1>` | `<URL / CLI command>` | `<data-testid / CLI flag>` | `<Exact literal output or DOM state>` |
| `<Core Flow 2>` | `<URL / CLI command>` | `<data-testid / CLI flag>` | `<Exact literal output or DOM state>` |

## 3. Critical Edge Cases & Invariants

- **Failure / retry path:** `<How to reproduce and verify idempotency>`
- **State machine / concurrency invariant (candidates for `/statechart` / TLA+ / Lean):** `<List invariants that unit tests rarely reach>`
- **Property-based test targets (`hypothesis` / `fast-check` / UI fuzzing):** `<Invariants to fuzz across randomized inputs>`
- **Forbidden regressions:** `<e.g., zero console errors, no duplicate rows, <16ms frame budget>`

## 4. Gotchas & Error Recovery

Document concrete operational traps so agents do not flail or repeat dead ends:

- **Gotcha 1:** `<e.g., closing modal leaves keyboard focus stranded -> Recovery: press Escape twice or click [data-testid="app-root"]>`
- **Gotcha 2:** `<e.g., stale cache file blocks reload -> Recovery: run deterministic reset command>`
