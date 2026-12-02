// `gitask open [dir]` and `gitask projects`: talk to the shared server (starting it if needed) and open the window.
import { spawn } from "node:child_process";
import { realpathSync } from "node:fs";
import { request } from "node:http";
import { join, resolve } from "node:path";
import { projectSummary } from "gitask-core";
import { launchWindow, type Probe, type Spawner } from "./app-window.ts";
import { openBrowser } from "./open.ts";
import { ProjectStore, resolveProjectPath, type ProjectEntry } from "./projects.ts";
import { gitaskHome, liveServer, pidAlive, probe, readServerState, type ServerState } from "./server-state.ts";

/** Minutes of silence after which a server started by `gitask open` stops. */
export const OPEN_IDLE_MINUTES = 30;

export interface OpenArgs {
  /** Folder to open (default `.`). */
  dir: string;
  /** Tasks folder name (`--dir`, default `Tasks`). */
  tasks?: string;
  home: boolean;
  noApp: boolean;
  browser?: string;
  port?: number;
}

const FLAGS_WITH_VALUE = new Set(["--browser", "--port", "--dir"]);

/** Parse the words after `open`. Unknown flags are an error (so a typo is not taken for a folder). */
export function parseOpenArgs(words: string[]): OpenArgs {
  const out: OpenArgs = { dir: ".", home: false, noApp: false };
  let seenDir = false;
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (w === "--home") out.home = true;
    else if (w === "--no-app") out.noApp = true;
    else if (FLAGS_WITH_VALUE.has(w)) {
      const v = words[++i];
      if (v === undefined || v.startsWith("--")) throw new Error(`${w} needs a value`);
      if (w === "--browser") out.browser = v;
      else if (w === "--dir") {
        if (/[\\/]/.test(v)) throw new Error("--dir is the name of the Tasks folder inside the repo (for example Board), not a path");
        out.tasks = v;
      }
      else {
        const n = Number(v);
        if (!Number.isInteger(n) || n < 0 || n > 65535) throw new Error("--port must be 0-65535");
        out.port = n;
      }
    } else if (w.startsWith("--")) throw new Error(`Unknown option for open: ${w}`);
    else if (seenDir) throw new Error("open takes one folder");
    else { out.dir = w; seenDir = true; }
  }
  return out;
}

export interface OpenDeps {
  version: string;
  /** Start the shared server (detached, in the background) and return once it answers. */
  startServer?: (o: { port?: number; version: string }) => Promise<ServerState>;
  probe?: Probe;
  spawn?: Spawner;
  openDefault?: (url: string) => void;
  log?: (line: string) => void;
}

/** Entry point of the built CLI: this same file, run again as `gitask serve --multi`, detached. */
export async function startDetachedServer(o: { port?: number; version: string }): Promise<ServerState> {
  const script = process.argv[1];
  if (!script) throw new Error("cannot find the gitask program to start the server");
  const args = [script, "serve", "--multi", "--idle-exit", String(OPEN_IDLE_MINUTES), ...(o.port !== undefined ? ["--port", String(o.port)] : [])];
  const child = spawn(process.execPath, args, { detached: true, stdio: "ignore", env: process.env });
  child.on("error", () => undefined);
  child.unref();
  const t0 = Date.now();
  while (Date.now() - t0 < 15_000) {
    await new Promise((r) => setTimeout(r, 100));
    const s = await liveServer(o.version);
    if (s) return s;
  }
  throw new Error("the GITASK server did not start in time. Run `gitask serve --multi` to see why.");
}

