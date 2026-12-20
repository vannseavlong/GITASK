# Ops-agensi-list-parallel-agents

- **ID:** none
- **Repo:** none (Agensi account)
- **Owner:** SNLRLONG
- **Tier:** T3 · publishes a paid product on a marketplace (store release), payout and refund exposure
- **Claimed by:** none
- **Worktree:** none (the owner uploads; no repo changes except changelog and README)
- **Started / updated:** 2026-12-20 / 2026-12-20
- **Due:**
- **Docs:** `Tasks/_plans/Ops-agensi-paid-pack.md`
- **Depends on:** Ops-agensi-payout-test, Ops-agensi-pack-research, Ops-agensi-skill-parallel-agents (all done)
- **Touches:** Agensi Creator Studio; root `CHANGELOG.md`; `README.md` only if the owner wants a link

## Goal
Publish `parallel-agents` as a paid skill on Agensi at the price decided in the research task, then check it works from the live listing.

## Gates
- [ ] G1 scope
- Skipped G2, G3, G5: nothing new to build or review here; the skill passed its own gates
- [ ] G4 run it: install from the live listing in a clean project and run the two-agent test again
- [ ] G6 security: Agensi's scan result recorded; the listing text has no links and no promise the skill does not keep (refund exposure: they refund within 30 days if the page's promise is not met)
- [ ] G7 docs sync
- [ ] G8 PR message
- [ ] G9 human review: the owner approves the listing text and the price before pressing submit
- [ ] G10 release plan: what is uploaded and at what price, how to unpublish, how updates are re-reviewed, who watches refunds and messages
- [ ] G11 changelog

## Done when
- [ ] Listing is live, scan passed, price as decided
- [ ] Payout path confirmed by the payout task before submitting
- [ ] The checkpoint for wave 2 is written down with its date (about 14 days after going live)
- [ ] Root `CHANGELOG.md` entry added (`[Ops]`) without the price in it

