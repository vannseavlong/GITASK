# Core-project-cover

- **ID:** T-0106
- **Repo:** GITASK (packages/core)
- **Owner:** SNLRLONG
- **Tier:** T3 · file upload and writes, git deletes, input validation (security gate) (auto picker, see `PIPELINE.md`)
- **Claimed by:** claude (sonnet-5-5), 2026-11-29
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
- [ ] G1 scope  - [ ] G2 static  - [ ] G3 tests (bad colour, SVG/HTML disguised as png, oversize, replace deletes only our own old file, symlinked path, malformed config)  - [ ] G4 run it
- [ ] G5 code review  - [ ] G6 security  - [ ] G7 docs sync (`config.md`)
- [ ] G8 PR message  - [ ] G9 human review  - [ ] G10 release plan (n/a: no release in this task)  - [ ] G11 changelog

## Done when
- [ ] `validateMessage` accepts `setCover` (or extended `setProject`) in both hosts; every bad shape fails with nothing written
- [ ] `readCoverBytes` mirrors `readLogoBytes` (realpath and inode check)
- [ ] Upload header rule `X-Gitask-Upload: cover` defined in core constants (server wiring is in CLI-multi-project-server)
- [ ] Reading never throws; a bad cover is dropped, the rest of `project` stays
- [ ] Root `CHANGELOG.md` entry added
- [ ] Worktree and branch removed after merge
