# Ext-ui-overview-lists

- **ID:** 
- **Repo:** GITASK (packages/ui)
- **Owner:** SNLRLONG
- **Tier:** T1 · one section of the Overview, presentation only (auto picker, see `PIPELINE.md`)
- **Claimed by:** claude (sonnet-5-5), 2026-12-02
- **Worktree:** `GITASK/GITASK-ui-overview-lists/` · **Branch:** `feat/ui-overview-lists`
- **Started / updated:** 2026-12-02 / 2026-12-02
- **Due:**
- **Docs:** none
- **Depends on:** Ext-ui-activity-stats
- **Touches:** `packages/ui/src/views/overview.tsx`
- **Sprint:** S1

## Goal
The four lists under the Overview charts (Overdue, Not updated, Claimed, Recently updated) are hard to read: uneven heights (Claimed shows 25+ rows), cramped rows, no hierarchy. Make them uniform cards: header with a count, a few rows by default, clear row separation, "Show all" for the rest.

## Gates
- [ ] G1 scope  - [ ] G2 static  - [ ] G3 tests (existing)  - [ ] G4 run it (browser)
- [ ] G8 PR message  - [ ] G11 changelog

## Done when
- [ ] Lists are scannable and the same height in a row
- [ ] Root `CHANGELOG.md` entry added
- [ ] Worktree and branch removed after merge
