# Ext-ui-review-fixes

- **ID:** none
- **Repo:** GITASK (packages/ui, packages/cli, Docs)
- **Owner:** SNLRLONG
- **Tier:** T1 · small fixes to existing UI and one serve field, no new feature (auto picker, see `PIPELINE.md`)
- **Claimed by:** none
- **Worktree:** `GITASK/GITASK-ui-review-fixes/` · **Branch:** `fix/ui-review-fixes`
- **Started / updated:** 2026-12-02 / 2026-12-02
- **Due:**
- **Docs:** `Docs/architecture/ui.md`
- **Depends on:** Ext-ui-sprint-style
- **Touches:** `packages/ui/src/views/sprint.tsx`, `lib/task-body.ts`, `detail/detail-panel.tsx`, `views/overview-charts.tsx`, `home/*`, `packages/cli/src/serve.ts`, `Docs/architecture/ui.md`, tests, `CHANGELOG.md`

## Goal
Fix the nine findings of the code review of `integration/open-window`: blank Sprint tile, header bullets hidden when the header does not show them, owner from the first project only, continuation lines in the body preamble, stale moved marker, misplaced JSDoc, stale Home doc, My tasks heading and shortcut, `#` in headings.

## Gates
- [x] G1 scope  - [x] G2 static  - [x] G3 tests  - [x] G4 run it  - [x] G7 docs sync  - [x] G8 PR message  - [x] G11 changelog
- Skipped G5: the findings came from the review of this branch; a second pass on the fixes is the PR review.

## Done when
- [x] Each finding fixed, with a test where it is pure logic
- [x] Typecheck and tests pass from a clean install
- [x] Root `CHANGELOG.md` entry added
- [ ] Worktree and branch removed after merge
