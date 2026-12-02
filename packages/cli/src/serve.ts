// `gitask serve`: the React UI in a browser. node:http only. Security model: Docs/architecture/serve.md.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { randomBytes, timingSafeEqual, createHash } from "node:crypto";
import { existsSync, watch, type FSWatcher } from "node:fs";
import { networkInterfaces } from "node:os";
import type { AddressInfo } from "node:net";
import { COVER_BODY_BYTES, LOGO_BODY_BYTES, loadBoard, projectSummary, readCoverBytes, readDefaultView, readLogoBytes, type BoardView } from "gitask-core";
import { createHandler } from "./handler.ts";
import { ProjectError, gitUserName, type ProjectEntry, type ProjectStore } from "./projects.ts";
import { gitaskHome } from "./server-state.ts";

export const MAX_BODY_BYTES = 64 * 1024;
export const MAX_SSE_CLIENTS = 20;
export const MAX_CONNECTIONS = 128;
export const BODY_TIMEOUT_MS = 10_000;

/** A warning line when `host` is reachable from other machines; undefined for loopback. */
export function hostWarning(host: string): string | undefined {
  const loop = host === "localhost" || host === "::1" || host === "[::1]" || /^127(\.\d{1,3}){3}$/.test(host);
  return loop ? undefined : `WARNING: --host ${host} makes this board reachable from your network over plain HTTP. Anyone who sees the URL or token can move, edit and delete tasks and make commits. Use only on a network you trust.`;
}

export interface UiAssets {
  js: string;
  css: string;
  /** Favicon: SVG text and a PNG fallback. Optional so a bare `{js, css}` still serves. */
  icon?: { svg: string; png: Buffer };
}

/** Multi-project mode (`gitask serve --multi`, `gitask open`): one server, many projects from a registry. */
export interface MultiOptions {
  store: ProjectStore;
  version: string;
  /** "Today" as `YYYY-MM-DD` (tests fix it). */
  today?: () => string;
}

export interface ServeOptions {
  /** Tasks folder of the one project (plain `gitask serve`). Omit with `multi`. */
  dir?: string;
  multi?: MultiOptions;
  /** Stop after this long with no request and no open stream; `onIdle` is then called (the CLI exits). */
  idleExitMs?: number;
  idleCheckMs?: number;
  onIdle?: () => void;
  port?: number;
  host?: string;
  commit?: boolean;
  owner?: string;
  assets: UiAssets;
  /** Fixed token for tests; random 32 bytes (hex) otherwise. */
  token?: string;
  debounceMs?: number;
  /** How long a one-time browser code stays valid (default 60 s). */
  codeTtlMs?: number;
  /** Limits (defaults above); tests lower them. */
  maxSseClients?: number;
  maxConnections?: number;
  bodyTimeoutMs?: number;
}

export interface RunningServer {
  /** Printed for the user (contains the token). Never hand it to another process: it would show up in `ps`. */
  url: string;
  /** URL for launching a browser: carries a one-time code (`?code=`), not the token. Valid once, for `codeTtlMs`. */
  openUrl(): string;
  token: string;
  port: number;
  host: string;
  /** How many Tasks folders are being watched right now (tests: a multi-mode folder is watched only while a stream is open). */
  watching(): number;
  close(): Promise<void>;
}

function safeEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

function allowedHosts(host: string, port: number): Set<string> {
  const names = new Set<string>([host]);
  if (host === "127.0.0.1" || host === "localhost") { names.add("127.0.0.1"); names.add("localhost"); }
  if (host === "0.0.0.0" || host === "::") {
    names.add("127.0.0.1"); names.add("localhost");
    for (const list of Object.values(networkInterfaces())) for (const i of list ?? []) names.add(i.family === "IPv6" ? `[${i.address}]` : i.address);
  }
  if (host === "::1") names.add("[::1]");
  return new Set([...names].map((n) => `${n}:${port}`));
}

/**
 * Applies the saved browser theme before first paint (no flash). Inline, so it carries the page nonce.
 * Mirrors packages/ui/src/theme/logic.ts: same storage key, same #rrggbb check, only setProperty. The primary
 * foreground and radius are applied by the UI once it loads; the token sets live in index.css.
 */
