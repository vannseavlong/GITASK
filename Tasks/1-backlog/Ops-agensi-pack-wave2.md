# Ops-agensi-pack-wave2

- **ID:** none
- **Repo:** private skills repo
- **Owner:** SNLRLONG
- **Tier:** T1 for each skill · markdown that instructs agents to run git (see `Ops-agensi-skill-parallel-agents`)
- **Claimed by:** none
- **Started / updated:** 2026-12-20 / 2026-12-20
- **Docs:** `Tasks/_plans/Ops-agensi-paid-pack.md`
- **Depends on:** `Ops-agensi-list-parallel-agents` live for about 14 days, then the owner's go-ahead

## Start when
The first paid skill shows real uses, or the owner decides to continue anyway. If it shows none, do not build these; improve the first skill or stop.

## Skills
1. **`task-planner` (standalone).** Turns a feature idea or design into a plan and scoped task files with `Touches`, dependencies and a tier. Source for the method: our public `.claude/skills/task-planner`, made repo-independent and richer (worked example, gap-finding checklist, split rules). Must not be a copy of the public one.
2. **`delivery-gates`.** Picks a risk tier (T0 to T3) from signals and runs only the checks that tier needs; fresh-agent review rule; skipping needs a written reason. Source: `Tasks/PIPELINE.md`, generalised with a tier-signal checklist for non-GITASK projects.
3. **Bundle.** Once two or three skills are live, list them as a bundle at a price set from the research.

Each skill becomes its own task (author, then list) when this starts, using the same gates as `Ops-agensi-skill-parallel-agents`.

## Later ideas (only if wave 2 does well)
Weekly report from git history; docs-sync skill; logo, screenshots and a demo video for all listings; a version 1.1 of the free `kanban-tasks`.
