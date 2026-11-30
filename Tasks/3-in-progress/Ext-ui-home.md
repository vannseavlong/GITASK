# Ext-ui-home

- **ID:** T-0110
- **Repo:** GITASK (packages/ui)
- **Owner:** SNLRLONG
- **Tier:** T2 · new screen (auto picker, see `PIPELINE.md`)
- **Claimed by:** claude (sonnet-5-5), 2026-11-30
- **Worktree:** `GITASK/GITASK-ui-home/` · **Branch:** `feat/ui-home`
- **Started / updated:** 2026-11-30 / 2026-11-30
- **Due:**
- **Docs:** `Tasks/_plans/Ext-open-window-multi-project.md`, design mockup (Home artboard), `Docs/architecture/ui.md`
- **Depends on:** CLI-multi-project-server, Core-project-summary, Ext-ui-project-switcher
- **Touches:** `packages/ui/src/home/` (new), `packages/ui/src/shell/App.tsx`, `packages/ui/src/host/http-host.ts` (home stream), mock host fixtures
- **Sprint:** S1
- **Estimate:** 8

## Goal
Planner-style Home, multi-project mode only: left nav (Home, My tasks + count, projects, Add project); greeting, totals line, "Search all projects" (title and ID, grouped by project); four stat tiles; responsive project card grid (cover banner, logo or initial, name, path, stacked status bar with aria-label, open/late/done, avatars, last activity, kebab: Open, Change cover, Rename, Remove from list; missing = badge, not clickable); "My tasks across projects" table (ID, Task, Project, Status, Due; Due soon / All filters; overdue red; row opens that task's detail in its project); "Me" picker in localStorage.

## Gates
- [ ] G1 scope  - [ ] G2 static  - [ ] G3 tests (pure logic: search grouping, filters, status-bar labels, cover text colour 4.5:1)  - [ ] G4 run it (browser, both themes, phone width)
- [ ] G5 code review  - [ ] G7 docs sync
- [ ] G8 PR message  - [ ] G11 changelog

## Done when
- [ ] Home updates live from `/api/events?scope=home`; nav stacks on phone width; table scrolls sideways
- [ ] Empty state (no projects) and missing project handled
- [ ] Keyboard and screen reader: real buttons and links, focus ring, 4.5:1 in both themes
- [ ] Not present in the VS Code webview or plain serve
- [ ] Root `CHANGELOG.md` entry added
- [ ] Worktree and branch removed after merge
