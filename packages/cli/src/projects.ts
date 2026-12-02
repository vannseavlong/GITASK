// The project registry of the shared server: `~/.gitask/projects.json`, and the one validator that decides whether a
// path may become a project (used by `gitask open` and by `POST /api/projects/add`).
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { closeSync, lstatSync, openSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, isAbsolute, join, relative, resolve } from "node:path";
import { promisify } from "node:util";
import { isColor, repoRoot } from "gitask-core";
import { ensureHome, gitaskHome, pidAlive, writePrivate } from "./server-state.ts";

const run = promisify(execFile);

export interface LocalCover { type: "color"; value: string }

export interface ProjectEntry {
  id: string;
  name: string;
  /** Repo root (real path). */
  root: string;
  /** Absolute Tasks directory (real path). */
  tasksDir: string;
  addedAt: string;
  order: number;
  /** Colour kept on this machine only; wins over the repo's cover when set. */
  cover?: LocalCover;
}

export const projectsFile = (): string => join(gitaskHome(), "projects.json");

/** Stable id for a project: first 10 hex of sha256 of its real root and Tasks folder. */
export const projectId = (root: string, tasksDir: string): string => createHash("sha256").update(`${root}\0${tasksDir}`).digest("hex").slice(0, 10);

export const MAX_NAME = 80;
const cleanName = (v: unknown): string | undefined => {
  if (typeof v !== "string") return undefined;
  const t = v.replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, " ").replace(/\s+/g, " ").trim();
  return t && [...t].length <= MAX_NAME ? t : undefined;
};

export class ProjectError extends Error {
  readonly status: number;
  constructor(message: string, status = 400) { super(message); this.status = status; }
}

export interface Resolved { root: string; tasksDir: string; name: string }

/**
 * Turn what a user typed into a project: the folder must exist and be inside a git repo; its Tasks folder (`tasksName`,
 * default `Tasks`, one plain segment) must exist inside that repo and must not be a symlink. Nothing is created.
 */
export async function resolveProjectPath(input: string, tasksName = "Tasks"): Promise<Resolved> {
  if (typeof input !== "string" || !input.trim() || input.includes("\0") || input.length > 4096) throw new ProjectError("path must be a folder path");
  if (!/^[^/\\:*?"<>|\0]{1,100}$/.test(tasksName) || tasksName.startsWith(".") || tasksName.toLowerCase() === "node_modules") throw new ProjectError("tasks folder must be one plain folder name");
  const start = resolve(input.trim());
  let real: string;
  try {
    real = realpathSync(start);
    if (!statSync(real).isDirectory()) throw new Error("not a folder");
  } catch {
    throw new ProjectError(`${start} is not a folder`);
  }
  const root = await repoRoot(real);
  if (!root) throw new ProjectError(`${real} is not inside a git repository`);
  const realRoot = realpathSync(root);
  const tasks = join(realRoot, tasksName);
  let st;
  try { st = lstatSync(tasks); } catch { throw new ProjectError(`No ${tasksName}/ folder in ${realRoot}. Run \`gitask init\` there first.`); }
  if (st.isSymbolicLink() || !st.isDirectory()) throw new ProjectError(`${tasks} is not a plain folder`);
  const realTasks = realpathSync(tasks);
  const rel = relative(realRoot, realTasks);
  if (!rel || rel.startsWith("..") || isAbsolute(rel)) throw new ProjectError(`${tasks} is outside the repository`);
  return { root: realRoot, tasksDir: realTasks, name: basename(realRoot) };
}

/** Run a read-modify-write of projects.json while holding `projects.lock` (the CLI and the server both write it). Synchronous; a lock of a dead process or older than 10 s is taken over. */
function withRegistryLock<T>(fn: () => T): T {
  ensureHome();
  const file = join(gitaskHome(), "projects.lock");
  const wait = new Int32Array(new SharedArrayBuffer(4));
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
      try { stale = !pidAlive(Number(readFileSync(file, "utf8"))) || Date.now() - statSync(file).mtimeMs > 10_000; } catch { stale = true; }
      if (stale) { rmSync(file, { force: true }); continue; }
      if (Date.now() - t0 > 5000) throw new ProjectError("the project list is busy; try again", 503);
      Atomics.wait(wait, 0, 0, 25);
    }
  }
  try { return fn(); } finally { rmSync(file, { force: true }); }
}

