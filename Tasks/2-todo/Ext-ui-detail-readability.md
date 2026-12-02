# Ext-ui-detail-readability

- **ID:** 
- **Repo:** GITASK (packages/ui, shared with the VS Code webview)
- **Owner:** SNLRLONG
- **Tier:** T2 · edits the shared task detail panel (auto picker, see `PIPELINE.md`)
- **Claimed by:** claude (sonnet-5-5), 2026-12-02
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
- [ ] G1 scope  - [ ] G2 static  - [ ] G3 tests  - [ ] G4 run it (browser)
- [ ] G5 code review  - [ ] G7 docs sync
- [ ] G8 PR message  - [ ] G11 changelog

## Done when
- [ ] Detail reads cleanly for the sample tasks in Tasks/
- [ ] Status can be changed from the detail and the board follows
- [ ] Root `CHANGELOG.md` entry added
- [ ] Worktree and branch removed after merge
