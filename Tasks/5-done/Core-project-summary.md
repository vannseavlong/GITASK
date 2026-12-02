# Core-project-summary

- **ID:** T-0105
- **Repo:** GITASK (packages/core)
- **Owner:** SNLRLONG
- **Tier:** T2 · new core API consumed by a new endpoint (auto picker, see `PIPELINE.md`)
- **Claimed by:** none (testing)
- **Worktree:** `GITASK/GITASK-project-summary/` · **Branch:** `feat/project-summary`
- **Started / updated:** 2026-11-29 / 2026-12-02
- **Due:**
- **Docs:** `Tasks/_plans/Ext-open-window-multi-project.md`, `Docs/architecture/config.md`
- **Depends on:** none
- **Touches:** `packages/core/src/project-summary.ts` (new), `packages/core/src/report.ts` (export the done rule only), `packages/core/src/index.ts`, `packages/core/test/project-summary.test.ts`
- **Sprint:** S1
- **Estimate:** 3

## Goal
`projectSummary(dir, { me?, today })` returns what Home needs: title, logo, cover, per-column counts (name, colour), open, late, dueThisWeek, doneThisWeek, people (ids and initials only), lastActivity, myTasks. Done uses the one rule from `report.ts`, not a second one.

## Gates
- [x] G1 scope (5 files, all in Touches; `git.ts` gained `lastCommitTime`)  - [x] G2 static (`pnpm typecheck`)  - [x] G3 tests (11 new; full suite 594 pass)  - [x] G4 run it (real temp git repos in tests; no UI yet)
- [x] G5 code review (`code-review` skill, cold; 1 important and 2 nits fixed, 1 nit rejected: `readPeople`, `fileHistory` and `repoRoot` already swallow errors)
- Skipped G7: no contract is exposed yet; `/api/home` and the summary shape are documented in `serve.md` by CLI-multi-project-server
- [x] G8 commit lines  - [ ] G11 changelog (written at merge, with the branch name)

## Done when
- [x] Done rule exported from `report.ts` and reused; no duplicate regex
- [x] `me` matched against `people.ts`; no emails in the result
- [x] myTasks includes sub-tasks assigned to `me`, open, sorted by due
- [x] A missing or broken dir yields a typed "missing" result, never a throw
- [ ] Root `CHANGELOG.md` entry added
- [ ] Worktree and branch removed after merge

## Notes
- Branch `feat/project-summary` in `GITASK-project-summary/`, commits 73b4613 and 69b6fb7. Not merged, not pushed.
- Done = `isDoneColumn` (the `5-done`/`6-deploy` rule of `report.ts`, now exported). Only when a board has no such folder, `sprint.doneColumns` is used. Week = Monday to Sunday; due this week = today to Sunday; late = before today.
- `cover` is not in the summary yet: Core-project-cover adds `project.cover` and extends `ProjectSummary` then.
- `me` is passed in as text; reading `git config user.name` belongs to the server task.
