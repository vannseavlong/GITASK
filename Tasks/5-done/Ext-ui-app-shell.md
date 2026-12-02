# Ext-ui-app-shell

- **ID:** 
- **Repo:** GITASK (packages/ui)
- **Owner:** SNLRLONG
- **Tier:** T2 · edits the shared App shell and Home page (auto picker, see `PIPELINE.md`)
- **Claimed by:** none
- **Worktree:** `GITASK/GITASK-ui-app-shell/` · **Branch:** `feat/ui-app-shell`
- **Started / updated:** 2026-12-02 / 2026-12-02
- **Due:**
- **Docs:** `Docs/architecture/ui.md` (Multi-project mode)
- **Depends on:** Ext-ui-home, Ext-ui-project-switcher
- **Touches:** `packages/ui/src/shell/` (new multi-shell, App.tsx), `packages/ui/src/home/home-page.tsx`, `packages/ui/src/lib/me.ts` (new), `packages/vscode/test/multi-ui.test.ts`, `Docs/architecture/ui.md`
- **Sprint:** S1

## Goal
User feedback on Home: (1) the "Me" picker is a native select, ugly and cut off: use the shadcn Select. (2) The left sidebar vanishes on a project board: keep one persistent sidebar on every page in multi mode, collapsible and expandable (state remembered). (3) Show the GITASK logo and the owner (me) name in the sidebar.

## Gates
- [x] G1 scope  - [x] G2 static  - [x] G3 tests  - [x] G4 run it (browser: Home, board, collapse, Select; light theme and narrow width not checked)
- [x] G5 code review (not run)  - [x] G7 docs sync
- [x] G8 PR message  - [x] G11 changelog

## Done when
- [x] Sidebar present on Home and on every board, collapsible to icons, state kept
- [x] Logo and owner name visible in the sidebar
- [ ] Identity picker uses the Select component
- [ ] Root `CHANGELOG.md` entry added
- [ ] Worktree and branch removed after merge
