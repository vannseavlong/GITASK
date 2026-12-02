// Pure helpers for multi-project mode (`gitask open`): which project and view the URL asks for, and how requests are scoped.
// No DOM here, so the rules are tested in packages/vscode/test.

export const PROJECT_ID = /^[0-9a-f]{10}$/;

/** `task` (a task file path to open in the detail panel) and `customize` (open "Customize header") are one-shot hints for the first load of a board. */
export type Route = { view: "board"; project: string; task?: string; customize?: true } | { view: "home"; project: null };

/** What the address asks for. `?view=home` is Home; `?project=<id>` is that project's board; anything else is Home. A malformed id is ignored. */
export function parseRoute(search: string): Route {
  const q = new URLSearchParams(search);
  const p = q.get("project") ?? "";
  if (q.get("view") !== "home" && PROJECT_ID.test(p)) {
    const task = q.get("task") ?? "";
    return { view: "board", project: p, ...(task && task.length <= 1024 && !/[\u0000-\u001f]/.test(task) ? { task } : {}), ...(q.get("customize") === "1" ? { customize: true as const } : {}) };
  }
  return { view: "home", project: null };
}

/** The query string to leave in the address bar once the sign-in `code` or `token` is used: only `project` and `view` stay. */
export function keepQuery(search: string): string {
  const q = new URLSearchParams(search);
  const out = new URLSearchParams();
  const view = q.get("view");
  const project = q.get("project") ?? "";
  if (view === "home") out.set("view", "home");
  else if (PROJECT_ID.test(project)) out.set("project", project);
  const s = out.toString();
  return s ? `?${s}` : "";
}

/** `path` (no `#fragment`) with `project=<id>` appended, or unchanged when there is no project (single-project mode). */
export function scoped(path: string, project: string | null): string {
  if (!project) return path;
  return `${path}${path.includes("?") ? "&" : "?"}project=${encodeURIComponent(project)}`;
}

/** Where a click on Home or on a project goes. */
export type NavTarget = { home: true } | { project: string; task?: string; customize?: true };
export const routeUrl = (to: NavTarget): string =>
  "home" in to ? "/?view=home" : `/?project=${encodeURIComponent(to.project)}${to.task ? `&task=${encodeURIComponent(to.task)}` : ""}${to.customize ? "&customize=1" : ""}`;

/** A new order of `ids` with `id` moved one place up (-1) or down (+1); the same array content when it cannot move. */
export function moveId(ids: readonly string[], id: string, dir: -1 | 1): string[] {
  const i = ids.indexOf(id);
  const j = i + dir;
  const out = [...ids];
  if (i < 0 || j < 0 || j >= out.length) return out;
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

/** Trimmed project name for a rename, or an error message. */
export function checkName(v: string, max = 80): { ok: true; name: string } | { ok: false; error: string } {
  const name = v.replace(/\s+/g, " ").trim();
  if (!name) return { ok: false, error: "Enter a name." };
  if ([...name].length > max) return { ok: false, error: `Use at most ${max} characters.` };
  return { ok: true, name };
}
