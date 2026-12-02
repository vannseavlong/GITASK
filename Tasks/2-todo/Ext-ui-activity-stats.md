# Ext-ui-activity-stats

- **ID:** 
- **Repo:** GITASK (packages/ui, packages/vscode charts logic)
- **Owner:** SNLRLONG
- **Tier:** T1 · small UI addition to one chart card (auto picker, see `PIPELINE.md`)
- **Claimed by:** claude (sonnet-5-5), 2026-12-02
- **Worktree:** `GITASK/GITASK-ui-activity-stats/` · **Branch:** `feat/ui-activity-stats`
- **Started / updated:** 2026-12-02 / 2026-12-02
- **Due:**
- **Docs:** none
- **Depends on:** Ext-ui-layout-polish
- **Touches:** `packages/vscode/src/views/charts-logic.ts`, `packages/ui/src/views/overview-charts.tsx`, `packages/vscode/test/charts.test.ts`
- **Sprint:** S1

## Goal
The Activity card is wider than its small grid and looks empty on the right. Fill it with activity stats computed from the same data: changes, active days, current and longest streak, busiest day.

## Gates
- [ ] G1 scope  - [ ] G2 static  - [ ] G3 tests  - [ ] G4 run it (browser)
- [ ] G8 PR message  - [ ] G11 changelog

## Done when
- [ ] Stats shown beside the grid, wrapping below on narrow cards
- [ ] Root `CHANGELOG.md` entry added
- [ ] Worktree and branch removed after merge
