# CLI-multi-project-server

- **ID:** T-0107
- **Repo:** GITASK (packages/cli)
- **Owner:** SNLRLONG
- **Tier:** T3 · token and auth state on disk, new authenticated endpoints, process lifecycle (security gate) (auto picker, see `PIPELINE.md`)
- **Claimed by:** none (testing)
- **Worktree:** `GITASK/GITASK-multi-project-server/` · **Branch:** `feat/multi-project-server`
- **Started / updated:** 2026-11-29 / 2026-11-30
- **Due:**
- **Docs:** `Tasks/_plans/Ext-open-window-multi-project.md`, `Docs/architecture/serve.md`
- **Depends on:** Core-project-summary, Core-project-cover
- **Touches:** `packages/cli/src/serve.ts`, `packages/cli/src/handler.ts` (only if a seam is needed), `packages/cli/src/server-state.ts` (new: `~/.gitask` files), `packages/cli/src/projects.ts` (new: registry + validator), `packages/cli/test/`
- **Sprint:** S1
- **Estimate:** 8

## Goal
One background server serving many projects: `server.json` (0600) and `projects.json` under `~/.gitask` (`GITASK_HOME` override), health check and stale recovery, `project=<id>` on every project-scoped endpoint, a lazy `createHandler` Map with per-project queues, `/api/health`, `/api/projects/*`, `/api/home`, `/api/cover`, `/api/events?scope=home`, SSE watchers only while clients exist, missing projects tolerated, optional `--idle-exit`. Plain `gitask serve` stays exactly as today.

## Gates
- [x] G1 scope  - [x] G2 static  - [x] G3 tests (21 new in `multi-server.test.ts`; suite 638 pass)  - [x] G4 run it (built CLI, real server)
- [x] G5 code review (high; 3 important fixed)  - [x] G6 security (no finding 8+)  - [x] G7 docs sync (`serve.md`)
- [x] G8 commit lines  - [x] G9 human review  - [x] G10 release plan (no release here)  - [x] G11 changelog (at merge)

## Done when
- [x] Tests on real temp git repos: server.json written at 0600; stale file recovered (dead pid, failed health, version mismatch); isolation A vs B; unknown project 404; no token 401; add rejects a non-repo; `/api/home` survives a missing project; cover upload needs `X-Gitask-Upload: cover` and the 1 MiB cap
- [x] Existing serve tests and VS Code regression tests pass unchanged
- [x] Host, Origin, CSP, body caps, connection and SSE limits still enforced in the new mode
- [ ] Watchers closed when the last SSE client leaves (test)
- [ ] Root `CHANGELOG.md` entry added
- [ ] Worktree and branch removed after merge
