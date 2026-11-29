# Ext-ui-project-switcher

- **ID:** T-0109
- **Repo:** GITASK (packages/ui)
- **Owner:** SNLRLONG
- **Tier:** T2 · shared host and header components, new UI mode (auto picker, see `PIPELINE.md`)
- **Claimed by:** none
- **Worktree:** `GITASK/GITASK-ui-project-switcher/` · **Branch:** `feat/ui-project-switcher`
- **Started / updated:** none / 2026-11-29
- **Due:**
- **Docs:** `Tasks/_plans/Ext-open-window-multi-project.md`, `Docs/architecture/ui.md`
- **Depends on:** CLI-multi-project-server
- **Touches:** `packages/ui/src/host/http-host.ts`, `packages/ui/src/host/types.ts`, `packages/ui/src/shell/App.tsx`, `packages/ui/src/shell/project-header.tsx`, `packages/ui/src/shell/project-switcher.tsx` (new), `packages/ui/src/components/manage-projects-dialog.tsx` (new), `packages/ui/test` or `packages/vscode/test`
- **Sprint:** S1
- **Estimate:** 5

## Goal
`http-host.ts` reads `?project=<id>` and `?view=home` and sends `project` on every project-scoped request and on the EventSource. Board header gets a Home button, a project switcher (cover/thumbnail, name, path, open count, "missing" badge) and a "Manage projects" dialog (list, rename, reorder, remove, add by typed path with inline errors). Removing never deletes files. VS Code webview and plain serve unchanged (no switcher).

## Gates
- [ ] G1 scope  - [ ] G2 static  - [ ] G3 tests  - [ ] G4 run it (browser, both themes)
- [ ] G5 code review  - [ ] G7 docs sync (`ui.md`)
- [ ] G8 PR message  - [ ] G11 changelog

## Done when
- [ ] Multi mode detected from the page (`data-mode="multi"`); absent = no Home button, no switcher, same requests as today
- [ ] Real buttons, focus ring, aria-labels on icon buttons, 4.5:1 contrast in light and dark
- [ ] Switching project reloads board and SSE for that project only
- [ ] Root `CHANGELOG.md` entry added
- [ ] Worktree and branch removed after merge
