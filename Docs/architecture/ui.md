# UI package (`packages/ui`)

React + TypeScript + Vite + Tailwind + shadcn (Radix) UI. One UI, two transports. Layout and commands: `CLAUDE.md`. Plan: `Tasks/_plans/Ext-people-export-ui.md`.

## Layers

| Layer | Where | Rule |
|---|---|---|
| Host | `packages/ui/src/host/` | The only code that knows how messages travel. `Host` = `getBoard`, `send`, `onBoard`, `onMessage`, `loadState`, `saveState`. |
| Shell | `src/shell/` | Tabs, text filter, date-range picker, status chips, remembered state. Pure logic is in `src/shell/logic.ts`. |
| Views | `src/views/` | One entry per tab in `views/registry.tsx` (`id`, `label`, `component`) in the default order Overview, Board, List, Timeline (the view opened when nothing is saved is `defaultView` from [config.md](config.md#defaultview), else Overview). In VS Code, `GITASK: Show Overview/Board/List/Timeline/Sprint` (`packages/vscode/src/view-commands.ts`, chord `Ctrl+Alt+G` then `O`/`B`/`L`/`T`/`S`) open the panel on that view; on an already open panel the host sends `showView { id }` and the shell switches tab like a click (a hidden panel gets it after its next `ready`). A view gets the filtered `board`, the `full` board, the `host`, the remembered `ui` state with `update(patch)`, and `openTask(path)`. |
| Tab order | `src/shell/view-tabs.tsx`, `src/lib/view-order.ts` | Tabs reorder by native HTML5 drag (drop marker on the tab edge, no dependency) or Alt+Left/Right on a focused tab; "Reset tab order" appears once the order differs from the default. The order is `UiState.viewOrder` (view ids), saved through `saveState` like the rest of the UI state, so it lives in webview state in VS Code and in localStorage in `gitask serve`. It is only a preference: `resolveOrder` drops unknown or duplicate ids and appends missing ones, so every view renders once. Ids stay validated by `VIEW_IDS`; the saved default order is stored as absent. Pure logic is tested in `packages/vscode/test/view-order.test.ts`. |
| Project header | `src/shell/project-header.tsx`, `src/lib/project-header.ts` | Above the tabs on every view; renders nothing without `board.project`. Title and subtitle are React text. `project.layout` maps to classes in `headerClasses` (align, size, logo position; text wraps at narrow width, tested in `packages/vscode/test/project-header.test.ts`). The logo is an `<img>` only (an SVG shown this way runs no script). Its `src` comes from `host.logoSrc`; a missing, rejected or failing logo drops out and the text stays, with no broken-image icon. See "Project logo" below. |
| Customize header | `src/components/project-dialog.tsx`, `src/components/logo-drop.tsx`, `src/lib/logo-file.ts` | Opened from the kebab menu in the project header corner ("Customize header"); without a project the header shows only a quiet "Add project header" action. Edits title, subtitle, alignment, size, logo position and the logo. The logo area (`LogoDrop`) is a drop zone driven by a button over a visually hidden file input (Enter or Space opens the picker; dragging a file over it highlights it): idle, drag-over, selected (checkerboard thumbnail, name, size, Replace, Remove) and error (an `aria-live` line in the area). The file is checked in the page (`logoFileProblem`) and read as base64. The live preview is the same `HeaderView` as the real header. Save sends one `setProject` message with only the fields that differ from the saved project (`lib/project-diff.ts`; no change means nothing is sent and the dialog just closes), then waits: the host answers `projectSaved { ok, error? }` (a plain `error` also counts). The dialog closes on success and, on failure, stays open with the draft and shows the error. Rules: [config.md](config.md). Reset layout restores the layout defaults (only differing keys are sent). The header fetches the logo again after a save, when `project.logo.path` or `version` changes, and after a board update when the last fetch failed. |
| Task detail | `src/detail/` | Side panel (Radix Dialog: focus trap, Esc, focus returns) opened by `openTask` from any view. Asks the host for `readTask`, renders the `taskBody` text with `react-markdown` + `remark-gfm` (raw HTML skipped, only http(s) links, images shown as alt text). Checkboxes map to sub-tasks by file line and send `toggleSubtask`. Shows fields, progress, depends-on chips, Open file and Delete. After a task is created the host sends `taskCreated { path }` (VS Code `newTask`, `gitask serve` reply to `new`; never on failure); the shell remembers the path and opens the panel once the board holds that task (`detail/pending-open.ts`). |
| Components | `src/components/ui/` | shadcn components as source (Button, Dialog, Popover, Command, Calendar, date-range picker, Tabs, Badge, Avatar, Select, Tooltip, Input, Table, Progress). |

Hosts: `VsCodeHost` (postMessage, the protocol in `packages/vscode/src/protocol.ts`, unchanged), `HttpHost` (stub; `gitask serve` fills it in), `MockHost` (fixture board, only in dev and `--mode mock` builds, removed from the production bundle).

## Shared logic

The UI does not copy the tested logic. `status-visibility.ts` is imported as is. `filter-logic.ts` is a JS string (tested by evaluating it); the webview CSP forbids `eval`, so `vite.config.ts` emits the same string as an ES module (`virtual:gitask-filter-logic`). `list-logic.ts` is also a JS string and is emitted the same way (`virtual:gitask-list-logic`). `timeline-logic.ts` (`timelineLogic()`) and `overview-logic.ts` (`computeOverview`) are plain functions and are imported directly. All three stay in `packages/vscode/src/views/` with their tests.

`renderRowExpansion` in `views/list.tsx` and the chevron column are the slot where a List row expands into sub-task rows.

People: `packages/vscode/src/people-filter.ts` (pure, tested; owner-to-person matching, `filterPeople`, `initials`) is imported as is; host handlers for `setOwner`/`addPerson` are in `packages/vscode/src/owner.ts`; components are `components/assignee-avatar.tsx`, `components/assignee-picker.tsx` and `shell/people-filter.tsx`.

Sprint scope (see [sprints.md](sprints.md)): pure logic in `packages/vscode/src/sprint-scope.ts`. `derive()` applies it first, after the status chips; the choice is `UiState.sprintScope` (a viewing preference). `shell/sprint-switcher.tsx` and `shell/sprint-strip.tsx` render nothing when `Board.sprints` is absent, as do the badges (`components/sprint-badges.tsx`). `?sprint=1` on the mock page turns sprints on. The Sprint tab (`views/sprint.tsx`, `components/sprint-dialog.tsx`) gets `unscoped` (every filter but the sprint) and is listed only when `Board.sprints` exists. Its messages (`createSprint`, `updateSprint`, `startSprint`, `setTaskSprint`, `setEstimate`, and `sprint` on `new`) are checked in `validateMessage` and applied for both hosts by `packages/vscode/src/sprint-host.ts` through their write queue; create, edit and start answer `sprintSaved`. Closing (`components/complete-sprint-dialog.tsx`, opened for one sprint id): `sprintClosePlan {id, actions, resetStatus}` answers `sprintClosePlanResult {plan}` and drops choices for tasks no longer unfinished; `completeSprint` also needs `planHash` and `confirmed: true` (refused by `validateMessage` otherwise), is applied strictly and answers `sprintCompleted`. The dialog sends only choices that differ from `sprint.unfinished` (limits: 500 actions, and `gitask serve`'s 64 KiB body).

Configurable fields (see [config.md](config.md#fields)): `packages/core/src/field-filter.ts` has no imports besides types, so the UI imports it as is through the `@core-src` alias (`vite.config.ts`, `tsconfig.json`). `shell/logic.ts` `derive()` applies it after the people filter and before the text filter; the selection is `UiState.fields` (`{ key: ids }`, a viewing preference, never committed). `components/fields.tsx` holds `FieldFilters` (one filter button per field in the filter bar, drawn only when `Board.config.fields` exists), `FieldBadges` (card, list title, sub-task row) and `FieldPicker` (detail panel, sub-task row). The pickers send `setTaskField` / `setSubtaskField`; `validateMessage` checks the shape (key and ids are slugs, at most 30, no duplicates) and each host checks the key and ids against `gitask.json` through core before writing. `SubtaskRows` hides sub-tasks that do not match an active selection when another sub-task of the task does.

## Multi-project mode

`gitask open` serves the page with `data-mode="multi"` on `#root` ([serve.md](serve.md#multi-project-mode)); `createHost()` then builds `HttpHost` with `multi: true` and the host gets an optional `Host.multi` (`MultiHost` in `host/types.ts`). VS Code and plain `gitask serve` never set it, so they show no Home, no switcher and send the same requests as before (a test checks the paths).

- **Address:** `?project=<10 hex id>` is that project's board, `?view=home` (or no valid project) is Home (`parseRoute` in `lib/multi.ts`). The sign-in `?code=` is removed from the address after the exchange, but `project` and `view` stay (`keepQuery`), so a reload lands on the same page. Switching project or going Home loads the new address (`navigate`), so a page only ever has one project's board and event stream.
- **Requests:** every project-scoped request (`/api/board`, `/api/message`, `/api/report`, `/api/events`, `/api/logo`) carries `project=<id>` (`scoped`). Management calls (`/api/projects`, `/api/projects/add|rename|reorder|remove`, `/api/home`) are on `MultiHost`.
- **UI:** `shell/multi-bar.tsx` (Home button, project switcher with colour tile, name, path, open count and a "missing" badge, and "Manage projects") above the project header; `components/manage-projects-dialog.tsx` (rename, move up or down, remove with an inline "files are not deleted" confirm, add by a typed path with the server's reason shown inline; no folder browser). `home/home-page.tsx` is Home. A project without a cover colour gets a stable colour from its id (`lib/cover.ts`).
- **Home** (`home/`, `lib/home.ts`): left nav (Home, My tasks with its count, the projects, Add project), a greeting with the totals line, "Search all projects", four stat tiles (open, due this week, late, done this week), a responsive grid of project cards and "My tasks across projects". Data is `GET /api/home` plus the Home stream (`event: home`, re-sent when any project changes), which carries summaries only (ids and initials, never emails). A card has the cover banner (a colour, the id colour, or an image shown as a CSS background from `/api/cover`), the logo (an `<img>`) or the first letter, name, path, a stacked status bar in the column colours (`role="img"` with an `aria-label` listing the counts), open, late and done, up to four avatars and the last activity; the name is the card's one link, and the kebab has Open, Change cover, Rename and Remove from list. A missing project has a "missing" badge and is not a link. "My tasks" has Due soon (overdue or within 7 days) and All; overdue dates are red and say "(overdue)" to a screen reader; a row opens that task in its project (`?project=<id>&task=<path>`, used once). "Change cover" opens that board with "Customize header" open (`&customize=1`, used once). The "Me" picker (localStorage `gitask.me`) overrides the git user the server matches against `people`. The nav stacks above the content on narrow screens and the table scrolls sideways.
- **Mock page:** `?multi=1` (dev and `build:mock` only) fakes the shared server (`host/mock-multi.ts`).

## Project cover

The "Cover" section of Customize header (`components/cover-picker.tsx`, rules in `lib/cover-diff.ts`; stored form in [config.md](config.md#cover)) works in VS Code and in the browser: None, Colour (ten swatches from `lib/cover.ts` or a typed `#rrggbb`, checked before it is used) or Picture (png, jpg or webp, at most 1 MiB, chosen with the same drop area as the logo; position top, center or bottom). The preview above it is the banner: a colour with the project name in black or white, whichever passes 4.5:1 (`readableOn`), or the picture as a CSS background (a data URL for a file just picked, the host's `coverSrc` for the saved one). Save sends `setProject` (when the header changed), then `setCover`, one at a time, and keeps the draft with the host's reason on the first failure (`planCover` decides what differs from what is saved; a message the host refuses comes back as `error`). The browser host sends a cover upload with `X-Gitask-Upload: cover`. VS Code has no `coverSrc`, so a picture saved earlier shows no preview there until it is replaced.

In multi-project mode a colour can be kept on this machine only ("Use my colour on this machine only", `MultiHost.setLocalCover`, stored in `~/.gitask/projects.json`, see [serve.md](serve.md#multi-project-mode)); it wins over the repo's cover on Home until it is cleared, and picking a picture or None clears it.

## Webview and CSP

`packages/vscode/src/html.ts` (`uiHtml`) builds the page; `extension.ts` passes `asWebviewUri` links to `dist/ui/ui.js` and `ui.css`. CSP:

```
default-src 'none'; script-src 'nonce-N' ${cspSource}; style-src ${cspSource} 'nonce-N'; style-src-attr 'unsafe-inline';
```

- Scripts: this page's nonce plus the extension's own files. No inline script, no `eval`.
- `style-src-attr 'unsafe-inline'` covers style **attributes** only (Radix and React position elements with them). It does not allow `<style>` elements.
- Radix injects one `<style>` (scroll lock). It gets the page nonce: the page puts it in `data-nonce`, `main.tsx` sets `__webpack_nonce__`.
- Every webview message still goes through `validateMessage` in `extension.ts`. Tab ids in `views/registry.tsx` must equal `VIEW_IDS` in `packages/vscode/src/view-ids.ts` (a test checks this). The old string-built page and its command are gone.

## Project logo

The board payload carries only `project.logo.path`/`mime`, never bytes. One core helper, `readLogoBytes(dir)` (`packages/core/src/config.ts`), serves it: it takes no path, re-reads `Tasks/gitask.json`, re-runs `resolveLogo` (regular file, not a symlink, inside `Tasks/`, extension allow-list, 1 MiB cap), opens with `O_NOFOLLOW` and checks the size again, so a file swapped after the board loaded is not followed. Config rules: [config.md](config.md).

- **VS Code:** the webview sends `readLogo` (no fields); the extension answers `logo` with a `data:` URL from `readLogoBytes`/`logoDataUrl`. The Tasks folder is not added to `localResourceRoots`, so the webview can read nothing else from it. CSP gains `img-src ${cspSource} data:` and nothing remote.
- **`gitask serve`:** `GET /api/logo` (token in the header or, because `<img>` cannot send one, `?token=`; any other query is ignored). Fixed `Content-Type` from the allow-list, `nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`, 404 when there is no valid logo. The page CSP already has `img-src 'self' data:`.
- `Host.logoSrc(logo)` hides the difference from the UI.

## Add status

The board's "+ Add status" button opens `components/add-status-dialog.tsx` (name, optional `#rrggbb` colour, position). It sends `addColumn { name, after?, color? }` and waits for the host's `columnAdded { ok, column?, error? }`; on failure the dialog stays open and shows the message. Both hosts call one core function, `addColumn` (`packages/core/src/add-column.ts`), and `validateMessage` runs the same `validateStatusName` first, so the rules exist once:

- Name: ASCII letters, digits, spaces and hyphens, at most 40 characters; the folder is `<number>-<lower-case slug>`. Refused: empty, `..`, separators, a leading `_` or `.`, non-ASCII, reserved names (`con`, `nul`, `com1`, `gitkeep`, ...), and any name whose slug matches an existing status, ignoring case.
- Number: one past the highest existing number (so `7-review` after `6-deploy`; gaps are never filled). With `after`, the number right after that status, only if it is free, so no folder is renamed; if not, the dialog says so. Reordering existing statuses is done by renaming folders.
- Safety: the final path must be a direct child of `Tasks/`; the folder is created non-recursively and never overwrites.
- Commit: a `.gitkeep` is written (as in `initTasks`) and committed by pathspec as `status(<id>): add`, only inside a repo with `autoCommit` on. A colour goes through `setColumnColor`.

## Theme

`src/index.css` maps shadcn tokens to VS Code variables (`--background: var(--vscode-editor-background, ...)`). Light, dark and high contrast follow the VS Code theme; outside VS Code the fallbacks and `prefers-color-scheme` apply.

## Build

- `pnpm build` runs `vite build` in `packages/ui` from the extension's build script; output goes to `packages/vscode/dist/ui/` (`ui.js`, `ui.css`), which `.vscodeignore` keeps in the `.vsix`.
- `pnpm --filter gitask-ui build:mock` writes a standalone page with fixture data (`GITASK_UI_MOCK_OUT` sets the folder) to look at the UI in a browser; `pnpm --filter gitask-ui dev` serves it.
- Dependencies are pinned to exact versions, at least two weeks old when added.
