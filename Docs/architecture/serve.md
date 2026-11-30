# gitask serve

`gitask serve [--port 4173] [--host 127.0.0.1] [--dir Tasks] [--no-open] [--no-commit]` serves the React UI ([ui.md](ui.md)) in a browser. Code: `packages/cli/src/serve.ts` (http), `packages/cli/src/handler.ts` (messages), `packages/ui/src/host/http-host.ts` (browser side, same `Host` interface as VS Code).

`gitask serve --multi [--port <n>] [--idle-exit <minutes>]` is the shared server behind `gitask open`: one process for many projects ([Multi-project mode](#multi-project-mode)). Plain `gitask serve` is unchanged by it.

The UI bundle is inlined into `dist/gitask.js` by esbuild (`--loader:.js=text`), so `npx gitask serve` needs no other files. `pnpm build` builds `packages/ui` first.

## Security model

The server can write to the repo (move, delete, commit), so it is closed by default.

- **Bind:** `127.0.0.1` unless `--host` is passed. `--port 0` picks a free port; a busy port stops with a clear message.
- **Token:** 32 random bytes (hex), printed in the URL (`/?token=...`). Every `/api/*` request needs it, in header `X-Gitask-Token` (query `token` only for `/api/events` and `/api/logo`, since `EventSource` cannot set headers). Compared in constant time (hash then `timingSafeEqual`). The page removes it from the address bar and keeps it in `sessionStorage`.
- **Browser launch:** the URL printed for you carries the token, but the URL passed to `open`/`xdg-open` does not (argv is visible to every local user in `ps`). It carries `?code=<one-time>` instead; the page exchanges it with `POST /api/auth {code}` for the token. A code works once and expires after 60 s (`401` otherwise); the page then strips it from the address bar.
- **Limits:** at most 128 open connections (`server.maxConnections`), 20 concurrent SSE clients (`503` beyond), and a request body must arrive within 10 s (`408`, connection dropped).
- **Host and Origin:** `Host` must be the bound address (plus `localhost` for loopback); `Origin`, when sent, must be `http://<that address>`. Blocks DNS rebinding and other web pages. No CORS headers are sent, and `POST` needs `Content-Type: application/json`, so a cross-site page cannot even preflight.
- **Deletes:** the browser UI asks `deleteImpact`, shows the same in-app confirm dialog as VS Code (recoverable, loses local edits, permanent), and only then sends `deleteTask`/`deleteColumn` with `confirmed: true`. The server refuses a delete without it, and so does the VS Code extension through one shared rule (`unconfirmedDelete` in `packages/core/src/confirm.ts`). All messages are handled one at a time, and the first `ready` (sent when the page loads) backfills task IDs and contributors, like the extension.
- **Validation:** every message goes through `validateMessage` from `gitask-core` (`packages/core/src/protocol.ts`), the same function the VS Code extension uses; paths must be `<Tasks>/<existing column>/<file>.md`.
- **Body cap:** 64 KiB, then `413`. Malformed JSON is `400`. Only a `setProject` message sent with `X-Gitask-Upload: logo`, or a `setCover` message sent with `X-Gitask-Upload: cover`, may be larger, up to about 1.4 MiB (a logo or cover upload, see [config.md](config.md)); a declared `Content-Length` above the applicable cap is refused with `413` before the body is read, and a body above 64 KiB whose `type` is not `setProject` is refused with `413` before it reaches the handler (the type is only known after the body is parsed).
- **Static files:** a fixed map (`/`, `/ui.js`, `/ui.css`) served from memory, never from the file system, so there is no path to traverse. Strict CSP (`default-src 'none'`, nonce'd script and style, `connect-src 'self'`, `frame-ancestors 'none'`), `nosniff`, `no-referrer`, `no-store`.
- With a non-loopback `--host` (e.g. `0.0.0.0`) the token is the only protection on the network and traffic is plain HTTP: use only on trusted networks. `gitask serve` prints a `WARNING` line at startup in that case.

## Endpoints

| Method and path | Purpose |
|---|---|
| `GET /` , `/ui.js`, `/ui.css` | the app (no token; contains no data) |
| `POST /api/auth` | exchange a one-time `code` for the token (no token needed; `401` when spent, expired or wrong) |
| `GET /api/board` | the board JSON |
| `POST /api/message` | one `WebviewMessage`; answers `{ ok, reply? }` (`reply` is a `taskBody`, `taskCreated` or `error` host message; `taskCreated { path }` follows a successful `new` and makes the UI open that task's detail panel). `400` when validation rejects it |
| `GET /api/taskBody?path=` | task file text (`readTask`) |
| `GET /api/logo` | the project logo from `Tasks/gitask.json`, re-validated per request ([ui.md](ui.md) "Project logo"); no path input; `404` when none |
| `GET /api/events` | Server-Sent Events: `event: board` on connect and after any change under the Tasks dir (`fs.watch`, 150 ms debounce, unchanged boards are not re-sent) |

Message shapes: [ui.md](ui.md) and `packages/core/src/protocol.ts`. Browser differences: `open` is ignored (a browser cannot open an editor), `new` creates `New-task-<timestamp>` from the template, `view` is kept in `localStorage`.

## Multi-project mode

`gitask serve --multi` (code: `packages/cli/src/multi-server.ts`, `projects.ts`, `server-state.ts`, and the `multi` option of `startServer`) serves every registered project from one loopback server. All security rules above apply unchanged: `127.0.0.1` only (`--host` other than that is refused), token, Host and Origin checks, CSP, body caps, connection and SSE limits (the 20-stream limit counts board and Home streams together).

**State** lives in `~/.gitask/` (`GITASK_HOME` overrides it; Windows `%USERPROFILE%\.gitask`), folder `0700`, files written to a temp file and renamed, mode `0600`:

| File | Content |
|---|---|
| `server.json` | `{ pid, port, token, version, startedAt }`, written after the server listens, removed when it closes (only if it is still this server's) |
| `projects.json` | `[{ id, name, root, tasksDir, addedAt, order, cover? }]`; `cover` is `{ type: "color", value }` only: a colour kept on this machine that wins over the repo's cover ([config.md](config.md#cover)) |

A client reuses `server.json` only after `liveServer(version)`: the pid is alive, `GET /api/health` with the token answers `{ ok, version, pid }` for the same version and pid. Otherwise the file is deleted and a fresh server is started. A second `--multi` server is refused while one is live. The port is `--port`, else 4173, else any free port.

**Project ids** are the first 10 hex characters of sha256 of the real root and Tasks folder; they carry no path. Every project-scoped endpoint takes `project=<id>` (query, or header `X-Gitask-Project`): `/api/board`, `/api/message`, `/api/taskBody`, `/api/logo`, `/api/cover`, `/api/events`, `/api/report`. A missing or malformed id is `400`, an unknown or missing-on-disk project `404`. Each project has its own handler (created on first use), so its messages run one at a time and `validateMessage` only accepts paths inside that project's Tasks folder: a message for A cannot touch B.

| Method and path | Purpose |
|---|---|
| `GET /api/health` | `{ ok, version, pid }` (token needed) |
| `POST /api/code` | `{ code }`: a one-time sign-in code (valid 60 s, once) for a local client that holds the token, so it can open a window without putting the token in argv |
| `GET /api/projects` | the registry: `{ projects: [{ id, name, path, order, missing, cover? }] }` |
| `POST /api/projects/add { path, dir? }` | registers a project. The path must be an existing folder inside a git repo whose Tasks folder (`dir`, default `Tasks`, one plain name) exists and is not a symlink; nothing is created. The CLI and the UI's typed "Add project" both use it; there is no endpoint that lists folders. `400` with the reason otherwise; adding the same project again changes nothing |
| `POST /api/projects/rename { id, name }`, `reorder { ids }`, `remove { id }` | registry edits. Removing never touches files |
| `POST /api/projects/cover { id, cover }` | sets (`{ type: "color", value }`) or clears (`null`) the local colour |
| `GET /api/home?me=` | one summary per project (`projectSummary` in core) plus totals. A missing or broken project is `{ id, name, path, order, missing: true }` and never fails the response. `me` defaults to each repo's `git config user.name` |
| `GET /api/search?q=` | tasks whose title, file id or T-number contains `q` (at most 100 characters), grouped by project, at most 20 per project and 100 in all; missing projects are skipped |
| `GET /api/events?scope=home` | SSE `event: home` with the same payload, debounced; sent on connect and when any project changes |
| `GET /api/cover?project=` | the cover image (`readCoverBytes`), served like the logo: fixed `Content-Type`, `nosniff`, `default-src 'none'; sandbox`; the token may come in the query. Also available in plain `gitask serve` |

A project's Tasks folder is watched only while one of its board streams is open and stops when the last one leaves. While a Home stream is open every registered folder is watched. A project whose folder disappears shows as missing; it never crashes the server. `--idle-exit <minutes>` stops the process when nothing has been requested and no stream has been open for that long (off by default).

## `gitask open` and `gitask projects`

Code: `packages/cli/src/open-cmd.ts`, `app-window.ts`.

`gitask open [dir] [--home] [--no-app] [--browser <path>] [--port <n>] [--dir <Tasks folder>]`:
1. Resolves `dir` (default `.`) to its repo root and Tasks folder (`resolveProjectPath`, the same validator as `POST /api/projects/add`). A folder that is not in a git repo, or has no Tasks folder, fails with a message (`gitask init` is suggested) and nothing is created or started.
2. Reuses the server in `~/.gitask/server.json` after a health check, or starts `gitask serve --multi --idle-exit 30` detached (no shell, no inherited streams) and waits until it answers (15 s).
3. Registers the project (`POST /api/projects/add`) and asks for a one-time code (`POST /api/code`).
4. Opens `http://127.0.0.1:<port>/?code=<code>&project=<id>` (`&view=home` instead of `project` for `--home`). The URL never holds the token (argv is visible in `ps`); the page exchanges the code at `/api/auth` and removes it from the address bar.

The window is the first of Chrome, Edge, Chromium, Brave found (macOS: `/Applications` and `~/Applications`; Windows: Program Files, Program Files (x86), `%LOCALAPPDATA%`, then the `App Paths` registry keys; Linux: `which` over the usual command names), started as `<browser> --app=<url> --user-data-dir=~/.gitask/browser --no-first-run --no-default-browser-check`, so it is a separate window with its own profile. `--browser <path>` uses that program as given (it must exist). With none found, a failed start or `--no-app`, the URL goes to the default browser through `open.ts`.

`gitask projects` lists the registered projects with open and late counts (`projectSummary`; a missing folder is marked). `gitask projects remove <name|path>` forgets one (by name, id, repo path or Tasks path); it also tells a running server, and never touches files.
