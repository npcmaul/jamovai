# Adversarial Review - S4.4 One-Way Non-Parametric Parity

Verdict: **PASS**

Audited current uncommitted working-tree diff on `feat/kruskal-wallis`, atop `HEAD` `0ba917ad0b6c2bc05068033432dd1121c4ba5264`.
Reviewer: `@interrogator`.

**Top Finding Fixed:** DSCF's exposed `W` now reports the first group's pairwise rank sum; the signed standardized comparison statistic is kept internal to the family-wise adjusted p-value calculation.

## Finding Resolution

- **Resolved DSCF statistic mismatch (`backend/app/stats/anova.py`, `backend/app/stats/syntax.py`, `backend/tests/test_one_way_anova.py`, `frontend/tests/OneWayAnova.test.tsx`).** The implementation now returns the first group's pairwise rank sum as `W`, while using the signed standardized `PSTAT` only to compute DSCF's adjusted p-value. Generated syntax mirrors this behavior. The updated regression fixtures assert `W = 6` for A `[10, 12, 14]` and B `[20, 26]`; I inspected the updated implementation and tests and confirmed the reported fixture value. This closes the blocking mismatch from the initial review.

## Verification and Scope

- The implementation owner reports post-fix Ruff clean; focused backend `96` passed; full backend `324` passed with one existing Starlette deprecation warning; TypeScript passed; Vitest `21` files / `115` tests passed; Vite build passed; hygiene PASS; and live smoke verified the displayed DSCF `W` (`495.500` for Crammed−Spaced) with ports `8015`/`5173` clear. These full gates were reported by the implementation owner and not rerun by this review.
- Independently inspected the post-fix source diff and confirmed the rank-sum return is separate from the internal standardized statistic used for p-value computation. HEAD remains `0ba917ad0b6c2bc05068033432dd1121c4ba5264`; the reviewed changes remain uncommitted.
- The working-tree diff contains `19` files; production net change is reported as `+398` LoC, within the `<= 400` slice limit.
- No implementation files were changed by this review. Only this review record and the S4.4 status entries in `docs/ROADMAP.md` and `docs/FEATURE_MAP.md` were updated.

## Verdict

**PASS** for S4.4 at current working-tree diff atop `HEAD 0ba917ad0b6c2bc05068033432dd1121c4ba5264`.
`docs/ROADMAP.md` now marks S4.4 `PASS`; `docs/FEATURE_MAP.md` marks M4 Slice 4.4 `VERIFIED`.
