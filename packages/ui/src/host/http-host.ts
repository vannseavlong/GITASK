import type { BoardData, HomeData, Host, HostMessage, MultiHost, ProjectInfo, ProjectResult, SearchGroup, UiState, WebviewMessage } from "./types.ts";
import { keepQuery, parseRoute, routeUrl, scoped } from "../lib/multi.ts";

type Other = Exclude<HostMessage, { type: "board" }>;

/**
 * The token for this tab. The URL may carry `?token=` (the one `gitask serve` prints) or `?code=` (a one-time code from
 * the browser launcher, exchanged here via POST /api/auth). Either is removed from the address bar; the token is
 * remembered for the tab only.
 */
async function readToken(base: string, keep = ""): Promise<string> {
  let t = "";
  try {
    const q = new URLSearchParams(location.search);
    t = q.get("token") ?? "";
    const code = q.get("code") ?? "";
    if (t || code) history.replaceState(null, "", location.pathname + keep); // multi mode keeps `project` and `view`
    if (!t && code) {
      try {
        const r = await fetch(`${base}/api/auth`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) });
        if (r.ok) t = ((await r.json()) as { token?: string }).token ?? "";
      } catch { /* getBoard reports the 401 */ }
    }
    if (t) {
      try { sessionStorage.setItem("gitask.token", t); } catch { /* blocked */ }
    } else {
      t = sessionStorage.getItem("gitask.token") ?? "";
    }
  } catch { /* no location/storage */ }
  return t;
}

/**
 * Transport for a browser against `gitask serve`: fetch for requests, Server-Sent Events for board pushes.
 * Same Host interface as VS Code; the server validates every message.
 */
