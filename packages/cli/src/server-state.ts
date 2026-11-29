// The shared background server's state files in ~/.gitask (override with GITASK_HOME; Windows: %USERPROFILE%\.gitask).
// `server.json` holds the token, so it is written owner-only (0600) in an owner-only folder (0700), by temp file + rename.
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync, chmodSync, openSync, closeSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { request } from "node:http";

export interface ServerState {
  pid: number;
  port: number;
  token: string;
  version: string;
  startedAt: string;
}

export const gitaskHome = (): string => process.env.GITASK_HOME || join(homedir(), ".gitask");
export const serverFile = (): string => join(gitaskHome(), "server.json");

/** Create the home folder (owner-only) and return it. */
export function ensureHome(): string {
  const dir = gitaskHome();
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  try { chmodSync(dir, 0o700); } catch { /* not ours to change, or Windows */ }
  return dir;
}

/** Write a file owner-only, atomically (a reader never sees half a file). */
export function writePrivate(file: string, text: string): void {
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, text, { mode: 0o600 });
  try { chmodSync(tmp, 0o600); } catch { /* Windows */ }
  renameSync(tmp, file);
}

export function writeServerState(s: ServerState): void {
  ensureHome();
  writePrivate(serverFile(), JSON.stringify(s, null, 2) + "\n");
}

const isState = (v: unknown): v is ServerState => {
  const s = v as ServerState | null;
  return typeof s === "object" && s !== null && Number.isInteger(s.pid) && s.pid > 0 && Number.isInteger(s.port) && s.port > 0 && s.port < 65536
    && typeof s.token === "string" && /^[0-9a-f]{64}$/.test(s.token) && typeof s.version === "string" && typeof s.startedAt === "string";
};

/** The state file as written, or undefined when missing or malformed. Does not check that the server is alive. */
export function readServerState(): ServerState | undefined {
  try {
    const v: unknown = JSON.parse(readFileSync(serverFile(), "utf8"));
    return isState(v) ? v : undefined;
  } catch {
    return undefined;
  }
}

/** Delete the state file, but only when it is still ours (`pid` given) so a newer server's file survives. */
export function removeServerState(onlyPid?: number): void {
  if (onlyPid !== undefined && readServerState()?.pid !== onlyPid) return;
  rmSync(serverFile(), { force: true });
}

export const pidAlive = (pid: number): boolean => {
  try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === "EPERM"; }
};

/** `GET /api/health` with the token: what the server at `s.port` says about itself, or undefined when it does not answer as a gitask server. */
export function probe(s: ServerState, timeoutMs = 1500): Promise<{ version: string; pid: number } | undefined> {
  return new Promise((resolve) => {
    const req = request({ host: "127.0.0.1", port: s.port, path: "/api/health", method: "GET", headers: { Host: `127.0.0.1:${s.port}`, "X-Gitask-Token": s.token }, timeout: timeoutMs }, (res) => {
      let body = "";
      res.on("data", (c) => { if (body.length < 4096) body += c; });
      res.on("end", () => {
        try {
          const j = JSON.parse(body) as { ok?: unknown; version?: unknown; pid?: unknown };
          resolve(res.statusCode === 200 && j.ok === true && typeof j.version === "string" && typeof j.pid === "number" ? { version: j.version, pid: j.pid } : undefined);
        } catch { resolve(undefined); }
      });
    });
    req.on("timeout", () => { req.destroy(); resolve(undefined); });
    req.on("error", () => resolve(undefined));
    req.end();
  });
}

export async function healthy(s: ServerState, expectVersion: string, timeoutMs = 1500): Promise<boolean> {
  const p = await probe(s, timeoutMs);
  return !!p && p.version === expectVersion && p.pid === s.pid;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * The running server from `server.json`, or undefined. A file whose pid is dead or whose health check fails is deleted.
 * A server of a different version that proves it is ours (it answered with the token in the file and the same pid) is
 * asked to stop (SIGTERM) first, so an upgrade never leaves the old process running; then the file is deleted.
 */
export async function liveServer(version: string): Promise<ServerState | undefined> {
  const s = readServerState();
  if (!s) { removeServerState(); return undefined; }
  if (pidAlive(s.pid)) {
    const p = await probe(s);
    if (p && p.pid === s.pid) {
      if (p.version === version) return s;
      if (s.pid !== process.pid) try { process.kill(s.pid, "SIGTERM"); } catch { /* already gone */ } // never signal ourselves
      for (let i = 0; i < 30 && pidAlive(s.pid); i++) await sleep(100);
    }
  }
  removeServerState();
  return undefined;
}

/** Run `fn` while holding `~/.gitask/server.lock`, so two clients cannot both start a server. A lock of a dead process or older than 30 s is taken over. */
export async function withStartLock<T>(fn: () => Promise<T>, waitMs = 15_000): Promise<T> {
  ensureHome();
  const file = join(gitaskHome(), "server.lock");
  const t0 = Date.now();
  for (;;) {
    try {
      const fd = openSync(file, "wx", 0o600);
      writeFileSync(fd, String(process.pid));
      closeSync(fd);
      break;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
      let stale = false;
      try {
        const owner = Number(readFileSync(file, "utf8"));
        stale = !pidAlive(owner) || Date.now() - statSync(file).mtimeMs > 30_000;
      } catch { stale = true; }
      if (stale) { rmSync(file, { force: true }); continue; }
      if (Date.now() - t0 > waitMs) throw new Error("Another GITASK start is in progress; try again in a moment.");
      await sleep(50);
    }
  }
  try { return await fn(); } finally { rmSync(file, { force: true }); }
}
