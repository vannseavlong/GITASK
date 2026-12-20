# Ops-agensi-skill-parallel-agents

- **ID:** none
- **Repo:** private skills repo (Open question 1; not this repo)
- **Owner:** SNLRLONG
- **Tier:** T1 · markdown that instructs agents to run git, no product code. Added G5 and G6 for T1: the skill is sold, and agents execute what it says
- **Claimed by:** none
- **Worktree:** create after Open question 1 is answered, in the private repo
- **Started / updated:** 2026-12-20 / 2026-12-20
- **Due:**
- **Docs:** `Tasks/_plans/Ops-agensi-paid-pack.md`
- **Depends on:** Open question 1 answered by the owner (private source location exists)
- **Touches:** `skills/parallel-agents/SKILL.md` and `skills/parallel-agents/references/*.md` in the private repo; nothing in this repo

## Goal
Write the `parallel-agents` skill described in the plan under "What `parallel-agents` must contain": several agents on one repo with one worktree per task, safe claiming, lanes, inbox notes, sub-agent briefing, a collision playbook and a worked example. Valid `SKILL.md` frontmatter: `name: parallel-agents` (matches the folder) and a one-to-three sentence `description` (what it does, then when to use it). The listing must say in plain words at least three things it does.

## Gates
- [ ] G1 scope: diff only touches the skill folder in the private repo
- Skipped G2, G3: markdown only; G4 covers it
- [ ] G4 run it: two fresh agents work at the same time in a temp git repo using only the installed skill: both try to claim the same task, two tasks touch the same file, one agent leaves a blocker note. Record what each agent did and every place it had to guess; fix the skill and re-run
- [ ] G5 code review: a fresh agent reads the skill cold, runs each command in a temp repo, lists ambiguities
- [ ] G6 security: no secrets, no network, no env reads, no scripts, none of the destructive command names (`reset --hard`, `stash`, `add -A`, `commit -a`), no links to other sites
- [ ] G8 commit message: one line, imperative, no attribution

## Done when
- [ ] The skill never depends on files from the GITASK repo and works for any repo with a `Tasks/` folder, or tells the agent to create one after asking
- [ ] It does not repeat `kanban-tasks`; it may say "use kanban-tasks for the task file mechanics" in plain words, without a link
- [ ] The zip builds and contains only `SKILL.md` and `references/`
- [ ] Review findings and test notes are recorded here

