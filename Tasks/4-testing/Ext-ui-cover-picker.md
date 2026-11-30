# Ext-ui-cover-picker

- **ID:** T-0111
- **Repo:** GITASK (packages/ui, packages/vscode)
- **Owner:** SNLRLONG
- **Tier:** T2 · shared dialog, new message in both hosts (auto picker, see `PIPELINE.md`)
- **Claimed by:** none (testing)
- **Worktree:** `GITASK/GITASK-ui-cover-picker/` · **Branch:** `feat/ui-cover-picker`
- **Started / updated:** 2026-11-30 / 2026-11-30
- **Due:**
- **Docs:** `Tasks/_plans/Ext-open-window-multi-project.md`, `Docs/architecture/ui.md`
- **Depends on:** Core-project-cover, CLI-multi-project-server
- **Touches:** `packages/ui/src/components/project-dialog.tsx`, `packages/ui/src/components/cover-picker.tsx` (new), `packages/ui/src/lib/cover.ts` (new, text-colour contrast), `packages/ui/src/host/*`, `packages/vscode/src/extension.ts` (`setCover` handling), `packages/vscode/test`
- **Sprint:** S1
- **Estimate:** 5

## Goal
New "Cover" section in the "Customize header" dialog (works in VS Code too): about 10 colour swatches plus custom hex, or an image drop (png/jpg/jpeg/webp), position top/center/bottom, live preview, automatic text colour with at least 4.5:1 contrast, "Use my colour on this machine" (multi mode only). Also opened from the Home card kebab. No cover: stable colour derived from the project id.

## Gates
- [x] G1 scope (also `host/*` `coverSrc`/`setLocalCover`, `logo-drop.tsx` made reusable, `project-header.tsx` auto-open)  - [x] G2 static  - [x] G3 tests (planCover, file and hex checks, reply parser; suite 677 pass)  - [x] G4 run it (headless Chrome on the mock page: dialog with Cover section. NOT clicked through: swatches, picture upload, local colour; VS Code not opened)
- [x] G5 code review (high; 3 important + 5 nits fixed)  - [x] G6 security (no finding 8+)  - [x] G7 docs sync (`ui.md`)
- [x] G8 commit lines  - [x] G11 changelog (at merge)

## Done when
- [x] Image shown only via `<img>` or CSS `background-image` from `/api/cover` (or the webview data URL), never inline
- [x] Both hosts validate through `validateMessage`; errors shown inline, dialog stays open on failure
- [x] Repo cover wins over the local override unless the user opts in
- [ ] VS Code and plain serve behaviour otherwise unchanged
- [ ] Root `CHANGELOG.md` entry added
- [ ] Worktree and branch removed after merge

## Notes
- VS Code has no `coverSrc`: a picture saved earlier shows no preview in the dialog there until replaced. A `readCover` message would fix it later.
