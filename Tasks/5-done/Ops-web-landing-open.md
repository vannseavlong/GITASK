# Ops-web-landing-open

- **ID:** none
- **Repo:** GITASK (packages/web)
- **Owner:** SNLRLONG
- **Tier:** T1 · landing page content and one component change, no logic (auto picker, see `PIPELINE.md`)
- **Claimed by:** none
- **Worktree:** `GITASK/GITASK-web-landing-open/` · **Branch:** `docs/landing-open`
- **Started / updated:** 2026-12-02 / 2026-12-02
- **Due:**
- **Docs:** `packages/web/docs/open-and-home.md`
- **Depends on:** Ops-docs-open-refresh
- **Touches:** `packages/web/src/landing/` (content.ts, components/WhatsNew.tsx, Views, CommandLine), `CHANGELOG.md`

## Goal
The landing page said nothing about `gitask open`: its "What's new" was 0.6.1 (custom fields). Make the new window, Home page, My tasks and search visible on the landing page, with the Home screenshot and `gitask open` in the command list, linking to the docs page.

## Gates
- [x] G1 scope  - [x] G2 static  - [x] G3 tests  - [x] G4 run it  - [x] G7 docs sync  - [x] G8 PR message  - [x] G11 changelog
- Skipped G5, G6: content only, no logic or input.

## Done when
- [x] Landing page shows the feature in What's new, Views and the command list
- [x] `pnpm --filter gitask-web build` exits 0 (checked by exit code), tests pass
- [x] Checked in a built preview, light and dark
- [x] Root `CHANGELOG.md` entry added
- [ ] Worktree and branch removed after merge
