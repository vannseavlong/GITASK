# Ext-ui-project-switcher

- **ID:** T-0109
- **Repo:** GITASK (packages/ui)
- **Owner:** SNLRLONG
- **Tier:** T2 · shared host and header components, new UI mode (auto picker, see `PIPELINE.md`)
- **Claimed by:** none (testing)
- **Worktree:** `GITASK/GITASK-ui-project-switcher/` · **Branch:** `feat/ui-project-switcher`
- **Started / updated:** 2026-11-30 / 2026-12-02
- **Due:**
- **Docs:** `Tasks/_plans/Ext-open-window-multi-project.md`, `Docs/architecture/ui.md`
- **Depends on:** CLI-multi-project-server
- **Touches:** `packages/ui/src/host/http-host.ts`, `packages/ui/src/host/types.ts`, `packages/ui/src/shell/App.tsx`, `packages/ui/src/shell/project-header.tsx`, `packages/ui/src/shell/project-switcher.tsx` (new), `packages/ui/src/components/manage-projects-dialog.tsx` (new), `packages/ui/test` or `packages/vscode/test`
- **Sprint:** S1
- **Estimate:** 5

## Goal
`http-host.ts` reads `?project=<id>` and `?view=home` and sends `project` on every project-scoped request and on the EventSource. Board header gets a Home button, a project switcher (cover/thumbnail, name, path, open count, "missing" badge) and a "Manage projects" dialog (list, rename, reorder, remove, add by typed path with inline errors). Removing never deletes files. VS Code webview and plain serve unchanged (no switcher).

## Gates
- [x] G1 scope (added `lib/cover.ts`, `home/home-page.tsx` placeholder, `mock-multi.ts`: needed by the bar and Home route)  - [x] G2 static  - [x] G3 tests (11 new; suite 667 pass)  - [x] G4 run it (headless Chrome on the mock page: board with bar, Home, plain page has no bar; dark theme only. Popover and dialog clicks NOT exercised: no browser extension connected)
- [x] G5 code review (high; 1 important + 4 nits fixed, 1 token-in-sessionStorage point answered with a clearer error)  - [x] G7 docs sync (`ui.md`)
- [x] G8 commit lines  - [x] G11 changelog (at merge)

## Done when
- [x] Multi mode detected from the page (`data-mode="multi"`); absent = no Home button, no switcher, same requests as today
- [x] Real buttons, focus ring, aria-labels on icon buttons, 4.5:1 contrast in light and dark
- [x] Switching project reloads board and SSE for that project only
- [ ] Root `CHANGELOG.md` entry added
- [ ] Worktree and branch removed after merge

## Handed over from CLI-open-command
- `gitask open` launches `/?code=<code>&project=<id>` (or `&view=home`). `readToken` in `http-host.ts` calls `history.replaceState` and strips the whole query when it sees `code`/`token`: read and keep `project` and `view` first, then strip only `code`/`token`.
- Multi mode is `data-mode="multi"` on `#root`. Project-scoped requests send `project=<id>` (query) or `X-Gitask-Project`; the SSE and `<img>` URLs need it in the query. Home stream: `/api/events?scope=home[&me=]`, event name `home`.
