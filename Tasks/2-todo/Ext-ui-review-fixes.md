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
- [ ] G1 scope  - [ ] G2 static  - [ ] G3 tests  - [ ] G4 run it  - [ ] G7 docs sync  - [ ] G8 PR message  - [ ] G11 changelog

## Done when
- [ ] Each finding fixed, with a test where it is pure logic
- [ ] Typecheck and tests pass from a clean install
- [ ] Root `CHANGELOG.md` entry added
- [ ] Worktree and branch removed after merge
