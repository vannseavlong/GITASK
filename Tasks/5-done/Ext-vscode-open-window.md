# Ext-vscode-open-window

- **ID:** T-0112
- **Repo:** GITASK (packages/vscode)
- **Owner:** SNLRLONG
- **Tier:** T2 · new command that spawns a process (auto picker, see `PIPELINE.md`)
- **Claimed by:** none
- **Worktree:** `GITASK/GITASK-vscode-open-window/` · **Branch:** `feat/vscode-open-window`
- **Started / updated:** 2026-11-30 / 2026-12-02
- **Due:**
- **Docs:** `Tasks/_plans/Ext-open-window-multi-project.md`
- **Depends on:** CLI-open-command
- **Touches:** `packages/vscode/src/extension.ts`, `packages/vscode/src/open-window.ts` (new, pure command builder), `packages/vscode/package.json` (command contribution), `packages/vscode/test`
- **Sprint:** S1
- **Estimate:** 2

## Goal
Command "GITASK: Open in New Window" runs `gitask open <workspaceFolder>` with the bundled CLI if available, else `npx gitask-cli`. Clear error if Node is missing. With several workspace folders, ask which one. Optional board-header button runs the same command.

## Gates
- [x] G1 scope  - [x] G2 static  - [x] G3 tests (builder with fakes: bundled vs npx, no Node, quoting, many folders, cwd never the workspace)  - [ ] G4 run it (VS Code, manual: not done, needs a human; `gitask-cli` on npm has no `open` until a release)
- [x] G5 code review  - [x] G6 security (argv array, no shell; review found npx run in the workspace, fixed in 77bed13: neutral cwd, public registry, `--no-workspaces`, trust check)  - [ ] G7 docs sync (in Ops-docs-open)
- [ ] G8 PR message  - [ ] G11 changelog (in Ops-docs-open)

## Notes
- The bundled-CLI branch is dead until the extension build ships `dist/gitask.js`; today it uses `npx gitask-cli`.
- The optional board-header button was not built.

## Done when
- [x] No shell interpolation of the folder path
- [x] Existing extension tests unchanged and green
- [ ] Root `CHANGELOG.md` entry added
- [ ] Worktree and branch removed after merge
