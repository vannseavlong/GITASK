# CLI-open-command

- **ID:** T-0108
- **Repo:** GITASK (packages/cli)
- **Owner:** SNLRLONG
- **Tier:** T3 · spawns a detached process, handles the token, launches external programs (security gate) (auto picker, see `PIPELINE.md`)
- **Claimed by:** claude (sonnet-5-5), 2026-11-30
- **Worktree:** `GITASK/GITASK-open-command/` · **Branch:** `feat/open-command`
- **Started / updated:** 2026-11-30 / 2026-11-30
- **Due:**
- **Docs:** `Tasks/_plans/Ext-open-window-multi-project.md`, `Docs/architecture/serve.md`
- **Depends on:** CLI-multi-project-server
- **Touches:** `packages/cli/src/main.ts`, `packages/cli/src/open.ts`, `packages/cli/src/app-window.ts` (new: browser detection and launch), `packages/cli/src/open-cmd.ts` (new), `packages/cli/test/`
- **Sprint:** S1
- **Estimate:** 5

## Goal
`gitask open [dir] [--home] [--browser <path>] [--no-app] [--port]`, plus `gitask projects` (list with open/late counts) and `gitask projects remove <name|path>`. Resolve dir to `repoRoot` and Tasks dir (respect `--dir`); a missing Tasks dir fails with a hint to `gitask init`, creating nothing. Reuse a running server or start one detached; open Chrome/Edge/Chromium/Brave with `--app=<url>` and a dedicated `--user-data-dir` under `~/.gitask/browser`, else the default browser via `open.ts`. The launched URL carries only `?code=`, never the token.

## Gates
- [ ] G1 scope  - [ ] G2 static  - [ ] G3 tests  - [ ] G4 run it (real `gitask open` on macOS; other OSes via fakes only)
- [ ] G5 code review  - [ ] G6 security  - [ ] G7 docs sync
- [ ] G8 PR message  - [ ] G9 human review  - [ ] G10 release plan  - [ ] G11 changelog

## Done when
- [ ] Tests: open on a dir without Tasks fails clearly; first open writes server.json at 0600; second open reuses the server and adds the project; stale server.json recovered
- [ ] Browser detection is a pure function with injected fakes (macOS app paths, Windows registry and Program Files, Linux `which`); unit-tested, no real browser in CI
- [ ] The token never appears in argv (test on the built launch command)
- [ ] `--no-app`, `--browser`, `--port`, `--home` covered
- [ ] Root `CHANGELOG.md` entry added
- [ ] Worktree and branch removed after merge
