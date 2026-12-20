# Ops-agensi-listing

- **Repo:** GITASK
- **Owner:** SNLRLONG
- **Tier:** T3 · publishes to an external marketplace (store release) and needs a payout and identity setup; the skill files themselves are markdown only
- **Claimed by:** none
- **Worktree:** `GITASK/GITASK-agensi-listing/` · **Branch:** `feat/agensi-listing`
- **Started / updated:** 2026-12-20 / 2026-12-20
- **Due:** none
- **Docs:** https://www.agensi.io/sell · https://www.agensi.io/terms (creator terms are sections 6 and 7)
- **Depends on:** none (Agensi replied 2026-12-20: a free listing needs no payout setup; Cambodia payout is unconfirmed and only matters for a later paid skill)
- **Touches:** new standalone skill folder (name to decide), `README.md` (link after it is live), root `CHANGELOG.md`

## Goal
List a free, standalone skill on Agensi.io that teaches any AI agent the `Tasks/` folder convention GITASK uses, as a second way to find GITASK. The skill source stays in this public repo; the Agensi listing is a zip copy of it.

## Context
- Agensi contacted us twice (23 Oct, then a nudge). It is a non-exclusive marketplace, free to list, creator keeps 70%. This is a listing, not a partnership.
- Payouts outside the Stripe countries go through Zoneless in USDC on Solana after an identity check. Cambodia is not named or excluded, so it must be confirmed before we rely on any income.
- First skill is free. Pricing of later skills is out of scope here.

## Plan
1. ~~Wait for the Agensi reply~~ Done: free listing needs no payout setup. Do not set up payouts until a paid skill exists.
2. ~~Search Agensi for existing kanban skills~~ Done: no kanban or Tasks-folder skill found on Productivity page 1; keyword search is not readable by fetch, so re-check by hand in the browser before upload.
3. **Write the first skill: Kanban-Tasks.** Standalone, with no GITASK-specific paths. Covers the folder-is-status layout, the task file format, `git mv` to change status, commit by pathspec. Plain-words list of at least three things it does (Agensi requires this). Valid SKILL.md frontmatter, per https://www.agensi.io/learn/skill-md-format.
4. **Candidates for later** (separate tasks, not in this one): parallel agents with git worktrees, standalone task-planner, risk-tier delivery gates, weekly report from git history.
5. **Install test:** load the skill into a clean agent and a clean repo and check it works without our files.
6. **Upload the zip** and wait for the automated scan and manual review (stated 24-48 hours).
7. **After it is live:** add "also on Agensi" to the README (our side may link out; the listing may not link off-platform), then check the first payout path.

## Rules from Agensi's terms to respect
- Listing text must not link off-platform (site, repo, Stripe, Gumroad) and must not set its own refund terms.
- No exclusivity, but we cannot opt out of Agensi's agent distribution once listed.
- Agensi may add tools to a listing; we can remove them. We get no share of tool revenue.
- Revenue split can change on 30 days' notice. Unclaimed earnings lapse after 12 months without payout setup.
- Updates go through review again; bump the repo version first, then upload.

## Gates (T3)
- [x] G1 scope: branch diff is only `skills/kanban-tasks/SKILL.md` (`git diff --stat main...feat/agensi-listing`)
- Skipped G2: no code, markdown skill files only
- Skipped G3: no code to test; the install test in G4 covers it
- [x] G4 run it: installed the zip in a clean repo; a fresh agent set up the board, created, claimed, moved and closed a task correctly. Its 13 notes were wording gaps, fixed in 5889db7 (wording only, commands unchanged)
- [x] G5 code review: fresh agent read the skill cold; 3 important and 6 minor findings fixed in d64c58e, commands re-run
- [x] G6 security: fresh agent found no secrets, network, env reads or obfuscation; scan-trigger command names removed. Agensi's own 8-point scan then passed on 2026-12-20
- [x] G7 docs sync: README links the skill and the Agensi listing; no behaviour or API doc changes
- [x] G8 PR message: branch commits are one-line conventional commits with no attribution; PR text to be written when the PR is opened
- [x] G9 human review: owner told the agent to merge and push on 2026-12-20
- [x] G10 release plan (approved by the owner's instruction to merge, 2026-12-20):
  - Uploaded: `kanban-tasks` v1.0 from `dist/kanban-tasks.zip`, free. Already live at https://www.agensi.io/skills/kanban-tasks (scan passed 2026-12-20).
  - Approver: owner. Agensi reviews every update again, so a new version means: bump in the repo, rebuild the zip, upload, wait for review.
  - Rollback: delete or unpublish the listing in Agensi Creator Studio, then remove the README line. Old buyers keep nothing: skills load through Agensi, so unpublishing stops new use.
  - Monitor: the dashboard for scan or review messages, and Agensi's email.
- [x] G11 changelog: entry added in 02a524b

## Done when
- [x] Skill source is committed in this repo and the zip matches it
- [x] Listing is live on Agensi and the install test passed
- [x] README links to the listing
- [x] Payout path: not needed for a free skill. Agensi says Cambodia is unconfirmed (Zoneless, USDC on Solana). Test it before any paid skill.
- [x] Root `CHANGELOG.md` entry added (`[Ops]`)
- [x] Worktree and branch removed after merge
