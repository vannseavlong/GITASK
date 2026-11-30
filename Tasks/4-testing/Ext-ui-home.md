# Ext-ui-home

- **ID:** T-0110
- **Repo:** GITASK (packages/ui)
- **Owner:** SNLRLONG
- **Tier:** T2 · new screen (auto picker, see `PIPELINE.md`)
- **Claimed by:** none (testing)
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
- [x] G1 scope (also `GET /api/search` in `serve.ts`, `serve.md`: Home search needs task titles across projects)  - [x] G2 static  - [x] G3 tests (6 UI logic tests, 1 server test; suite 673 pass)  - [x] G4 run it (headless Chrome on the mock page: 1280 px and 500 px wide, dark theme. NOT checked: light theme, dropdown/dialog/search clicks, a real window: no browser extension connected, headless could not switch theme)
- [x] G5 code review (high; 1 important + 5 nits fixed)  - [x] G7 docs sync (`ui.md`, `serve.md`)
- [x] G8 commit lines  - [ ] G11 changelog (at merge)

## Done when
- [x] Home updates live from `/api/events?scope=home`; nav stacks on phone width; table scrolls sideways
- [x] Empty state (no projects) and missing project handled
- [x] Keyboard and screen reader: real buttons and links, focus ring (contrast from theme tokens; light theme not looked at)
- [x] Not present in the VS Code webview or plain serve
- [ ] Root `CHANGELOG.md` entry added
- [ ] Worktree and branch removed after merge
