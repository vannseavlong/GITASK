---
title: Plan, run and close a sprint from your Tasks folder
description: Turn on sprints in GITASK, pick tasks from the backlog, track the sprint on every view, and close it, sending unfinished work to the backlog or the next sprint.
slug: /sprints
---

After this page you can plan a sprint, follow it on the board and close it. Everything stays in git as Markdown and JSON. There is no server.

:::info
Sprints are coming in the next release. They are not in 0.6.1.
:::

A **sprint** is a time box with a goal. The **backlog** here means tasks that are in no sprint and not done.

## 1. Turn sprints on

Add a `sprint` entry to `Tasks/gitask.json`. An empty one uses the defaults:

```json
{ "sprint": {} }
```

| Setting | Meaning | Default |
|---|---|---|
| `lengthDays` | Days in a sprint, 1 to 60 | `14` |
| `estimate` | `points`, `hours` or `none` | `points` |
| `doneColumns` | Status folders that count as done | `5-done`, `6-deploy` |
| `unfinished` | Where unfinished tasks go by default: `backlog` or `next` | `backlog` |
| `resetStatus` | Folder a carried-over task moves to, or `null` to keep its status | `2-todo` |

Without this entry nothing about sprints shows. The backlog choice at close needs a status folder named `backlog`, such as `1-backlog`.

## 2. Plan

1. Open the **Sprint** tab and choose **Plan a sprint** (or **New sprint**).
2. Give it a name, goal and capacity. All are optional.
3. Press **Add** on backlog tasks, or drag them to the sprint.
4. Type an estimate on each task. The bar warns when the total passes the capacity.

You can also create a task straight into a sprint with **+ New task**.

## 3. Start and run

1. Choose **Start sprint**. Empty dates are filled from today. Only one sprint can be active.
2. Work as usual: move tasks between statuses.
3. Use the **Sprint** switcher in the filter bar to show the active sprint, another sprint, the backlog or everything. The strip under it shows the goal, days left and progress.

## 4. Complete the sprint

1. Choose **Complete sprint** on the strip or the Sprint tab.
2. For each unfinished task pick **Backlog** or **Next sprint**, or use **Apply to all**.
3. Check the warnings (for example, a task someone has claimed), then confirm.

| Choice | What happens to the task |
|---|---|
| Backlog | The file moves to the backlog folder and leaves the sprint |
| Next sprint | It joins the next planned sprint after this one (created if there is none) and, unless you keep statuses, moves to `resetStatus` |

Done tasks do not move. GITASK writes the numbers into the sprint file, marks it closed and makes one commit. If anything fails, your files are put back; should that itself fail, the message tells you to check `git status`.

:::warning
Completing a sprint moves files and commits them for you. With auto-commit off, the files move but nothing is committed.
:::

Then choose **Plan next sprint**.

## From the command line

Here `Web-signup` is already in `5-done`.

```bash
gitask sprint new --name Launch --capacity 20
gitask sprint add Web-login-page
gitask sprint add Web-search
gitask sprint add Web-signup
gitask estimate Web-login-page 5
gitask estimate Web-search 3
gitask estimate Web-signup 2
gitask sprint start S1
gitask sprint list
```

```text
S1  active   Launch  2026-11-28 → 2026-12-11  1/3 tasks · 2/10 pts
```

Look before you close:

```bash
gitask sprint complete S1 --unfinished next --dry-run
```

```text
Complete S1: 1 done, 2 unfinished
  T-0001  Login page
      to S2  (2-todo, stays)
  T-0002  Search filters
      to S2  (3-in-progress → 2-todo)
warning: S2 will be created

Dry run: nothing was changed.
```

Replace `--dry-run` with `--yes` to apply it. For a very large sprint (hundreds of tasks all sent the non-default way), the board may refuse the request; the command line has no such limit. Every option is in the [CLI reference](./cli.md#sprints).

## Where it is stored

Each sprint is a file, `Tasks/_sprints/S1.md`, with room for your Review and Retro notes (edit it by hand). A task belongs to a sprint through a header line:

```markdown
- **Sprint:** S1
- **Estimate:** 5
```

Next: [filter and view your tasks](./views.md).
