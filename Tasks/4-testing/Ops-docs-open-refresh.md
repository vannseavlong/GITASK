# Ops-docs-open-refresh

- **ID:** none
- **Repo:** GITASK (packages/web, Docs, README)
- **Owner:** SNLRLONG
- **Tier:** T0 · docs, screenshots and a changelog entry only (auto picker, see `PIPELINE.md`)
- **Claimed by:** none
- **Worktree:** `GITASK/GITASK-docs-open-refresh/` · **Branch:** `docs/open-refresh`
- **Started / updated:** 2026-12-02 / 2026-12-02
- **Due:**
- **Docs:** `packages/web/docs/open-and-home.md`
- **Depends on:** Ext-ui-sprint-style (all UI polish tasks, on `integration/open-window`)
- **Touches:** `packages/web/docs/` (cli, intro, getting-started, faq, views, open-and-home), `packages/web/static/img/` (screenshots), `Docs/architecture/ui.md` (links only), `CHANGELOG.md`

## Goal
Make the website tell people the feature exists and how to use it: link `gitask open` from the CLI reference, intro, getting started and FAQ; update the open-and-home page for the app shell, search, My tasks and detail status change; retake the Overview, Detail and Sprint screenshots and add Home shots; run the SEO checklist.

## Gates
- [x] G1 scope  - [x] G7 docs sync  - [x] G8 PR message  - [x] G11 changelog
- Skipped G2 to G6: docs and images only.

## Done when
- [x] Every command shown was run against the built CLI
- [x] Screenshots come from the real UI (light and dark), with alt text
- [x] Docusaurus build has no broken links
- [x] `seo-checklist` passes for the changed pages
- [x] Root `CHANGELOG.md` entry added
- [ ] Worktree and branch removed after merge