/** The registry. Reads the file on every call (the CLI and the server both change it); writes are atomic and owner-only. */
export class ProjectStore {
  list(): ProjectEntry[] {
    let v: unknown;
    try { v = JSON.parse(readFileSync(projectsFile(), "utf8")); } catch { return []; }
    if (!Array.isArray(v)) return [];
    const out: ProjectEntry[] = [];
    for (const e of v as Partial<ProjectEntry>[]) {
      if (!e || typeof e.id !== "string" || !/^[0-9a-f]{10}$/.test(e.id) || typeof e.root !== "string" || typeof e.tasksDir !== "string" || typeof e.name !== "string") continue;
      const entry: ProjectEntry = { id: e.id, name: cleanName(e.name) ?? basename(e.root), root: e.root, tasksDir: e.tasksDir, addedAt: typeof e.addedAt === "string" ? e.addedAt : "", order: Number.isFinite(e.order) ? Number(e.order) : out.length };
      if (e.cover?.type === "color" && isColor(e.cover.value)) entry.cover = { type: "color", value: e.cover.value.toLowerCase() };
      out.push(entry);
    }
    return out.sort((a, b) => a.order - b.order).map((p, i) => ({ ...p, order: i }));
  }

  private save(list: ProjectEntry[]): void {
    ensureHome();
    writePrivate(projectsFile(), JSON.stringify(list.map((p, i) => ({ ...p, order: i })), null, 2) + "\n");
  }

  get(id: string): ProjectEntry | undefined {
    return this.list().find((p) => p.id === id);
  }

  /** Register a project (idempotent: the same root and Tasks folder keeps its name, order and cover). */
  async add(path: string, tasksName?: string): Promise<{ project: ProjectEntry; added: boolean }> {
    const r = await resolveProjectPath(path, tasksName);
    const id = projectId(r.root, r.tasksDir);
    return withRegistryLock(() => {
      const list = this.list();
      const have = list.find((p) => p.id === id);
      if (have) return { project: have, added: false };
      const project: ProjectEntry = { id, name: r.name, root: r.root, tasksDir: r.tasksDir, addedAt: new Date().toISOString(), order: list.length };
      this.save([...list, project]);
      return { project, added: true };
    });
  }

  remove(id: string): boolean {
    return withRegistryLock(() => {
      const list = this.list();
      if (!list.some((p) => p.id === id)) return false;
      this.save(list.filter((p) => p.id !== id));
      return true;
    });
  }

  rename(id: string, name: unknown): ProjectEntry {
    const n = cleanName(name);
    if (!n) throw new ProjectError(`name must be 1 to ${MAX_NAME} characters`);
    return withRegistryLock(() => {
      const list = this.list();
      const p = list.find((x) => x.id === id);
      if (!p) throw new ProjectError("unknown project", 404);
      p.name = n;
      this.save(list);
      return p;
    });
  }

  /** `ids` must be exactly the registered ids, each once, in the new order. */
  reorder(ids: unknown): void {
    withRegistryLock(() => {
      const list = this.list();
      if (!Array.isArray(ids) || ids.length !== list.length || new Set(ids).size !== ids.length || !ids.every((i) => list.some((p) => p.id === i))) throw new ProjectError("ids must list every project exactly once");
      this.save((ids as string[]).map((i) => list.find((p) => p.id === i)!));
    });
  }

  /** Set or clear the colour kept on this machine only. */
  setLocalCover(id: string, cover: unknown): ProjectEntry {
    return withRegistryLock(() => {
      const list = this.list();
      const p = list.find((x) => x.id === id);
      if (!p) throw new ProjectError("unknown project", 404);
      if (cover === null) delete p.cover;
      else {
        const c = cover as { type?: unknown; value?: unknown } | undefined;
        if (!c || typeof c !== "object" || Object.keys(c).some((k) => k !== "type" && k !== "value") || c.type !== "color" || !isColor(c.value)) throw new ProjectError("a local cover must be { type: \"color\", value: \"#rrggbb\" }");
        p.cover = { type: "color", value: c.value.toLowerCase() };
      }
      this.save(list);
      return p;
    });
  }
}

/** `git config user.name` of a repo, for matching "me" against the people list. Empty when unset. */
export async function gitUserName(root: string): Promise<string> {
  try {
    return (await run("git", ["config", "user.name"], { cwd: root, timeout: 3000 })).stdout.trim();
  } catch {
    return "";
  }
}
