# Agensi paid skill pack

Updated: 2026-12-20 · Task before this one: `Tasks/4-testing/Ops-agensi-listing.md` (free `kanban-tasks`, live). Agensi terms are read from https://www.agensi.io/terms (sections 5 to 7); re-read before listing, they change.

## Goal
Sell a small set of agent skills on Agensi that go well beyond the free `kanban-tasks` skill, built from what GITASK already does well: running several agents on one repo without collisions, planning work into scoped tasks, and delivering by risk tier. Smallest first step: one paid skill live, then decide on the rest from real signals.

## Decisions (made from the sources; change them if you disagree)
- **Start with one skill, not three.** Build and list `parallel-agents` first. Its value is the least copyable and the most distinctive on Agensi (Agents & Orchestration has about 3,100 skills, mostly prompt tricks). `task-planner` and `delivery-gates` wait behind a checkpoint (below).
- **One listing per skill, bundle later.** Each skill is found by its own search terms and has its own scan and reviews. Bundling comes after at least two are live (Agensi offers bundles under "Grow it").
- **Markdown only, no scripts, in v1.** The scan looks for dangerous commands and a shell script invites a flag. Examples, templates and playbooks go in `references/`.
- **Never name destructive git commands** in the text (`reset --hard`, `stash`, `add -A`, `commit -a`); the free skill was reworded for this and the scan passed. Say "never stage the whole tree" and "never discard others' uncommitted work".
- **Paid source stays out of this public repo.** The free skill is public on purpose; the paid skills are not. See Open question 1.
- **A paid skill is not listed until payouts work.** Agensi requires a connected payout method before a paid skill can go live.

## Flow
| Step | State |
|---|---|
| Free `kanban-tasks` listing, upload form, 8-point scan, manual review | exists |
| Research similar skills and prices on Agensi; settle the price and listing structure | new |
| Owner connects payouts (Stripe where supported, otherwise Zoneless, USDC on Solana) and passes the identity check; confirm Cambodia works | new |
| Author `parallel-agents` in the private source (rules come from `Tasks/README.md` "Working in parallel", root `AGENTS.md`, `Tasks/PIPELINE.md`) | new |
| Test it with two fresh agents working at once in a temp repo | new |
| Fresh-agent review and security review | new |
| Zip, upload as paid, scan, manual review | new |
| Install from the live listing in a clean project and check it | new |
| Checkpoint: decide wave 2 and the bundle from real signals | new |

## What `parallel-agents` must contain
The free skill covers one agent and the task folder. This one covers several agents at once.
- One task, one worktree, one branch: how to create it, name it, and remove it (ask before removing one with uncommitted changes).
- Claiming a task safely, including the race (two agents read "none" at the same time) and how to recover.
- Staying in your lane: the task's `Touches` paths, shared files, re-reading before editing, never touching another agent's worktree.
- Talking between agents with one small note file each (`_inbox/`): note formats for heads-up, question, blocker, done.
- Briefing a sub-agent: what it gets (task file, worktree path, the lane rules) and what it must report.
- A collision playbook: two tasks touch the same file, a rebase conflict, a task that grows past its scope.
- A worked example with two agents from claim to merge.
- Files in the skill: `SKILL.md` plus `references/` (inbox-notes, briefing-template, collision-playbook, worked-example). No scripts.

## Gaps and conflicts
- **The repo is public and already contains our own `.claude/skills`.** Those are MIT-licensed, so anyone can copy them. The paid skill has to be materially richer (the list above), not a copy of what is public. The free `kanban-tasks` and the paid pack must not duplicate each other either.
- **Demand is unproven.** The free skill shows 0 uses on its profile. On page 1 of Agensi's Productivity category, 7 of 8 task-related skills were free and one was $5 (read 2026-12-20). Paid skills there are rare; assume small income.
- **Cambodia payout is unconfirmed.** Agensi said so by email on 2026-12-20. Under $5 a skill is credit-only, and the minimum payable balance is $3.50, held 14 days.
- **Terms that can hurt a seller:** the split can change on 30 days' notice; Agensi may add tools to a listing without our consent and we get no share of tool revenue; refunds within 30 days and chargebacks come out of our share; earnings lapse if payout setup is not finished within 12 months; listings may not link off Agensi; we cannot opt out of agent distribution.
- **Tasks are public if `main` is pushed.** Task files and this plan name prices and strategy once they are decided; keep decided prices out of git until the skill is live.

## Open questions (each with a recommendation)
1. **Where does the paid source live?** Recommend a separate private repo owned by the owner (for example `GITASK-skills-pro`), cloned beside this one, with its own licence (all rights reserved). Creating a repo is the owner's action. Until it exists, the authoring task cannot start.
2. **Price?** Not decided here, and kept out of git on purpose. Task `Ops-agensi-pack-research` compares prices and the owner decides. One fact to design around: on Agensi a skill under $5 is credit-only.
3. **Checkpoint rule for wave 2?** Recommend: build `task-planner` and `delivery-gates` only after `parallel-agents` has been live for about 14 days and shows real uses, or the owner decides to go ahead. Both are already written up in `Tasks/1-backlog/Ops-agensi-pack-wave2.md`.
4. **Who does the payout and identity step?** Only the owner can (accounts, identity documents, a wallet they control). The agent prepares a checklist. USDC transfers cannot be reversed, so the address must be checked twice.

## Task breakdown
| Task | Repo | Depends on | Tier | Size | Parallel group |
|---|---|---|---|---|---|
| `Ops-agensi-payout-test` | none (accounts) | none | T3 | 0.5 day, owner | A |
| `Ops-agensi-pack-research` | GITASK | none | T0 | 0.5 day | A |
| `Ops-agensi-skill-parallel-agents` | private repo (Q1) | Q1 answered | T1 | 1 to 2 days | A, after Q1 |
| `Ops-agensi-list-parallel-agents` | none (Agensi) | the three above | T3 | 0.5 day, owner | B |
| `Ops-agensi-pack-wave2` (backlog) | private repo | checkpoint | T1 each | 2 to 3 days | C |

Group A tasks touch different places and can run at the same time. Group B waits for A. Group C waits for the checkpoint.

## Out of scope
- Subscriptions, tools, an MCP server of our own, and anything that runs code on the buyer's machine.
- Selling the GITASK extension or CLI; they stay free and open.
- Logo, screenshots and a demo video for the listings (a later polish task).
- Changing the free `kanban-tasks` skill except to fix bugs.