function api(s: ServerState, method: string, path: string, body?: unknown): Promise<{ status: number; json: any }> {
  return new Promise((resolveP, reject) => {
    const req = request({ host: "127.0.0.1", port: s.port, method, path, headers: { Host: `127.0.0.1:${s.port}`, "X-Gitask-Token": s.token, ...(body !== undefined ? { "Content-Type": "application/json" } : {}) }, timeout: 10_000 }, (res) => {
      let text = "";
      res.on("data", (c) => { if (text.length < 1_000_000) text += c; });
      res.on("end", () => { let json: unknown; try { json = JSON.parse(text); } catch { /* not json */ } resolveP({ status: res.statusCode ?? 0, json }); });
    });
    req.on("timeout", () => req.destroy(new Error("the GITASK server did not answer")));
    req.on("error", reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

/** A running server of this version, started if there is none. */
async function ensureServer(a: OpenArgs, d: OpenDeps): Promise<ServerState> {
  const live = await liveServer(d.version);
  if (live) return live;
  // A server that crashed leaves a file with a dead pid; liveServer already removed it.
  return (d.startServer ?? startDetachedServer)({ port: a.port, version: d.version });
}

export async function openCmd(a: OpenArgs, d: OpenDeps): Promise<void> {
  const log = d.log ?? ((l: string) => console.log(l));
  // Validate first, so a wrong folder never starts a server. Nothing is created.
  const r = await resolveProjectPath(a.dir, a.tasks);
  const server = await ensureServer(a, d);
  if (a.port !== undefined && a.port !== 0 && a.port !== server.port) log(`Note: GITASK is already running on port ${server.port}; --port only applies when the server starts.`);
  const added = await api(server, "POST", "/api/projects/add", { path: r.root, ...(a.tasks ? { dir: a.tasks } : {}) });
  if (added.status !== 200) throw new Error(added.json?.error ?? `the server refused the project (${added.status})`);
  const code = await api(server, "POST", "/api/code");
  if (code.status !== 200 || typeof code.json?.code !== "string") throw new Error("could not get a sign-in code from the server");
  const id = added.json.project.id as string;
  // The window gets a one-time code, never the token: argv is visible to every local user.
  const url = `http://127.0.0.1:${server.port}/?code=${encodeURIComponent(code.json.code)}${a.home ? "&view=home" : `&project=${id}`}`;
  const how = await launchWindow({
    url, profileDir: join(gitaskHome(), "browser"), browser: a.browser, noApp: a.noApp, probe: d.probe, spawn: d.spawn,
    openDefault: d.openDefault ?? ((u) => openBrowser(u)),
  });
  log(`${added.json.added ? "Added" : "Opened"} ${added.json.project.name} (${r.tasksDir})`);
  log(how.mode === "app" ? `GITASK window opened with ${how.browser}` : "GITASK opened in your default browser");
}

// ---- gitask projects -------------------------------------------------------------------------------------------

/** One entry by name (case-insensitive) or by path (the repo root or its Tasks folder). */
export function findProject(list: ProjectEntry[], what: string): ProjectEntry {
  let real = "";
  try { real = realpathSync(resolve(what)); } catch { /* not a path on disk: match by name only */ }
  const byPath = list.filter((p) => real && (p.root === real || p.tasksDir === real));
  if (byPath.length === 1) return byPath[0];
  const byName = list.filter((p) => p.name.toLowerCase() === what.toLowerCase() || p.id === what);
  if (byName.length === 1) return byName[0];
  if (byName.length > 1) throw new Error(`"${what}" matches ${byName.length} projects (${byName.map((p) => p.root).join(", ")}). Use the path.`);
  throw new Error(`No project "${what}". See \`gitask projects\`.`);
}

/** A running server of any version (a registry edit must never stop one), or undefined. */
async function reachableServer(): Promise<ServerState | undefined> {
  const s = readServerState();
  if (!s || !pidAlive(s.pid)) return undefined;
  const p = await probe(s);
  return p && p.pid === s.pid ? s : undefined;
}

export interface ProjectsDeps {
  version: string;
  store?: ProjectStore;
  log?: (line: string) => void;
  today?: () => string;
}

export async function projectsCmd(words: string[], d: ProjectsDeps): Promise<void> {
  const log = d.log ?? ((l: string) => console.log(l));
  const store = d.store ?? new ProjectStore();
  if (words[0] === "remove") {
    if (!words[1] || words.length > 2) throw new Error("usage: gitask projects remove <name|path>");
    const p = findProject(store.list(), words[1]);
    const live = await reachableServer();
    if (live) {
      const res = await api(live, "POST", "/api/projects/remove", { id: p.id }); // the server also drops its open handler and tells Home
      if (res.status !== 200 && res.status !== 404) throw new Error(res.json?.error ?? "the server could not remove the project");
    }
    store.remove(p.id); // no-op when the server already did it
    log(`Removed ${p.name} from GITASK (${p.root}). No files were touched.`);
    return;
  }
  if (words.length) throw new Error("usage: gitask projects | gitask projects remove <name|path>");
  const list = store.list();
  if (!list.length) { log("No projects yet. Run `gitask open` inside a repo that has a Tasks/ folder."); return; }
  const today = d.today?.() ?? new Date().toLocaleDateString("sv-SE");
  const rows: string[][] = [["NAME", "OPEN", "LATE", "PATH"]];
  for (const p of list) {
    const s = await projectSummary(p.tasksDir, { today }).catch(() => ({ missing: true as const }));
    rows.push(s.missing ? [p.name, "-", "-", `${p.root}  (missing)`] : [p.name, String(s.open), String(s.late), p.root]);
  }
  const w = rows[0].map((_, i) => Math.max(...rows.map((r) => r[i].length)));
  for (const r of rows) log(r.map((c, i) => (i === 1 || i === 2 ? c.padStart(w[i]) : c.padEnd(w[i]))).join("  ").trimEnd());
}

