# Ext-sprint-complete

- **ID:** T-0096
- **Repo:** GITASK
- **Owner:** SNLRLONG
- **Tier:** T2 · new dialog and messages that move many files at once (auto picker, see `PIPELINE.md`)
- **Claimed by:** none
- **Worktree:** `GITASK/GITASK-sprint-complete/` · **Branch:** `feat/sprint-complete`
- **Started / updated:** 2026-11-28 / 2026-11-28
- **Docs:** `Tasks/_plans/Ext-scrum-sprints.md`
- **Depends on:** Ext-sprint-planning
- **Touches:** `packages/core/src/protocol.ts`, `packages/vscode/src/extension.ts`, `packages/cli/src/handler.ts`, `packages/ui/src/views/sprint.tsx`, new `packages/ui/src/components/complete-sprint-dialog.tsx`, tests, `Docs/architecture/ui.md`, `Docs/requirements/sprints.md`, new `packages/web/docs/sprints.md` (user guide), web sidebar

## Goal
Close a sprint from the board: see what is done, choose per unfinished task Backlog or Next sprint, confirm, and start planning the next sprint.

G6 applies: a single confirmed message moves many files.

## Gates (T2)
- [x] G1 scope  - [x] G2 static  - [x] G3 tests (new)  - [x] G4 run it
- [x] G5 code review  - [x] G6 security (only if input or auth handling changes)  - [x] G7 docs sync
- [ ] G8 PR message  - [ ] G9 human review (optional)  - [x] G11 changelog

G4: closed sprints both ways on `gitask serve` in Chrome, then planned the next one. Not checked in a real VS Code window. G5/G6 (fresh agent): no security findings; fixed live controls while completing, large sprints exceeding limits, a stuck dialog after a rejected request, and two guide claims. Dialog fixes were rechecked in Chrome but not reviewed again. Merged into `integration/sprints`.

## Done when
- [x] "Complete sprint" on the Sprint tab and the strip (active sprint only) opens the dialog; the host sends `sprintClosePlan` → `sprintClosePlanResult {plan, planHash}`
- [x] Dialog: summary tiles, unfinished tasks with an action select and "Apply to all", "Reset status to todo", warnings for claimed tasks and for creating the next sprint
- [x] `completeSprint {id, actions, resetStatus, planHash, confirmed: true}` refused without `confirmed`, with a stale hash or with unknown paths; success returns the summary, failure says nothing changed
- [x] Success screen offers "Plan next sprint" (Sprint tab scoped to the new or next sprint)
- [x] User guide `packages/web/docs/sprints.md`: turn on, plan, run, complete (backlog vs next)
- [ ] Checked in a real VS Code window and in `gitask serve`: close with tasks going both ways, then plan the next sprint
- [x] Root `CHANGELOG.md` entry added
- [ ] Worktree and branch removed after merge
