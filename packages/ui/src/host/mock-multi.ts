// Multi-project fixtures for the mock page (`?multi=1`, dev and `--mode mock` builds only). Same shape as the shared server's answers.
import type { HomeData, HomeProject, MultiHost, ProjectInfo, ProjectResult } from "./types.ts";
import { parseRoute } from "../lib/multi.ts";

const PROJECTS: ProjectInfo[] = [
  { id: "6e54006e4d", name: "GITASK", path: "/Users/dev/GITASK", order: 0, missing: false },
  { id: "a1b2c3d4e5", name: "Acme Web", path: "/Users/dev/acme-web", order: 1, missing: false },
  { id: "0f9e8d7c6b", name: "Mobile App", path: "/Users/dev/mobile", order: 2, missing: false },
  { id: "1122334455", name: "Old Prototype", path: "/Users/dev/old-proto", order: 3, missing: true },
];

const COLS = [["1-backlog", "backlog", "#8b949e"], ["2-todo", "todo", "#d18616"], ["3-in-progress", "in-progress", "#3794ff"], ["4-testing", "testing", "#b180d7"], ["5-done", "done", "#89d185"]] as const;
const ago = (days: number) => new Date(Date.now() - days * 86400000).toISOString();
const day = (offset: number) => new Date(Date.now() + offset * 86400000).toLocaleDateString("sv-SE");

function summary(p: ProjectInfo, i: number): HomeProject {
  if (p.missing) return { id: p.id, name: p.name, path: p.path, order: p.order, missing: true };
  const counts = [[3, 5, 2, 1, 9], [6, 4, 3, 2, 14], [1, 8, 5, 0, 20]][i % 3];
  const open = counts.slice(0, 4).reduce((n, c) => n + c, 0);
  const path = (id: string) => `${p.path}/Tasks/2-todo/${id}.md`;
  return {
    id: p.id, name: p.name, path: p.path, order: p.order, title: p.name,
    ...(i === 0 ? { cover: { type: "color" as const, value: "#0f766e" } } : i === 1 ? { cover: { type: "image" as const, path: "cover-0123456789abcdef.png", position: "center" as const, mime: "image/png", version: "1" } } : {}),
    columns: COLS.map(([id, label, color], k) => ({ id, label, color, count: counts[k], done: k === 4 })),
    open, late: i === 1 ? 3 : 0, dueThisWeek: 2 + i, doneThisWeek: 1 + i,
    people: [{ id: "snlrlong", initials: "SN" }, { id: "ann-roe", initials: "AR" }, { id: "bob-ng", initials: "BN" }].slice(0, 3 - (i % 2)),
    lastActivity: ago(i === 0 ? 0.01 : i * 3),
    myTasks: i === 2 ? [] : [
      { id: `${p.name.slice(0, 3)}-api`, displayId: `T-00${40 + i}`, title: "Wire the API", path: path(`${p.name.slice(0, 3)}-api`), column: "2-todo", due: day(i === 1 ? -4 : 3) },
      { id: `${p.name.slice(0, 3)}-docs`, title: "Write the docs", path: path(`${p.name.slice(0, 3)}-docs`), column: "3-in-progress", due: day(20) },
    ],
  };
}

/** A tiny placeholder picture (a diagonal gradient) so image covers show something on the mock page. */
const MOCK_IMAGE = "data:image/svg+xml;utf8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="120"><defs><linearGradient id="g" x1="0" x2="1"><stop offset="0" stop-color="#6366f1"/><stop offset="1" stop-color="#ec4899"/></linearGradient></defs><rect width="400" height="120" fill="url(#g)"/></svg>');

export function createMockMulti(search: string): MultiHost {
  let list = PROJECTS.map((p) => ({ ...p }));
  const route = parseRoute(search);
  const norm = () => { list = list.map((p, i) => ({ ...p, order: i })); };
  const ok = (): Promise<ProjectResult> => Promise.resolve({ ok: true });
  const fail = (error: string): Promise<ProjectResult> => Promise.resolve({ ok: false, error });
  return {
    view: route.view,
    projectId: route.project,
    ...(route.view === "board" && route.task ? { taskToOpen: route.task } : {}),
    ...(route.view === "board" && route.customize ? { customize: true } : {}),
    listProjects: () => Promise.resolve(list.map((p) => ({ ...p }))),
    summaries: (_me?: string): Promise<HomeData> => {
      const projects = list.map((p, i) => summary(p, i));
      const live = projects.filter((p): p is Extract<HomeProject, { open: number }> => !p.missing);
      return Promise.resolve({ me: "snlrlong", projects, totals: { projects: list.length, open: live.reduce((n, p) => n + p.open, 0), late: live.reduce((n, p) => n + p.late, 0), dueThisWeek: live.length * 2, doneThisWeek: live.length } });
    },
    setLocalCover: (id, cover) => { const p = list.find((x) => x.id === id); if (!p) return fail("unknown project"); if (cover) p.cover = cover; else delete p.cover; return ok(); },
    addProject: (path) => {
      if (!path.startsWith("/")) return fail(`${path} is not a folder`);
      if (path.includes("norepo")) return fail(`${path} is not inside a git repository`);
      if (path.includes("notasks")) return fail("No Tasks/ folder in " + path + ". Run `gitask init` there first.");
      const id = Math.abs([...path].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)).toString(16).padStart(10, "0").slice(0, 10);
      if (list.some((p) => p.id === id)) return ok(); // already registered: nothing changes, like the real server
      list.push({ id, name: path.split("/").filter(Boolean).pop() ?? "project", path, order: list.length, missing: false });
      return ok();
    },
    renameProject: (id, name) => { const p = list.find((x) => x.id === id); if (!p) return fail("unknown project"); p.name = name; return ok(); },
    reorderProjects: (ids) => { list = ids.flatMap((i) => list.find((p) => p.id === i) ?? []); norm(); return ok(); },
    removeProject: (id) => { list = list.filter((p) => p.id !== id); norm(); return ok(); },
    search: (q) => Promise.resolve(q.trim().toLowerCase() ? list.filter((p) => !p.missing).map((p) => ({ project: p.id, name: p.name, tasks: [{ id: "api", displayId: "T-0040", title: `Wire the API (${q})`, column: "2-todo", path: `${p.path}/Tasks/2-todo/api.md` }] })) : []),
    projectLogoSrc: () => Promise.resolve(undefined),
    projectCoverSrc: () => Promise.resolve(MOCK_IMAGE),
    watchHome: (_me, cb) => { let live = true; void createMockMulti(search).summaries().then((d) => { if (live) cb(d); }); return () => { live = false; }; },
    navigate: (to) => { location.search = "home" in to ? "?multi=1&view=home" : `?multi=1&project=${to.project}${to.task ? `&task=${encodeURIComponent(to.task)}` : ""}${to.customize ? "&customize=1" : ""}`; },
  };
}
