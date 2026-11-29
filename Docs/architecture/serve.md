# gitask serve

`gitask serve [--port 4173] [--host 127.0.0.1] [--dir Tasks] [--no-open] [--no-commit]` serves the React UI ([ui.md](ui.md)) in a browser. Code: `packages/cli/src/serve.ts` (http), `packages/cli/src/handler.ts` (messages), `packages/ui/src/host/http-host.ts` (browser side, same `Host` interface as VS Code).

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
