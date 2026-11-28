# CLI-sprint

- **ID:** T-0094
- **Repo:** GITASK
- **Owner:** SNLRLONG
- **Tier:** T2 · new CLI commands over new core writes (auto picker, see `PIPELINE.md`)
- **Claimed by:** none
- **Worktree:** `GITASK/GITASK-cli-sprint/` · **Branch:** `feat/cli-sprint`
- **Started / updated:** 2026-11-28 / 2026-11-28
- **Docs:** `Tasks/_plans/Ext-scrum-sprints.md`
- **Depends on:** Core-sprint-ops
- **Touches:** `packages/cli/src/main.ts` (usage and dispatch), `packages/cli/src/commands.ts`, cli tests, `packages/cli/README.md`, `packages/web/docs/cli.md`

## Goal
Sprint commands for scripts, CI and agents.

## Gates (T2)
- [x] G1 scope  - [x] G2 static  - [x] G3 tests (new)  - [x] G4 run it
- [x] G5 code review  - [x] G6 security (only if input or auth handling changes)  - [x] G7 docs sync
- [ ] G8 PR message  - [ ] G9 human review (optional)  - [x] G11 changelog

G5/G6 (fresh agent): fixed lenient `board` options, control characters in the plan, a dry run that promised a refused close, repeated flags. Commands live in a new `sprint-cmd.ts`. Merged into `integration/sprints`.

## Done when
- [x] `gitask sprint list [--json]`, `sprint new [--name] [--goal] [--start] [--end] [--capacity]`, `sprint start <id>`
- [x] `gitask sprint add <task> [sprint]` (default: the active or newest planned sprint), `sprint remove <task>`, `gitask estimate <task> <n|none>`
- [x] `gitask sprint complete <id> [--unfinished backlog|next] [--keep-status] [--dry-run] --yes`: prints the plan; applies only with `--yes`
- [x] `gitask board --sprint <id|active|backlog>`
- [x] Non-zero exit on unknown sprint or task, invalid dates or numbers, sprints off; help text and docs updated
- [x] Root `CHANGELOG.md` entry added
- [ ] Worktree and branch removed after merge
