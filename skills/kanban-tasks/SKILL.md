---
name: kanban-tasks
description: Runs a Kanban board as a plain Tasks/ folder of Markdown files, where the folder a file sits in is its status and moving a task is one git mv and one small commit. Use it when asked to create, claim, move, list or finish a task, or to see what is in progress in a repo that has a Tasks/ folder (or should get one).
---

# Kanban tasks in a Tasks/ folder

The board is a folder. One Markdown file per task. The folder the file sits in is its status. Git is the history and the identity: no database, no accounts, no app needed.

## What this skill does
1. **Reads the board:** lists each status folder and what is in it, so you can say what is in progress or waiting.
2. **Creates a task:** writes one task file from the template into the right folder and commits it.
3. **Moves a task between statuses:** moves the file to the next folder, updates the date, commits only that move.
4. **Claims and releases a task,** so two agents never work on the same file.
5. **Closes a task:** checks the "Done when" boxes, moves it to done and leaves a clear commit.

## Layout

```
Tasks/
  1-backlog/  2-todo/  3-in-progress/  4-testing/  5-done/  6-deploy/   <- statuses, in order
  _inbox/  _plans/  _TEMPLATE.md                                         <- not statuses, ignore as columns
```

- Status folders start with a number so they sort in workflow order. Use the folders the repo already has; do not rename them.
- Folders that start with `_` are not statuses. `_TEMPLATE.md` is the copy source for new tasks; if it is missing, use the "Task file" block below as the template.
- If `Tasks/` does not exist, ask the user before creating it. If they agree, create the six status folders with a `.gitkeep` in each, plus `_TEMPLATE.md` (the "Task file" block below with the example values replaced by placeholders such as `<title>`). Commit them with `task(board): create Tasks folders and template` and tell the user what you created. Create `_inbox/` or `_plans/` only when you need them.

## Task file

File name: `<Prefix>-<short-name>.md`, for example `Web-login-page.md`. The prefix is the area (for example `Web`, `API`, `Ops`); use the prefixes already in the folder. Use letters, numbers and hyphens only, no spaces.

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
- For a name, use `git config user.name` or the name the user gave you. `Owner` and `Claimed by` are usually the same person.
- Fill `Goal` from the user's own words. Write a "Done when" check only if the user gave one or it follows directly from the goal; never invent checks.
- `Touches` lists the paths the task will change. It is how you spot two tasks that would collide. Write `none` if you do not know yet.
- Optional `## Sub-tasks` section: one checkbox per line, `- [ ] text`.

## Do this

**See the board** (skip this if `Tasks/` does not exist)
```bash
for d in Tasks/[0-9]*/; do echo "== $d"; ls "$d"; done
grep -H "Claimed by" Tasks/3-in-progress/*.md
```

**Create a task:** write the file into `2-todo/` when it is decided, `1-backlog/` when it is only an idea. A new file is not known to git yet, so add it first:
```bash
git add Tasks/2-todo/Web-login-page.md
git commit -m "task(Web-login-page): create in todo" -- Tasks/2-todo/Web-login-page.md
```

**Move a task** (the file is already committed)
```bash
git mv Tasks/2-todo/Web-login-page.md Tasks/3-in-progress/Web-login-page.md
# edit the file: set the second date in "Started / updated" to today (leave the first date alone)
git add Tasks/3-in-progress/Web-login-page.md
git commit -m "task(Web-login-page): todo to in-progress" -- Tasks/2-todo/Web-login-page.md Tasks/3-in-progress/Web-login-page.md
```
The paths after `--` are the pathspec. Give **both the old and the new path**: that commits the move as one rename and leaves anything else that is staged untouched. With only the new path, the old file's deletion stays staged and uncommitted.

If the file was never committed, `git mv` fails with "not under version control". In that case use `mv`, then `git add` the new path and commit only the new path. If a file already exists at the destination, stop and ask; never overwrite it. Quote any path that contains a space.

**Claim a task:** read `Claimed by` from the latest version of the file (fetch or pull first if the repo has a remote). If it names someone, stop and ask. If it says `none`, write your name and the date (for example `Sam, 2026-10-17`), commit that file straight away with `task(<name>): claim`, then read the file again to confirm your name is still there. Skip the fetch or pull if the repo has no remote. If you are asked to claim and move in one go, make two commits: the claim first, then the move. Set `Claimed by` back to `none` when you finish or stop, and commit that too (it can go in the commit that moves the task to done).
Because the commit command names the file path, committing a tracked file also picks up your edit to it; a separate `git add` is only needed for files git does not know yet.

**Close a task:** tick a "Done when" box only for a check you actually ran. If a check cannot be run, leave it unticked and tell the user. If boxes are left unticked, tell the user and ask whether to move the task to `5-done/` anyway or keep it in `4-testing/`. Then move the file, release the claim, and commit. Move it to `6-deploy/` only after the user confirms the change is live.

## Rules
- Stage and commit only the task file paths you changed. Never stage or commit the whole working tree, and never discard or set aside other people's uncommitted work to make a move easier.
- **One task, one claimant.** Never edit a task that is claimed by someone else.
- **One commit per move.** Message form: `task(<name>): <from> to <to>`, one line, no body.
- **The folder is the truth.** Do not add a `Status:` field; if the folder and a field disagree, the folder wins.
- **Do not invent folders or fields** the repo does not already use. Ask first if the user wants a new status.
- Do not edit another task's file to "help". Leave a short note in `Tasks/_inbox/<other-task>/` instead.

## When it does not fit
- A big or vague feature should be broken into several task files first: one task is about one to two days of work and one reviewable change.
- If the repo has its own rules for tasks (for example an `AGENTS.md`) and they conflict with this skill, follow the repo's rules and use this skill only for the mechanics above.
