# Ext-vscode-open-window

- **ID:** T-0112
- **Repo:** GITASK (packages/vscode)
- **Owner:** SNLRLONG
- **Tier:** T2 · new command that spawns a process (auto picker, see `PIPELINE.md`)
- **Claimed by:** claude (sonnet-5-5), 2026-11-30
- **Worktree:** `GITASK/GITASK-vscode-open-window/` · **Branch:** `feat/vscode-open-window`
- **Started / updated:** 2026-11-30 / 2026-11-30
- **Due:**
- **Docs:** `Tasks/_plans/Ext-open-window-multi-project.md`
- **Depends on:** CLI-open-command
- **Touches:** `packages/vscode/src/extension.ts`, `packages/vscode/src/open-window.ts` (new, pure command builder), `packages/vscode/package.json` (command contribution), `packages/vscode/test`
- **Sprint:** S1
- **Estimate:** 2

## Goal
Command "GITASK: Open in New Window" runs `gitask open <workspaceFolder>` with the bundled CLI if available, else `npx gitask-cli`. Clear error if Node is missing. With several workspace folders, ask which one. Optional board-header button runs the same command.

## Gates
- [ ] G1 scope  - [ ] G2 static  - [ ] G3 tests (command builder with fakes: bundled vs npx, no Node, many folders, quoting of paths with spaces)  - [ ] G4 run it (VS Code, manual)
- [ ] G5 code review  - [ ] G6 security (argv built as an array, no shell string)  - [ ] G7 docs sync
- [ ] G8 PR message  - [ ] G11 changelog

## Done when
- [ ] No shell interpolation of the folder path
- [ ] Existing extension tests unchanged and green
- [ ] Root `CHANGELOG.md` entry added
- [ ] Worktree and branch removed after merge
