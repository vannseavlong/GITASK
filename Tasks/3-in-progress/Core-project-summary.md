# Core-project-summary

- **ID:** T-0105
- **Repo:** GITASK (packages/core)
- **Owner:** SNLRLONG
- **Tier:** T2 · new core API consumed by a new endpoint (auto picker, see `PIPELINE.md`)
- **Claimed by:** claude (sonnet-5-5), 2026-11-29
- **Worktree:** `GITASK/GITASK-project-summary/` · **Branch:** `feat/project-summary`
- **Started / updated:** 2026-11-29 / 2026-11-29
- **Due:**
- **Docs:** `Tasks/_plans/Ext-open-window-multi-project.md`, `Docs/architecture/config.md`
- **Depends on:** none
- **Touches:** `packages/core/src/project-summary.ts` (new), `packages/core/src/report.ts` (export the done rule only), `packages/core/src/index.ts`, `packages/core/test/project-summary.test.ts`
- **Sprint:** S1
- **Estimate:** 3

## Goal
`projectSummary(dir, { me?, today })` returns what Home needs: title, logo, cover, per-column counts (name, colour), open, late, dueThisWeek, doneThisWeek, people (ids and initials only), lastActivity, myTasks. Done uses the one rule from `report.ts`, not a second one.

## Gates
- [ ] G1 scope  - [ ] G2 static  - [ ] G3 tests (counts, late/due-this-week edges: today, week boundary, no due date; done-this-week window; missing project)  - [ ] G4 run it
- [ ] G5 code review  - [ ] G7 docs sync  - [ ] G8 PR message  - [ ] G11 changelog

## Done when
- [ ] Done rule exported from `report.ts` and reused; no duplicate regex
- [ ] `me` matched against `people.ts`; no emails in the result
- [ ] myTasks includes sub-tasks assigned to `me`, open, sorted by due
- [ ] A missing or broken dir yields a typed "missing" result, never a throw
- [ ] Root `CHANGELOG.md` entry added
- [ ] Worktree and branch removed after merge