export const THEME_INIT = '(function(){try{var s={};try{s=JSON.parse(localStorage.getItem("gitask.theme"))||{}}catch(e){}var r=document.documentElement,m=s.mode,H=/^#[0-9a-fA-F]{6}$/;if(m!=="light"&&m!=="dark")m=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";r.setAttribute("data-theme",m);r.classList.toggle("dark",m==="dark");r.style.setProperty("color-scheme",m);var t=s.tokens||{},V={primary:["--primary","--ring","--progress"],accent:["--accent"],background:["--background"],card:["--card","--popover"],border:["--border","--input-border"]};for(var k in V)if(Object.prototype.hasOwnProperty.call(t,k)&&H.test(t[k]))for(var i=0;i<V[k].length;i++)r.style.setProperty(V[k][i],t[k]);}catch(e){}})();';

function indexHtml(nonce: string, view: BoardView, multi = false): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>GITASK</title>
<link rel="icon" type="image/svg+xml" href="/favicon.svg"><link rel="icon" type="image/png" href="/favicon.png"><link rel="stylesheet" href="/ui.css"><script nonce="${nonce}">${THEME_INIT}</script></head>
<body><div id="root" data-nonce="${nonce}" data-initial-view="${view}"${multi ? ' data-mode="multi"' : ""}></div>
<script type="module" nonce="${nonce}" src="/ui.js"></script></body></html>`;
}

function readBody(req: IncomingMessage, timeoutMs = BODY_TIMEOUT_MS, maxBytes = MAX_BODY_BYTES): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    // A client that stalls mid-body must not hold the connection open forever (slow-loris).
    const timer = setTimeout(() => { reject(Object.assign(new Error("body timeout"), { status: 408 })); }, timeoutMs);
    req.on("close", () => clearTimeout(timer));
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size > maxBytes) { reject(Object.assign(new Error("body too large"), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", () => { clearTimeout(timer); resolve(Buffer.concat(chunks).toString("utf8")); });
    req.on("error", (e) => { clearTimeout(timer); reject(e); });
  });
}

export function startServer(o: ServeOptions): Promise<RunningServer> {
  if (!o.multi && !o.dir) return Promise.reject(new Error("startServer needs a dir or multi"));
  const host = o.host ?? "127.0.0.1";
  const token = o.token ?? randomBytes(32).toString("hex");
  const multi = o.multi;
  // One context per project: its handler (which serialises that project's messages), open streams and watcher. Plain
  // `gitask serve` has exactly one, with id "", watched from startup. In multi mode contexts are created on first use and
  // a project's Tasks folder is watched only while a stream of it is open.
  interface Ctx { id: string; dir: string; handler: ReturnType<typeof createHandler>; clients: Set<ServerResponse>; lastBoard: string; watcher?: FSWatcher; timer?: NodeJS.Timeout }
  const newCtx = (id: string, dir: string): Ctx => ({ id, dir, handler: createHandler({ dir, commit: o.commit, owner: o.owner }), clients: new Set(), lastBoard: "" });
  const ctxs = new Map<string, Ctx>();
  const single = multi ? undefined : newCtx("", o.dir!);
  if (single) ctxs.set("", single);
  const homeClients = new Map<ServerResponse, string | undefined>(); // stream -> the "me" it asked for
  const homeWatchers = new Map<string, FSWatcher>();
  let registryWatcher: FSWatcher | undefined;
  let homeTimer: NodeJS.Timeout | undefined;
  const lastHome = new Map<string | undefined, string>(); // last payload sent per "me"
  let lastSeen = Date.now();
  const sseCount = () => homeClients.size + [...ctxs.values()].reduce((n, c) => n + c.clients.size, 0);
  const codes = new Map<string, number>(); // one-time code -> expiry (ms)
  const issueCode = (): string => {
    const now = Date.now();
    for (const [c, exp] of codes) if (exp <= now) codes.delete(c);
    if (codes.size >= 8) codes.delete(codes.keys().next().value!);
    const code = randomBytes(18).toString("base64url");
    codes.set(code, now + (o.codeTtlMs ?? 60_000));
    return code;
  };
  /** True once for a live code; the code is spent either way. */
  const spendCode = (given: string): boolean => {
    let hit = false;
    for (const [c, exp] of codes) if (safeEqual(c, given) && exp > Date.now()) hit = true;
    for (const c of [...codes.keys()]) if (safeEqual(c, given)) codes.delete(c);
    return hit;
  };
  let hosts = new Set<string>();
  let origins = new Set<string>();

  const baseHeaders = { "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "Cache-Control": "no-store" };
  const json = (res: ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { ...baseHeaders, "Content-Type": "application/json; charset=utf-8", ...(status === 408 ? { Connection: "close" } : {}) });
    res.end(JSON.stringify(body));
    if (status === 408) res.on("finish", () => res.socket?.destroy()); // the client stalled mid-body: drop the connection
  };

  async function push(ctx: Ctx, force = false): Promise<void> {
    if (!ctx.clients.size && !force) return;
    let text: string;
    try {
      text = JSON.stringify(await ctx.handler.board());
    } catch (e) {
      text = "";
      const msg = JSON.stringify({ type: "error", message: `Cannot read ${ctx.dir}: ${(e as Error).message}` });
      for (const c of ctx.clients) c.write(`event: message\ndata: ${msg}\n\n`);
    }
    if (!text || (text === ctx.lastBoard && !force)) return;
    ctx.lastBoard = text;
    for (const c of ctx.clients) c.write(`event: board\ndata: ${text}\n\n`);
  }

  function startWatch(ctx: Ctx): void {
    if (ctx.watcher) return;
    try {
      ctx.watcher = watch(ctx.dir, { recursive: true }, (_ev, name) => {
        if (name && !/\.(md|json)$/.test(String(name))) return;
        clearTimeout(ctx.timer);
        ctx.timer = setTimeout(() => { void push(ctx); scheduleHome(); }, o.debounceMs ?? 150);
      });
      ctx.watcher.on("error", () => undefined);
    } catch { /* no watcher: the browser still gets a fresh board after each action */ }
  }
  function stopWatch(ctx: Ctx): void {
    clearTimeout(ctx.timer);
    ctx.watcher?.close();
    ctx.watcher = undefined;
  }
  function dropCtx(id: string): void {
    const c = ctxs.get(id);
    if (!c) return;
    stopWatch(c);
    for (const r of c.clients) r.end();
    ctxs.delete(id);
  }

  /** The context a project-scoped request is about, or the error to answer with. */
  function ctxFor(req: IncomingMessage, url: URL): Ctx | { status: number; error: string } {
    if (!multi) return single!;
    const id = url.searchParams.get("project") ?? String(req.headers["x-gitask-project"] ?? "");
    if (!/^[0-9a-f]{10}$/.test(id)) return { status: 400, error: "project is required" };
    const entry = multi.store.get(id);
    if (!entry) return { status: 404, error: "unknown project" };
    if (!existsSync(entry.tasksDir)) { dropCtx(id); return { status: 404, error: "project is missing" }; }
    let c = ctxs.get(id);
    if (c && c.dir !== entry.tasksDir) { dropCtx(id); c = undefined; }
    if (!c) { c = newCtx(id, entry.tasksDir); ctxs.set(id, c); }
    return c;
  }

  // ---- Home (multi mode): one summary per project, pushed on a separate stream ----
  const today = (): string => multi?.today?.() ?? new Date().toLocaleDateString("sv-SE"); // local date, YYYY-MM-DD
  const meCache = new Map<string, { at: number; name: string }>();
  async function meFor(p: ProjectEntry, given?: string): Promise<string> {
    if (given) return given;
    const hit = meCache.get(p.root);
    if (hit && Date.now() - hit.at < 60_000) return hit.name;
    const name = await gitUserName(p.root);
    meCache.set(p.root, { at: Date.now(), name });
    return name;
  }
  async function buildHome(me?: string): Promise<unknown> {
    const list = multi!.store.list();
    const out: unknown[] = [];
    for (let i = 0; i < list.length; i += 4) {
      out.push(...(await Promise.all(list.slice(i, i + 4).map(async (p) => {
        const base = { id: p.id, name: p.name, path: p.root, order: p.order };
        try {
          if (!existsSync(p.tasksDir)) return { ...base, missing: true as const };
          const s = await projectSummary(p.tasksDir, { today: today(), me: await meFor(p, me) });
          if (s.missing) return { ...base, missing: true as const };
          return { ...base, ...s, ...(p.cover ? { cover: p.cover, localCover: true } : {}) };
        } catch {
          return { id: p.id, name: p.name, path: p.root, order: p.order, missing: true as const };
        }
      }))));
    }
    const live = out.filter((p) => !(p as { missing?: boolean }).missing) as { open: number; late: number; dueThisWeek: number; doneThisWeek: number }[];
    const sum = (k: "open" | "late" | "dueThisWeek" | "doneThisWeek") => live.reduce((n, p) => n + p[k], 0);
    // Who "me" is: the chosen person, else the git user every project agrees on. Projects with different git users have no
    // single owner to name, so none is shown (each project's own rows still match its own user).
    const users = new Set((await Promise.all(list.filter((p) => existsSync(p.tasksDir)).map((p) => meFor(p)))).filter(Boolean));
    const owner = me || (users.size === 1 ? [...users][0] : "");
    return { projects: out, ...(owner ? { me: owner } : {}), totals: { projects: list.length, open: sum("open"), late: sum("late"), dueThisWeek: sum("dueThisWeek"), doneThisWeek: sum("doneThisWeek") } };
  }
  async function pushHome(force = false, only?: ServerResponse): Promise<void> {
    if (!multi || (!homeClients.size && !force)) return;
    // Streams that asked for the same "me" share one payload; each keeps its own, so a push never changes whose tasks are shown.
    const groups = new Map<string | undefined, ServerResponse[]>();
    for (const [res, me] of homeClients) if (!only || res === only) groups.set(me, [...(groups.get(me) ?? []), res]);
    for (const [me, list] of groups) {
      let text: string;
      try { text = JSON.stringify(await buildHome(me)); } catch { continue; }
      if (text === lastHome.get(me) && !force) continue;
      lastHome.set(me, text);
      for (const c of list) c.write(`event: home\ndata: ${text}\n\n`);
    }
  }
  function scheduleHome(): void {
    if (!homeClients.size) return;
    clearTimeout(homeTimer);
    homeTimer = setTimeout(() => void pushHome(), o.debounceMs ?? 150);
  }
  /** While a Home stream is open every registered project's Tasks folder is watched; the watchers close with the last stream. */
  function syncHomeWatchers(): void {
    // The registry is also edited by the CLI (`gitask open`, `gitask projects remove`): follow it while a Home stream is open.
    if (homeClients.size && multi && !registryWatcher) {
      try {
        registryWatcher = watch(gitaskHome(), (_ev, name) => { if (name === "projects.json") { syncHomeWatchers(); scheduleHome(); } });
        registryWatcher.on("error", () => undefined);
      } catch { /* no live registry updates */ }
    } else if (!homeClients.size && registryWatcher) { registryWatcher.close(); registryWatcher = undefined; }
    const want = homeClients.size && multi ? multi.store.list() : [];
    for (const [id, w] of homeWatchers) if (!want.some((p) => p.id === id)) { w.close(); homeWatchers.delete(id); }
    for (const p of want) {
      if (homeWatchers.has(p.id) || !existsSync(p.tasksDir)) continue;
      try {
        const w = watch(p.tasksDir, { recursive: true }, (_ev, name) => { if (!name || /\.(md|json)$/.test(String(name))) scheduleHome(); });
        w.on("error", () => undefined);
        homeWatchers.set(p.id, w);
      } catch { /* that project simply does not live-update */ }
    }
  }

  async function onRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    lastSeen = Date.now();
    // 1. Host and Origin must be the address we bound (blocks DNS rebinding and other web pages).
    if (!req.headers.host || !hosts.has(req.headers.host.toLowerCase())) return json(res, 403, { error: "bad host" });
    const origin = req.headers.origin;
    if (origin !== undefined && !origins.has(origin.toLowerCase())) return json(res, 403, { error: "bad origin" });

    const url = new URL(req.url ?? "/", "http://x");
    const path = url.pathname;

    // Static: a fixed map, never the file system, so there is no path to traverse.
    if (req.method === "GET" && !path.startsWith("/api/")) {
      const csp = (nonce: string) => `default-src 'none'; script-src 'self' 'nonce-${nonce}'; style-src 'self' 'nonce-${nonce}'; style-src-attr 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`;
      if (path === "/" || path === "/index.html") {
        const nonce = randomBytes(16).toString("base64");
        // team default; a view the browser remembers still wins (UI state). Multi mode: the default of the project named in the URL, if any.
        let tasks = o.dir;
        if (multi) { const e = multi.store.get(url.searchParams.get("project") ?? ""); tasks = e && existsSync(e.tasksDir) ? e.tasksDir : undefined; }
        const view = tasks ? await readDefaultView(tasks) : "overview";
        res.writeHead(200, { ...baseHeaders, "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": csp(nonce) });
        return void res.end(indexHtml(nonce, view, !!multi));
      }
      if (path === "/ui.js") { res.writeHead(200, { ...baseHeaders, "Content-Type": "text/javascript; charset=utf-8" }); return void res.end(o.assets.js); }
      if (path === "/ui.css") { res.writeHead(200, { ...baseHeaders, "Content-Type": "text/css; charset=utf-8" }); return void res.end(o.assets.css); }
      // The icon is public (no token): browsers fetch it without credentials, and it holds nothing private.
      if (o.assets.icon && path === "/favicon.svg") { res.writeHead(200, { ...baseHeaders, "Content-Type": "image/svg+xml; charset=utf-8" }); return void res.end(o.assets.icon.svg); }
      if (o.assets.icon && (path === "/favicon.png" || path === "/favicon.ico")) { res.writeHead(200, { ...baseHeaders, "Content-Type": "image/png" }); return void res.end(o.assets.icon.png); }
      return json(res, 404, { error: "not found" });
    }

    // Exchange a one-time code (from the URL handed to the browser launcher) for the token. Code is spent on use.
    if (req.method === "POST" && path === "/api/auth") {
      if (!/^application\/json\b/i.test(req.headers["content-type"] ?? "")) return json(res, 415, { error: "content-type must be application/json" });
      let body: unknown;
      try { body = JSON.parse(await readBody(req, o.bodyTimeoutMs)); } catch { return json(res, 400, { error: "malformed JSON" }); }
      const code = typeof (body as { code?: unknown } | null)?.code === "string" ? (body as { code: string }).code : "";
      if (!code || !spendCode(code)) return json(res, 401, { error: "bad or expired code" });
      return json(res, 200, { token });
    }

    // 2. Every API request needs the token (header; query only for SSE, which cannot set headers).
    if (!path.startsWith("/api/")) return json(res, 404, { error: "not found" });
    const given = (req.headers["x-gitask-token"] as string | undefined) ?? (path === "/api/events" || path === "/api/logo" || path === "/api/cover" ? url.searchParams.get("token") ?? "" : "");
    if (!given || !safeEqual(given, token)) return json(res, 401, { error: "bad token" });

    if (multi && (await multiRoutes(req, res, url, path))) return;
    const SCOPED = ["/api/board", "/api/logo", "/api/cover", "/api/taskBody", "/api/events", "/api/message", "/api/report"];
    let ctx: Ctx = single!;
    if (SCOPED.includes(path) && !(path === "/api/events" && url.searchParams.get("scope") === "home")) {
      const c = ctxFor(req, url);
      if ("status" in c) return json(res, c.status, { error: c.error });
      ctx = c;
    }
    if (req.method === "GET" && path === "/api/board") {
      try { return json(res, 200, await ctx.handler.board()); } catch (e) { return json(res, 500, { error: (e as Error).message }); }
    }
    // The project logo (`<img>` cannot send a header, so the token may come in the query like SSE): no path in the request. The core helper reads the configured logo and re-checks it now.
    // Served with a fixed Content-Type from the allow-list and `sandbox` CSP, so even an SVG opened directly runs no script.
    if (req.method === "GET" && path === "/api/logo") {
      let logo;
      try { logo = await readLogoBytes(ctx.dir); } catch { logo = undefined; }
      if (!logo) return json(res, 404, { error: "no logo" });
      res.writeHead(200, { ...baseHeaders, "Content-Type": logo.mime, "Content-Security-Policy": "default-src 'none'; sandbox", "Content-Length": logo.bytes.length });
      return void res.end(logo.bytes);
    }
    // The project cover image: same rules as the logo (no path in the request, re-validated now, fixed Content-Type, sandbox CSP).
    if (req.method === "GET" && path === "/api/cover") {
      let cover;
      try { cover = await readCoverBytes(ctx.dir); } catch { cover = undefined; }
      if (!cover) return json(res, 404, { error: "no cover image" });
      res.writeHead(200, { ...baseHeaders, "Content-Type": cover.mime, "Content-Security-Policy": "default-src 'none'; sandbox", "Content-Length": cover.bytes.length });
      return void res.end(cover.bytes);
    }
    if (req.method === "GET" && path === "/api/taskBody") {
      const r = await ctx.handler.handle({ type: "readTask", path: url.searchParams.get("path") ?? "" });
      return json(res, r.status === 400 ? 400 : 200, r.reply ?? { error: "no reply" });
    }
    if (req.method === "GET" && path === "/api/events") {
      if (sseCount() >= (o.maxSseClients ?? MAX_SSE_CLIENTS)) return json(res, 503, { error: "too many open boards; close one and retry" });
      const home = !!multi && url.searchParams.get("scope") === "home";
      res.writeHead(200, { ...baseHeaders, "Content-Type": "text/event-stream; charset=utf-8", Connection: "keep-alive" });
      res.write("retry: 2000\n\n");
      if (home) {
        homeClients.set(res, url.searchParams.get("me")?.slice(0, 200) || undefined);
        syncHomeWatchers();
        req.on("close", () => { homeClients.delete(res); lastSeen = Date.now(); if (!homeClients.size) { clearTimeout(homeTimer); lastHome.clear(); } syncHomeWatchers(); });
        await pushHome(true, res);
        return;
      }
      ctx.clients.add(res);
      if (multi) startWatch(ctx);
      req.on("close", () => { ctx.clients.delete(res); lastSeen = Date.now(); if (multi && !ctx.clients.size) stopWatch(ctx); });
      try { res.write(`event: board\ndata: ${JSON.stringify(await ctx.handler.board())}\n\n`); } catch { /* next push reports it */ }
      return;
    }
    if (req.method === "POST" && path === "/api/message") {
      if (!/^application\/json\b/i.test(req.headers["content-type"] ?? "")) return json(res, 415, { error: "content-type must be application/json" });
      let raw: unknown;
      // Only a logo upload may be larger than a normal message, and only when the client says so. A declared length over the
      // cap is refused before any byte is read; the message type is only known after parsing, so a larger body that is not a
      // `setProject` is refused right after (it never reaches the handler).
      // `X-Gitask-Upload: logo` goes with `setProject`, `X-Gitask-Upload: cover` with `setCover`; any other pairing stays at 64 KiB.
      const upload = req.headers["x-gitask-upload"];
      const allowedType = upload === "logo" ? "setProject" : upload === "cover" ? "setCover" : undefined;
      const max = allowedType ? Math.max(LOGO_BODY_BYTES, COVER_BODY_BYTES) : MAX_BODY_BYTES;
      const declared = Number(req.headers["content-length"]);
      if (Number.isFinite(declared) && declared > max) { res.setHeader("Connection", "close"); return json(res, 413, { error: "body too large" }); }
      let size = 0;
      try {
        const text = await readBody(req, o.bodyTimeoutMs, max);
        size = Buffer.byteLength(text);
        raw = JSON.parse(text);
      } catch (e) {
        const status = (e as { status?: number }).status ?? 400;
        return json(res, status, { error: status === 413 ? "body too large" : status === 408 ? "request timeout" : "malformed JSON" });
      }
      if (size > MAX_BODY_BYTES && (raw as { type?: unknown } | null)?.type !== allowedType) return json(res, 413, { error: "body too large" });
      const r = await ctx.handler.handle(raw);
      if (r.changed) { await push(ctx, true); scheduleHome(); }
      return json(res, r.status, { ok: r.status === 200, reply: r.reply });
    }
    if (req.method === "POST" && path === "/api/report") {
      if (!/^application\/json\b/i.test(req.headers["content-type"] ?? "")) return json(res, 415, { error: "content-type must be application/json" });
      let raw: unknown;
      try { raw = JSON.parse(await readBody(req, o.bodyTimeoutMs)); } catch (e) {
        const status = (e as { status?: number }).status ?? 400;
        return json(res, status, { error: status === 413 ? "body too large" : status === 408 ? "request timeout" : "malformed JSON" });
      }
      const r = await ctx.handler.report(raw);
      if (!r.file) return json(res, r.status, { error: r.error });
      res.writeHead(200, {
        "Content-Type": r.file.mime,
        "Content-Disposition": `attachment; filename="${r.file.name.replace(/[^\w.-]/g, "_")}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      });
      return void res.end(r.file.content);
    }
    return json(res, 404, { error: "not found" });
  }

  /** Read a small JSON body for a management endpoint (same limits as messages). */
  async function jsonBody(req: IncomingMessage, res: ServerResponse): Promise<Record<string, unknown> | undefined> {
    if (!/^application\/json\b/i.test(req.headers["content-type"] ?? "")) { json(res, 415, { error: "content-type must be application/json" }); return undefined; }
    try {
      const v: unknown = JSON.parse(await readBody(req, o.bodyTimeoutMs));
      if (typeof v === "object" && v !== null && !Array.isArray(v)) return v as Record<string, unknown>;
      json(res, 400, { error: "body must be an object" });
    } catch (e) {
      const status = (e as { status?: number }).status ?? 400;
      json(res, status, { error: status === 413 ? "body too large" : status === 408 ? "request timeout" : "malformed JSON" });
    }
    return undefined;
  }
  const publicProject = (p: ProjectEntry) => ({ id: p.id, name: p.name, path: p.root, order: p.order, missing: !existsSync(p.tasksDir), ...(p.cover ? { cover: p.cover } : {}) });

  /** Tasks whose title, file id or T-number contains `q` (lower-case), grouped by project, at most 20 per project and 100 in all. Reads each board fresh; a missing or broken project is skipped. */
  async function searchAll(q: string): Promise<{ project: string; name: string; tasks: { id: string; displayId?: string; title: string; column: string; path: string }[] }[]> {
    const out: { project: string; name: string; tasks: { id: string; displayId?: string; title: string; column: string; path: string }[] }[] = [];
    let total = 0;
    const list = multi!.store.list();
    // Boards are read four at a time (not one after another, and not all at once).
    const boards: (Awaited<ReturnType<typeof loadBoard>> | undefined)[] = [];
    for (let i = 0; i < list.length; i += 4) boards.push(...(await Promise.all(list.slice(i, i + 4).map((p) => (existsSync(p.tasksDir) ? loadBoard(p.tasksDir).catch(() => undefined) : undefined)))));
    for (const [i, p] of list.entries()) {
      const board = boards[i];
      if (total >= 100 || !board) continue;
      const tasks = board.columns.flatMap((c) => c.tasks)
        .filter((t) => t.title.toLowerCase().includes(q) || t.id.toLowerCase().includes(q) || (t.displayId ?? "").toLowerCase().includes(q))
        .slice(0, Math.min(20, 100 - total))
        .map((t) => ({ id: t.id, ...(t.displayId ? { displayId: t.displayId } : {}), title: t.title, column: t.column, path: t.path }));
      if (tasks.length) { out.push({ project: p.id, name: p.name, tasks }); total += tasks.length; }
    }
    return out;
  }

  /** Multi-mode endpoints that are not about one project. Returns true when it answered. */
  async function multiRoutes(req: IncomingMessage, res: ServerResponse, url: URL, path: string): Promise<boolean> {
    const store = multi!.store;
    if (req.method === "GET" && path === "/api/health") { json(res, 200, { ok: true, version: multi!.version, pid: process.pid }); return true; }
    // A one-time sign-in code for a browser window, for a local client that holds the token (`gitask open`). Same code the page exchanges at /api/auth.
    if (req.method === "POST" && path === "/api/code") { json(res, 200, { code: issueCode() }); return true; }
    if (req.method === "GET" && path === "/api/projects") { json(res, 200, { projects: store.list().map(publicProject) }); return true; }
    if (req.method === "GET" && path === "/api/search") {
      const q = (url.searchParams.get("q") ?? "").trim().slice(0, 100).toLowerCase();
      json(res, 200, { query: q, results: q ? await searchAll(q) : [] });
      return true;
    }
    if (req.method === "GET" && path === "/api/home") {
      try { json(res, 200, await buildHome(url.searchParams.get("me")?.slice(0, 200) || undefined)); } catch (e) { json(res, 500, { error: (e as Error).message }); }
      return true;
    }
    if (req.method === "POST" && path.startsWith("/api/projects/")) {
      const action = path.slice("/api/projects/".length);
      if (!["add", "remove", "rename", "reorder", "cover"].includes(action)) return false;
      const b = await jsonBody(req, res);
      if (!b) return true;
      try {
        if (action === "add") {
          if (typeof b.path !== "string") throw new ProjectError("path must be text");
          if (b.dir !== undefined && typeof b.dir !== "string") throw new ProjectError("dir must be text");
          const r = await store.add(b.path, b.dir as string | undefined);
          json(res, 200, { ok: true, added: r.added, project: publicProject(r.project) });
        } else if (action === "remove") {
          const id = String(b.id ?? "");
          if (!store.remove(id)) throw new ProjectError("unknown project", 404);
          dropCtx(id); // files are never touched; only the registry entry goes
          json(res, 200, { ok: true });
        } else if (action === "rename") {
          json(res, 200, { ok: true, project: publicProject(store.rename(String(b.id ?? ""), b.name)) });
        } else if (action === "reorder") {
          store.reorder(b.ids);
          json(res, 200, { ok: true });
        } else {
          json(res, 200, { ok: true, project: publicProject(store.setLocalCover(String(b.id ?? ""), b.cover)) });
        }
      } catch (e) {
        if (!(e instanceof ProjectError)) throw e;
        json(res, e.status, { error: e.message });
        return true;
      }
      syncHomeWatchers();
      scheduleHome();
      return true;
    }
    return false;
  }

  const server: Server = createServer((req, res) => {
    onRequest(req, res).catch((e) => { if (!res.headersSent) json(res, 500, { error: (e as Error).message }); else res.end(); });
  });
  server.headersTimeout = 10_000;
  server.maxConnections = o.maxConnections ?? MAX_CONNECTIONS;
  server.requestTimeout = 0; // SSE streams stay open; bodies are capped instead

  const keepAlive = setInterval(() => { for (const c of [...homeClients.keys(), ...[...ctxs.values()].flatMap((x) => [...x.clients])]) c.write(": ping\n\n"); }, 25_000);
  keepAlive.unref();
  // Idle exit: nothing asked and no stream open for a while. The CLI decides what that means (it exits).
  const idleTimer = o.idleExitMs ? setInterval(() => { if (!sseCount() && Date.now() - lastSeen > o.idleExitMs!) o.onIdle?.(); }, o.idleCheckMs ?? Math.min(30_000, Math.max(50, o.idleExitMs / 2))) : undefined;
  idleTimer?.unref();

  return new Promise((resolve, reject) => {
    server.once("error", (e: NodeJS.ErrnoException) => {
      clearInterval(keepAlive); clearInterval(idleTimer);
      reject(e.code === "EADDRINUSE" ? new Error(`Port ${o.port} is already in use. Pick another with --port <n>, or --port 0 for a free one.`) : e);
    });
    server.listen(o.port ?? 4173, host, () => {
      const port = (server.address() as AddressInfo).port;
      hosts = allowedHosts(host, port);
      origins = new Set([...hosts].map((h) => `http://${h}`));
      if (single) startWatch(single); // plain serve watches from the start, as it always did
      const shown = host === "0.0.0.0" || host === "::" ? "127.0.0.1" : host.includes(":") ? `[${host}]` : host;
      resolve({
        url: `http://${shown}:${port}/?token=${token}`, token, port, host,
        watching: () => [...ctxs.values()].filter((c) => c.watcher).length + homeWatchers.size + (registryWatcher ? 1 : 0),
        openUrl: () => `http://${shown}:${port}/?code=${issueCode()}`,
        close: () => new Promise<void>((done) => {
          clearInterval(keepAlive); clearInterval(idleTimer); clearTimeout(homeTimer);
          for (const w of homeWatchers.values()) w.close();
          registryWatcher?.close();
          for (const c of homeClients.keys()) c.end();
          for (const c of ctxs.values()) { stopWatch(c); for (const r of c.clients) r.end(); }
          server.close(() => done());
          server.closeAllConnections();
        }),
      });
    });
  });
}
