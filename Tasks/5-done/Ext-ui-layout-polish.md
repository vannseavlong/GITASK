# Ext-ui-layout-polish

- **ID:** 
- **Repo:** GITASK (packages/ui)
- **Owner:** SNLRLONG
- **Tier:** T2 · edits shared Overview view, Home page and the sidebar (auto picker, see `PIPELINE.md`)
- **Claimed by:** none
- **Worktree:** `GITASK/GITASK-ui-layout-polish/` · **Branch:** `feat/ui-layout-polish`
- **Started / updated:** 2026-12-02 / 2026-12-02
- **Due:**
- **Docs:** `Docs/architecture/ui.md`
- **Depends on:** Ext-ui-app-shell
- **Touches:** `packages/ui/src/views/overview.tsx`, `packages/ui/src/views/overview-charts.tsx`, `packages/ui/src/home/` (home-page, home-search), `packages/ui/src/shell/multi-shell.tsx`, `packages/ui/src/lib/`, `packages/vscode/test/multi-ui.test.ts`
- **Sprint:** S1

## Goal
User feedback: (1) Overview KPI tiles bigger. (2) "Completed per week" sits in the row right of "Activity", and the Activity grid is smaller (GitHub-sized cells). (3) Home: search bar under the greeting on the left, with a Cmd+K / Ctrl+K shortcut. (4) The "My tasks" sidebar link did nothing (it jumped to an anchor on a page that already fits): make it show a My tasks page.

## Gates
- [x] G1 scope  - [x] G2 static  - [x] G3 tests  - [x] G4 run it (browser)
- [ ] G5 code review (not run)  - [x] G7 docs sync
- [x] G8 PR message  - [x] G11 changelog

## Done when
- [x] Overview, Home and My tasks look right in the browser
- [x] Root `CHANGELOG.md` entry added
- [x] Worktree and branch removed after merge
