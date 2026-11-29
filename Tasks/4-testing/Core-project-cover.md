# Core-project-cover

- **ID:** T-0106
- **Repo:** GITASK (packages/core)
- **Owner:** SNLRLONG
- **Tier:** T3 · file upload and writes, git deletes, input validation (security gate) (auto picker, see `PIPELINE.md`)
- **Claimed by:** none (testing)
- **Worktree:** `GITASK/GITASK-project-cover/` · **Branch:** `feat/project-cover`
- **Started / updated:** 2026-11-29 / 2026-11-29
- **Due:**
- **Docs:** `Tasks/_plans/Ext-open-window-multi-project.md`, `Docs/architecture/config.md` (Logo, SVG allow-list)
- **Depends on:** none
- **Touches:** `packages/core/src/config.ts` (`parseProject`, `readCoverBytes`), `packages/core/src/project-save.ts`, `packages/core/src/project-rules.ts`, `packages/core/src/protocol.ts` (`setCover` message and validation), `packages/core/src/index.ts`, tests
- **Sprint:** S1
- **Estimate:** 5

## Goal
`project.cover` in `Tasks/gitask.json`: `{type:"color", value}` (uses `isColor`) or `{type:"image", path:"cover-<16 hex>.<ext>", position}`. Image goes through the logo pipeline end to end: content sniffing, `O_EXCL|O_NOFOLLOW`, sha256 naming, safe delete of our own replaced file, commit `gitask.json` plus image by pathspec only when `gitask.json` is tracked. png/jpg/jpeg/webp only (no SVG, no gif), 1 MiB cap. `position` top|center|bottom.

## Gates
- [x] G1 scope (also touched `handler.ts`, `extension.ts`, `serve.ts`, `serve.md`: a new message type must be handled by both hosts and the upload cap)  - [x] G2 static (typecheck, build)  - [x] G3 tests (19 new in `project-cover.test.ts`, 1 in `serve.test.ts`; suite 603 pass)  - [x] G4 run it (real temp git repos and a real `startServer`; no UI yet)
- [x] G5 code review (`code-review` skill, cold, high: 1 important + 4 nits, all fixed)  - [x] G6 security (`security-review` skill: no finding at confidence 8+)  - [x] G7 docs sync (`config.md` Cover, `serve.md` body cap)
- [x] G8 commit lines  - [ ] G9 human review  - Skipped G10: no release in this task  - [ ] G11 changelog (at merge)

## Done when
- [x] `validateMessage` accepts `setCover` (or extended `setProject`) in both hosts; every bad shape fails with nothing written
- [x] `readCoverBytes` mirrors `readLogoBytes` (realpath and inode check)
- [x] Upload header rule `X-Gitask-Upload: cover` defined in core constants (server wiring is in CLI-multi-project-server)
- [x] Reading never throws; a bad cover is dropped, the rest of `project` stays
- [ ] Root `CHANGELOG.md` entry added
- [ ] Worktree and branch removed after merge

## Notes
- Branch `feat/project-cover`. Added `setCover` / `coverSaved` messages, `saveCover`, `readCoverBytes`, `resolveCover`, `Board.project.cover`.
- `X-Gitask-Upload: cover` is accepted by `serve.ts` for `setCover` only (done here, because the handler now takes the message). The `/api/cover` GET route and the multi-project `project=` parameter belong to CLI-multi-project-server.
- Not in `ProjectSummary` yet: add `cover` when both branches meet (integration branch).
