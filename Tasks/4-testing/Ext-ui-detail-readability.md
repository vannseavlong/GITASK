# Ext-ui-detail-readability

- **ID:** 
- **Repo:** GITASK (packages/ui, shared with the VS Code webview)
- **Owner:** SNLRLONG
- **Tier:** T2 · edits the shared task detail panel (auto picker, see `PIPELINE.md`)
- **Claimed by:** none
- **Worktree:** `GITASK/GITASK-ui-detail-readability/` · **Branch:** `feat/ui-detail-readability`
- **Started / updated:** 2026-12-02 / 2026-12-02
- **Due:**
- **Docs:** `Docs/architecture/ui.md`
- **Depends on:** none
- **Touches:** `packages/ui/src/detail/`, `packages/ui/src/lib/`, `Tasks/_TEMPLATE.md`, `packages/vscode/test/`
- **Sprint:** S1

## Goal
The task detail is hard to read: the body repeats the header fields, gates written on one line show as one checkbox plus literal `[ ]`, and every section is open at full length. (1) Hide the repeated bullet list; keep Touches, Docs, Worktree/Branch in a collapsed Details. (2) Split inline gates into one row each (display fix; template writes one per line). (3) Collapsible Gates and Done when with a done count. (4) Tighter typography. (5) Change the status (column) from the detail header.

## Gates
- [x] G1 scope  - [x] G2 static  - [x] G3 tests  - [x] G4 run it (browser)
- [ ] G5 code review (not run)  - [x] G7 docs sync
- [x] G8 PR message  - [x] G11 changelog

## Done when
- [x] Detail reads cleanly for the sample tasks in Tasks/
- [x] Status can be changed from the detail and the board follows
- [x] Root `CHANGELOG.md` entry added
- [x] Worktree and branch removed after merge