export function createHttpHost(base = "", opts: { multi?: boolean } = {}): Host {
  let token = "";
  // Read what the address asks for before the token is taken out of it (that rewrites the address).
  const route = opts.multi ? parseRoute(location.search) : undefined;
  const project = route?.project ?? null;
  const q = (path: string) => scoped(path, project); // no project (plain serve): the path is unchanged
  const ready = readToken(base, opts.multi ? keepQuery(location.search) : "").then((t) => { token = t; });
  const boardSubs = new Set<(b: BoardData) => void>();
  const msgSubs = new Set<(m: Other) => void>();
  let es: EventSource | undefined;
  let last: BoardData | undefined;

  const emitMsg = (m: Other) => { for (const cb of msgSubs) cb(m); };
  const emitBoard = (b: BoardData) => { last = b; for (const cb of boardSubs) cb(b); };
  const headers = (): Record<string, string> => ({ "X-Gitask-Token": token });

  async function connect(): Promise<void> {
    await ready;
    if (es || typeof EventSource === "undefined") return;
    es = new EventSource(`${base}${q(`/api/events?token=${encodeURIComponent(token)}`)}`);
    es.addEventListener("board", (ev) => { try { emitBoard(JSON.parse((ev as MessageEvent<string>).data) as BoardData); } catch { /* ignore a bad frame */ } });
    es.addEventListener("message", (ev) => { try { emitMsg(JSON.parse((ev as MessageEvent<string>).data) as Other); } catch { /* ignore */ } });
    // EventSource reconnects by itself; a fresh board arrives on reconnect.
  }

  async function post(m: WebviewMessage): Promise<void> {
    await ready;
    try {
      const r = await fetch(`${base}${q("/api/message")}`, { method: "POST", headers: { ...headers(), "Content-Type": "application/json", ...(m.type === "setProject" && m.logo ? { "X-Gitask-Upload": "logo" } : m.type === "setCover" && m.cover && "data" in m.cover ? { "X-Gitask-Upload": "cover" } : {}) }, body: JSON.stringify(m) });
      const body = (await r.json().catch(() => ({}))) as { reply?: HostMessage; error?: string };
      if (body.reply && body.reply.type !== "board") emitMsg(body.reply);
      else if (!r.ok) emitMsg({ type: "error", message: body.error ?? `request failed (${r.status})` });
    } catch (e) {
      emitMsg({ type: "error", message: `Cannot reach the GITASK server: ${(e as Error).message}` });
    }
  }

  /** Browsers have no save dialog: fetch the report and hand it to the download manager. */
  async function download(m: Extract<WebviewMessage, { type: "exportReport" }>): Promise<void> {
    await ready;
    try {
      const r = await fetch(`${base}${q("/api/report")}`, { method: "POST", headers: { ...headers(), "Content-Type": "application/json" }, body: JSON.stringify(m) });
      if (!r.ok) {
        const body = (await r.json().catch(() => ({}))) as { error?: string };
        return emitMsg({ type: "reportExported", ok: false, error: body.error ?? `request failed (${r.status})` });
      }
      const name = /filename="([^"]+)"/.exec(r.headers.get("Content-Disposition") ?? "")?.[1] ?? "gitask-report";
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement("a");
      a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      emitMsg({ type: "reportExported", ok: true, path: name });
    } catch (e) {
      emitMsg({ type: "reportExported", ok: false, error: `Cannot reach the GITASK server: ${(e as Error).message}` });
    }
  }

  /** One call to the shared server's management endpoints; never throws. */
  async function call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<{ ok: true; json: T } | { ok: false; error: string }> {
    await ready;
    try {
      const r = await fetch(`${base}${path}`, { method, headers: { ...headers(), ...(body !== undefined ? { "Content-Type": "application/json" } : {}) }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
      const json = (await r.json().catch(() => ({}))) as T & { error?: string };
      return r.ok ? { ok: true, json } : { ok: false, error: json.error ?? `request failed (${r.status})` };
    } catch (e) {
      return { ok: false, error: `Cannot reach the GITASK server: ${(e as Error).message}` };
    }
  }
  const result = async (path: string, body: unknown): Promise<ProjectResult> => {
    const r = await call("POST", path, body);
    return r.ok ? { ok: true } : r;
  };
  const meParam = (): string => {
    try { const me = localStorage.getItem("gitask.me"); return me ? `?me=${encodeURIComponent(me)}` : ""; } catch { return ""; }
  };
  const multi: MultiHost | undefined = route && {
    view: route.view,
    projectId: route.project,
    async listProjects(): Promise<ProjectInfo[]> {
      const r = await call<{ projects: ProjectInfo[] }>("GET", "/api/projects");
      if (!r.ok) throw new Error(r.error);
      return r.json.projects;
    },
    async summaries(me?: string): Promise<HomeData> {
      const r = await call<HomeData>("GET", `/api/home${me ? `?me=${encodeURIComponent(me)}` : meParam()}`);
      if (!r.ok) throw new Error(r.error);
      return r.json;
    },
    setLocalCover: (id, cover) => result("/api/projects/cover", { id, cover }),
    addProject: (path) => result("/api/projects/add", { path }),
    renameProject: (id, name) => result("/api/projects/rename", { id, name }),
    reorderProjects: (ids) => result("/api/projects/reorder", { ids }),
    removeProject: (id) => result("/api/projects/remove", { id }),
    async search(qText) {
      const r = await call<{ results: SearchGroup[] }>("GET", `/api/search?q=${encodeURIComponent(qText.slice(0, 100))}`);
      if (!r.ok) throw new Error(r.error);
      return r.json.results;
    },
    async projectLogoSrc(id, logo) {
      await ready;
      return `${base}/api/logo?token=${encodeURIComponent(token)}&project=${encodeURIComponent(id)}&v=${encodeURIComponent(`${logo.path}|${logo.version ?? ""}`)}`;
    },
    async projectCoverSrc(id, cover) {
      await ready;
      return `${base}/api/cover?token=${encodeURIComponent(token)}&project=${encodeURIComponent(id)}&v=${encodeURIComponent(`${cover.path}|${cover.version ?? ""}`)}`;
    },
    watchHome(me, cb) {
      let es: EventSource | undefined;
      let stopped = false;
      void ready.then(() => {
        if (stopped || typeof EventSource === "undefined") return;
        es = new EventSource(`${base}/api/events?scope=home&token=${encodeURIComponent(token)}${me ? `&me=${encodeURIComponent(me)}` : ""}`);
        es.addEventListener("home", (ev) => { try { cb(JSON.parse((ev as MessageEvent<string>).data) as HomeData); } catch { /* ignore a bad frame */ } });
      });
      return () => { stopped = true; es?.close(); };
    },
    ...(route.view === "board" && route.task ? { taskToOpen: route.task } : {}),
    ...(route.view === "board" && route.customize ? { customize: true } : {}),
    navigate: (to) => location.assign(routeUrl(to)),
  };

  return {
    confirmsDelete: true,
    ...(multi ? { multi } : {}),
    async getBoard() {
      void connect();
      await ready;
      const r = await fetch(`${base}${q("/api/board")}`, { headers: headers() });
      if (!r.ok) throw new Error(r.status === 401 ? (multi ? "Your sign-in for this window is gone: run `gitask open` again." : "Missing or wrong token: open the URL printed by `gitask serve`.") : `server answered ${r.status}`);
      const b = (await r.json()) as BoardData;
      emitBoard(b);
      void post({ type: "ready" }); // the server backfills task ids and contributors once, then pushes a fresh board
      return b;
    },
    send(m) {
      if (m.type === "view") return; // remembered in localStorage (saveState)
      if (m.type === "ready") { void connect(); if (last) queueMicrotask(() => emitBoard(last!)); }
      if (m.type === "exportReport") return void download(m);
      if (m.type === "open") return emitMsg({ type: "error", message: `Open ${m.path} in your editor: a browser cannot open files.` });
      void post(m);
    },
    onBoard(cb) { boardSubs.add(cb); return () => void boardSubs.delete(cb); },
    onMessage(cb) { msgSubs.add(cb); return () => void msgSubs.delete(cb); },
    async coverSrc(cover) {
      await ready;
      return `${base}${q(`/api/cover?token=${encodeURIComponent(token)}`)}&v=${encodeURIComponent(`${cover.path}|${cover.version ?? ""}`)}`;
    },
    async logoSrc(logo) {
      await ready;
      return `${base}${q(`/api/logo?token=${encodeURIComponent(token)}`)}&v=${encodeURIComponent(`${logo.path}|${logo.version ?? ""}`)}`;
    },
    loadState() {
      try { return JSON.parse(localStorage.getItem("gitask.ui") ?? "{}") as UiState; } catch { return {}; }
    },
    saveState(s) {
      try { localStorage.setItem("gitask.ui", JSON.stringify(s)); } catch { /* storage blocked */ }
    },
  };
}
