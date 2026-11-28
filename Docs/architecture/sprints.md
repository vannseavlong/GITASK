# Sprints

Sprints are plain files in the Tasks folder. They are on only when `Tasks/gitask.json` has a `sprint` block ([config.md](config.md#sprint)). Code: `packages/core/src/sprints.ts`. Reading only so far; nothing writes sprint files or the task headers below.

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
