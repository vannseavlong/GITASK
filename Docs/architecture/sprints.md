# Sprints

Sprints are plain files in the Tasks folder. They are on only when `Tasks/gitask.json` has a `sprint` block ([config.md](config.md#sprint)). Code: `packages/core/src/sprints.ts` (reading), `sprint-ops.ts` (every write). Callers: the CLI (`packages/cli/src/sprint-cmd.ts`) and both board hosts (`packages/vscode/src/sprint-host.ts`).

## Sprint file: `Tasks/_sprints/S<n>.md`

```markdown
# Sprint 7
- **ID:** S7
- **State:** active
- **Start:** 2026-11-16
- **End:** 2026-11-29
- **Goal:** Ship sprint planning
- **Capacity:** 30

## Review
## Retro
## Summary
```

The header uses the task syntax (`parseHeader` in `parse.ts`). The id is the file name (`S` plus a number without leading zero); the `ID` line is for people and is not read.

| Line | Rule | When missing or bad |
|---|---|---|
| `# title` | sprint name, max 80 characters | `Sprint <n>` |
| `State` | `planned` `active` `closed` | `planned` |
| `Start`, `End` | real `YYYY-MM-DD` dates | dropped |
| `Goal` | one line, max 200 characters | dropped |
| `Capacity` | number >= 0, under 1,000,000, max 2 decimals | dropped |

`readSprints` reads regular files only, never a symlinked file or `_sprints` folder, and skips files over 512 KiB; what it skips is listed in `skipped`, so a writer must not reuse that id. `_` folders are never columns.

## Task headers

| Line | Rule |
|---|---|
| `- **Sprint:** S7` | one sprint id; no line means backlog. Not checked against the sprint files |
| `- **Estimate:** 3` | number >= 0, under 1,000,000, max 2 decimals |

A bad value is ignored and left in the file. `sprint` and `estimate` are reserved, so a [custom field](config.md#fields) cannot use them; `#sprint:x` and `#estimate:x` already written on sub-tasks are still read as tokens.

## Board payload

`Board.sprints` is `{ config, list, active?, warnings? }`, absent when sprints are off. `list` is ordered by sprint number. `warnings` reports: several files saying `active` (the lowest number wins), skipped sprint files, and no done column.

## Writing

All writes throw when sprints are off. Commits are by pathspec, never `git add -A`; `{ commit: false }` writes without committing.

| Call | Rule |
|---|---|
| `createSprint(dir, input)` | id = one above every `S<n>.md` name on disk; `planned`; a given `start` without `end` gets `start + lengthDays - 1`; without `start` both stay empty |
| `updateSprint(dir, id, patch)` | `null` clears a value; a closed sprint is refused |
| `startSprint(dir, id)` | `planned` only, and no other sprint active; empty `Start`/`End` are filled from today |
| `setTaskSprint(task, id \| null)` | the sprint must exist and not be closed; `null` removes the header line and any frontmatter key. The file does not move |
| `setEstimate(task, n \| null)` | sets or removes `Estimate` |

Every write is all-or-nothing: on a failure, file bytes and git index entries are put back. A write that would commit is refused while a merge, cherry-pick or revert is open. A change that matches HEAD again succeeds with `committed: false`. Task writes accept only a task on the board. Core does not queue concurrent writes; a host runs them one at a time (`serialQueue`).

`createSprint`, `startSprint` and the close are refused while `_sprints` is not a real folder or holds a sprint that cannot be read. A new or edited sprint file is committed when it is tracked, or `gitask.json` is and the file is not ignored; a task file only when it is tracked. Commit subjects: `sprint(S7): start`, `task(<file id>): add to S7`.

## Closing a sprint

`planSprintClose(board, id, actions?, resetStatus?)` is pure and works on the active sprint only. Tasks of the sprint in a `doneColumns` folder are `done` and are never moved or edited; every other one is an item with an action (`actions[task.path]`, else `sprint.unfinished`):

| Action | Effect |
|---|---|
| `backlog` | file moves to the folder labelled `backlog`; `Sprint` is removed |
| `next` | `Sprint` is set to the next sprint; the file moves to `resetStatus` unless that is `null` |

The next sprint is the lowest-numbered `planned` sprint after this one, else a new one with the next free id. The plan lists `problems` (no backlog folder, a file name already in the target folder, ignoring case), `warnings` (claimed tasks, a sprint to be created) and a `planHash`.

`applySprintClose(dir, request, planHash)` takes the sprint id, actions and reset status (a plan object fits), plans again from disk and refuses a different hash. It checks every file before the first write, then moves and edits, writes `## Summary` and `State: closed`, and makes one commit (`sprint(S7): complete, 8 done, 3 to backlog, 1 to S8`). Untracked tasks move but stay untracked. If any step fails, including a commit hook, everything is put back. Apply can still refuse a plan with no `problems` (an unreadable sprint file, a header it cannot rewrite).
