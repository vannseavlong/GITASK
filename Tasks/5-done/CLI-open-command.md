# CLI-open-command

- **ID:** T-0108
- **Repo:** GITASK (packages/cli)
- **Owner:** SNLRLONG
- **Tier:** T3 · spawns a detached process, handles the token, launches external programs (security gate) (auto picker, see `PIPELINE.md`)
- **Claimed by:** none (testing)
- **Worktree:** `GITASK/GITASK-open-command/` · **Branch:** `feat/open-command`
- **Started / updated:** 2026-11-30 / 2026-12-02
- **Due:**
- **Docs:** `Tasks/_plans/Ext-open-window-multi-project.md`, `Docs/architecture/serve.md`
- **Depends on:** CLI-multi-project-server
- **Touches:** `packages/cli/src/main.ts`, `packages/cli/src/open.ts`, `packages/cli/src/app-window.ts` (new: browser detection and launch), `packages/cli/src/open-cmd.ts` (new), `packages/cli/test/`
- **Sprint:** S1
- **Estimate:** 5

## Goal
`gitask open [dir] [--home] [--browser <path>] [--no-app] [--port]`, plus `gitask projects` (list with open/late counts) and `gitask projects remove <name|path>`. Resolve dir to `repoRoot` and Tasks dir (respect `--dir`); a missing Tasks dir fails with a hint to `gitask init`, creating nothing. Reuse a running server or start one detached; open Chrome/Edge/Chromium/Brave with `--app=<url>` and a dedicated `--user-data-dir` under `~/.gitask/browser`, else the default browser via `open.ts`. The launched URL carries only `?code=`, never the token.

## Gates
- [x] G1 scope (also `serve.ts` for `POST /api/code`, `serve.md`)  - [x] G2 static  - [x] G3 tests (18 new in `open-cmd.test.ts`; suite 656 pass)  - [x] G4 run it (built CLI on macOS with a fake browser script: detached server, 0600, token not in argv; Windows/Linux only through fakes)
- [x] G5 code review (high; 3 important fixed, the `project`/`view` one is handed to Ext-ui-project-switcher)  - [x] G6 security (no finding 8+)  - [x] G7 docs sync (`serve.md`)
- [x] G8 commit lines  - [x] G9 human review  - [x] G10 release plan  - [x] G11 changelog (at merge)

## Done when
- [x] Tests: open on a dir without Tasks fails clearly; first open writes server.json at 0600; second open reuses the server and adds the project; stale server.json recovered
- [x] Browser detection is a pure function with injected fakes (macOS app paths, Windows registry and Program Files, Linux `which`); unit-tested, no real browser in CI
- [ ] The token never appears in argv (test on the built launch command)
- [ ] `--no-app`, `--browser`, `--port`, `--home` covered
- [ ] Root `CHANGELOG.md` entry added
- [ ] Worktree and branch removed after merge
