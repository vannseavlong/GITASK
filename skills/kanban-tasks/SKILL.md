---
name: kanban-tasks
description: Runs a Kanban board as a plain Tasks/ folder of Markdown files, where the folder a file sits in is its status and moving a task is one git mv and one small commit. Use it when asked to create, claim, move, list or finish a task, or to see what is in progress in a repo that has a Tasks/ folder (or should get one).
---

# Kanban tasks in a Tasks/ folder

The board is a folder. One Markdown file per task. The folder the file sits in is its status. Git is the history and the identity: no database, no accounts, no app needed.

## What this skill does
1. **Reads the board:** lists each status folder and what is in it, so you can say what is in progress or waiting.
2. **Creates a task:** copies the template into the right folder as one file with the fields filled in.
3. **Moves a task between statuses:** `git mv` to the next folder, update the date, commit only that file.
4. **Claims and releases a task,** so two agents never work on the same file.
5. **Closes a task:** checks the "Done when" boxes, moves it to done and leaves a clear commit.

## Layout

```
Tasks/
  1-backlog/  2-todo/  3-in-progress/  4-testing/  5-done/  6-deploy/   <- statuses, in order
  _inbox/  _plans/  _TEMPLATE.md                                         <- not statuses, ignore as columns
```

- Status folders start with a number so they sort in workflow order. Use the folders the repo already has; do not rename them.
- Folders that start with `_` are not statuses. `_TEMPLATE.md` is the copy source for new tasks.
- If `Tasks/` does not exist, create the six folders above with a `.gitkeep` in each and a `_TEMPLATE.md`, then tell the user what you created.

## Task file

File name: `<Prefix>-<short-name>.md`, for example `Web-login-page.md`. The prefix is the area (for example `Web`, `API`, `Ops`); use the prefixes already in the folder.

```markdown
# Web-login-page

- **Owner:** Sam
- **Claimed by:** none
- **Started / updated:** 2026-10-01 / 2026-10-17
- **Depends on:** none
- **Touches:** src/login/, docs/auth.md

## Goal
One or two lines on what this delivers.

## Done when
- [ ] The check that proves it works
- [ ] Docs updated
```

- The first `# ` line is the title and matches the file name.
- Lines of the form `- **Key:** value` above the first `##` are the fields. Keep them there.
- `Touches` lists the paths the task will change. It is how you spot two tasks that would collide.
- Optional `## Sub-tasks` section: one checkbox per line, `- [ ] text`.

## Do this

**See the board**
```bash
for d in Tasks/[0-9]*/; do echo "== $d"; ls "$d"; done
```

**Create a task:** copy `Tasks/_TEMPLATE.md` to the right folder (usually `2-todo/` when it is decided, `1-backlog/` when it is only an idea), fill in the title, Owner, dates and Goal. Commit that file only.

**Move a task**
```bash
git mv Tasks/2-todo/Web-login-page.md Tasks/3-in-progress/Web-login-page.md
# edit the file: set the second date in "Started / updated" to today
git add Tasks/3-in-progress/Web-login-page.md
git commit -m "task(Web-login-page): todo → in-progress" -- Tasks/2-todo/Web-login-page.md Tasks/3-in-progress/Web-login-page.md
```
The paths after `--` are the pathspec. Give **both the old and the new path**: that commits the move as one rename and leaves anything else that is staged untouched. With only the new path, the old file's deletion stays staged and uncommitted.

**Claim a task:** before touching it, read `Claimed by`. If it names someone, stop and ask. If `none`, write your name and the date, then commit that file. Set it back to `none` when you finish or stop.

**Close a task:** tick the "Done when" boxes only for checks you actually ran, move the file to `5-done/`, commit. Move to `6-deploy/` only when the change is live.

## Rules
- **Never `git add -A`, `git commit -a`, `git stash` or `git reset --hard`** when moving tasks. Stage and commit the specific file path so you never sweep up someone else's work.
- **One task, one claimant.** Never edit a task that is claimed by someone else.
- **One commit per move.** Message form: `task(<name>): <from> → <to>`. One line, imperative, no body.
- **The folder is the truth.** Do not add a `Status:` field; if the folder and a field disagree, the folder wins.
- **Do not invent folders or fields** the repo does not already use. Ask first if the user wants a new status.
- Do not edit another task's file to "help". Leave a short note in `Tasks/_inbox/<other-task>/` instead.

## When it does not fit
- A big or vague feature should be broken into several task files first: one task is about one to two days of work and one reviewable change.
- If the repo has its own rules for tasks (for example an `AGENTS.md`), follow those and use this skill only for the mechanics above.
