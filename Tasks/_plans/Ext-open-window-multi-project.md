# Open in its own window, many projects

Updated: 2026-11-29 · Source: owner request (design mockup: https://claude.ai/artifact/JjdJ7kjgWeGN1kRQSGkptd).

## Goal
Run GITASK as its own app-style window outside VS Code. `gitask open [dir]` from any terminal (and a VS Code command) opens it. One background server serves many projects; a Home page summarises all of them (Planner style); the board gets a project switcher; each project can have a cover (colour or banner image). No Electron: reuse `gitask serve`, the handler, the UI, the logo pipeline and the security model.

## Flow (exists / change / new)
| Step | State |
|---|---|
| `gitask serve`: one dir, one token in memory, one `createHandler`, one watcher | **exists**, must behave exactly as today when run plainly |
| `openBrowser(url)` via `open`/`xdg-open`/`start`, URL carries a one-time `?code=` only | **exists** (`open.ts`), extended with app-window launch |
| Server state on disk | **new**: `~/.gitask/server.json` (0600), `projects.json` |
| `createHandler({dir})` per project, lazy Map, per-project queue | **new** (handler itself is reused unchanged) |
| Endpoints take `project=<id>` | **new**; absent = the single project in plain `serve` |
| `/api/home`, `/api/projects/*`, `/api/cover`, `/api/events?scope=home` | **new** |
| `projectSummary` in core | **new** (reuses the done rule of `report.ts`) |
| `project.cover` in `Tasks/gitask.json` + `setCover` message | **new** (reuses the logo pipeline) |
| UI: Home, switcher, Manage projects, cover section | **new**, only in multi-project mode (cover section also in VS Code) |
| VS Code command "GITASK: Open in New Window" | **new** |

## Screens and states (from the brief and the mockup)
- **Home** (multi-project only): left nav (Home, My tasks + count, projects list, Add project); greeting + totals line + "Search all projects"; four stat tiles (Open, Due this week, Late, Done this week); project card grid (cover banner, logo or initial, name, path, stacked status bar with aria-label, open/late/done, avatars, last activity, kebab: Open, Change cover, Rename, Remove from list); "My tasks across projects" table (ID, Task, Project, Status, Due; filters Due soon / All; overdue red). States: loading, no projects (empty + Add project), missing project (badge, greyed, not clickable), no `me` match, narrow width (nav stacks, table scrolls sideways).
- **Board header** (multi-project): Home button, project switcher (cover/thumb, name, path, open count, missing badge), "Manage projects" dialog (list, rename, reorder, remove, add by typed path with inline error).
- **Customize header → Cover section**: colour swatches (about 10) + custom hex, or image drop (png/jpg/jpeg/webp), position top/center/bottom, live preview, "Use my colour on this machine".
- **VS Code / plain serve:** no Home, no switcher, unchanged; only the Cover section is new.

## Data and API
- `~/.gitask/` (`GITASK_HOME` env overrides it, so tests never touch the real home; Windows `%USERPROFILE%\.gitask`): `server.json` `{pid, port, token, version, startedAt}` 0600 (folder 0700, atomic write via temp + rename); `projects.json` `[{id, name, root, tasksDir, addedAt, order, cover?}]` (atomic write; reads tolerate a broken file).
- Project id: first 10 hex of sha256 of the real root + tasksDir. Stable, no path in URLs.
- Health: `GET /api/health` (token) → `{ok, version, pid}`. Reuse of `server.json` only after a passing check and matching pid alive and version; else delete and start fresh.
- `POST /api/projects/add {path}` (token): same validator as `gitask open` (resolve, `repoRoot`, Tasks dir exists, no silent creation). Also used by the UI "Add by path" (typed text only; no browse endpoint). `POST /api/projects/{remove,rename,reorder}`. `GET /api/projects` list.
- `project=<id>` on `/api/board`, `/api/message`, `/api/taskBody`, `/api/logo`, `/api/cover`, `/api/events`; unknown id → `404`; `createHandler({dir})` per project in a Map, lazily; messages serialised per project.
- Watchers: only Tasks dirs with an open SSE client; closed with the last client. `/api/events?scope=home` watches all projects while open, debounced, pushes summaries.
- `GET /api/home` → `{projects: Summary | {id, missing:true}[], totals}`; one broken project never fails the response.
- Cover: `project.cover` = `{type:"color", value:"#rrggbb"}` or `{type:"image", path:"cover-<16hex>.<ext>", position}`; upload header `X-Gitask-Upload: cover`, 1 MiB cap, `/api/cover?project=` with the `readLogoBytes` realpath/inode check. Local override: `projects.json` `cover:{type:"color"}` only; repo cover wins unless the user picks "Use my colour on this machine".
- Idle exit: `--idle-exit <min>`, default off for `serve`, on for the server `open` starts (default 30 min; recommendation).

## Gaps and decisions
1. **"Done" definition.** Brief says "last column or what report.ts treats as done; don't invent a second one". `report.ts` hard-codes `DONE_COLUMN = /^[56]-(done|deploy)$/` (line 103) and does not use "last column". Decision: export that rule from `report.ts`/core and reuse it as is; `projectSummary` counts a column as done by it. A board with custom folder names would have no done column; fallback: also honour `sprint.doneColumns` when configured. No third rule.
2. **Add endpoint: CLI-only vs UI "add by typed path".** The brief says both. Decision: one endpoint, one validator, token required; the CLI and the UI (which holds the token after the code exchange) both use it. The UI only ever sends text the user typed; nothing lists directories.
3. **Is the board's `?code=` flow the same?** Yes. The app window URL carries `?code=` only; server.json holds the token, file mode 0600. The browser profile under `~/.gitask/browser` is separate, so the window keeps its own sessionStorage token.
4. **Local-only cover override** lives in `projects.json`, keyed by project, colour only (no images, nothing outside the repo is read).
5. **"Done this week"** window: Monday to Sunday of the week containing `today` (ISO); done date from git move commit with `updated` fallback, same as `report.ts` (reuse `gitDoneDate`). Late = due before `today` and not done; due this week = due from `today` to Sunday inclusive.
6. **`me`:** `git config user.name` in the project root matched with `people.ts` (`personId`/name/login); UI "Me" picker in localStorage overrides. Summaries carry person ids and initials only, never emails.
7. **Missing project:** root or Tasks dir gone → `{id, missing:true}`; never throws; the handler Map entry is dropped.
8. **Existing `gitask serve` stays unchanged.** Multi-project mode is a separate server mode (`startServer({projects})` or a `multi` option); the page root carries `data-mode="multi"`; the UI hides Home and switcher without it.
9. **Windows/Linux not testable here.** Browser detection is a pure function with injected fakes; real browsers are never launched in CI. Windows registry lookups are only unit-tested through the fake.
10. **Mockup:** the artifact is a Design canvas (Home, Main, Manage, Launch artboards); layout follows the brief's description. Match layout, not code.
11. **Screenshots** for the web docs need a running window; taken at the end with the mock host.

## Open questions (recommendation first; planning does not wait)
1. Default idle-exit for `open`: **30 min** (recommend) vs never.
2. Port for the background server: **`--port` or 4173, else a free port; the port is stored in server.json** (recommend), so the window URL is not stable across restarts.
3. Version: ship as **0.8.0** (new feature). Release task cut separately.

## Task breakdown
| Task | Repo | Depends on | Tier | Size |
|---|---|---|---|---|
| Core-project-summary (T-0105) | core | none | T2 | 1d |
| Core-project-cover (T-0106) | core | none | T3 | 1.5d |
| CLI-multi-project-server (T-0107) | cli | Core-project-summary, Core-project-cover | T3 | 2d |
| CLI-open-command (T-0108) | cli | CLI-multi-project-server | T3 | 1.5d |
| Ext-ui-project-switcher (T-0109) | ui | CLI-multi-project-server | T2 | 1.5d |
| Ext-ui-home (T-0110) | ui | CLI-multi-project-server, Core-project-summary, Ext-ui-project-switcher | T2 | 2d |
| Ext-ui-cover-picker (T-0111) | ui + vscode | Core-project-cover, CLI-multi-project-server | T2 | 1.5d |
| Ext-vscode-open-window (T-0112) | vscode | CLI-open-command | T2 | 0.5d |
| Ops-docs-open (T-0113) | docs + web | all above | T0 | 1d |

## Parallel groups
- **Wave 1 (parallel):** Core-project-summary, Core-project-cover (different files; both export from `index.ts`, rebase the later one).
- **Wave 2:** CLI-multi-project-server.
- **Wave 3 (parallel after the server):** CLI-open-command, Ext-ui-project-switcher, Ext-ui-cover-picker. Overlap: switcher and cover-picker both touch `http-host.ts` and `project-dialog.tsx`/`project-header.tsx`; land switcher first.
- **Wave 4:** Ext-ui-home, Ext-vscode-open-window.
- **Wave 5:** Ops-docs-open.

You asked to work one task at a time, so execution is sequential in dependency order: summary, cover, server, open, switcher, home, cover-picker, vscode, docs.

## Out of scope
Electron or any native shell; directory browsing; syncing `projects.json` across machines; Home for the VS Code webview; remote or non-loopback multi-project serving; editing the cover from the Home grid beyond opening the same dialog.
