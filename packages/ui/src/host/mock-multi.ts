// Multi-project fixtures for the mock page (`?multi=1`, dev and `--mode mock` builds only). Same shape as the shared server's answers.
import type { HomeData, HomeProject, MultiHost, ProjectInfo, ProjectResult } from "./types.ts";
import { parseRoute } from "../lib/multi.ts";

const PROJECTS: ProjectInfo[] = [
  { id: "6e54006e4d", name: "GITASK", path: "/Users/dev/GITASK", order: 0, missing: false },
  { id: "a1b2c3d4e5", name: "Acme Web", path: "/Users/dev/acme-web", order: 1, missing: false },
  { id: "0f9e8d7c6b", name: "Mobile App", path: "/Users/dev/mobile", order: 2, missing: false },
  { id: "1122334455", name: "Old Prototype", path: "/Users/dev/old-proto", order: 3, missing: true },
];

function summary(p: ProjectInfo, open: number): HomeProject {
  if (p.missing) return { id: p.id, name: p.name, path: p.path, order: p.order, missing: true };
  return {
    id: p.id, name: p.name, path: p.path, order: p.order, title: p.name,
    columns: [{ id: "1-backlog", label: "backlog", count: 3, done: false }, { id: "2-todo", label: "todo", count: open - 3, done: false }, { id: "5-done", label: "done", count: 6, done: true }],
    open, late: open % 3, dueThisWeek: 2, doneThisWeek: 1, people: [{ id: "ann-roe", initials: "AR" }], myTasks: [],
  };
}

export function createMockMulti(search: string): MultiHost {
  let list = PROJECTS.map((p) => ({ ...p }));
  const route = parseRoute(search);
  const norm = () => { list = list.map((p, i) => ({ ...p, order: i })); };
  const ok = (): Promise<ProjectResult> => Promise.resolve({ ok: true });
  const fail = (error: string): Promise<ProjectResult> => Promise.resolve({ ok: false, error });
  return {
    view: route.view,
    projectId: route.project,
    listProjects: () => Promise.resolve(list.map((p) => ({ ...p }))),
    summaries: (): Promise<HomeData> => {
      const projects = list.map((p, i) => summary(p, 8 + i * 4));
      const live = projects.filter((p): p is Extract<HomeProject, { open: number }> => !p.missing);
      return Promise.resolve({ projects, totals: { projects: list.length, open: live.reduce((n, p) => n + p.open, 0), late: live.reduce((n, p) => n + p.late, 0), dueThisWeek: live.length * 2, doneThisWeek: live.length } });
    },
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
    navigate: (to) => { location.search = "home" in to ? "?multi=1&view=home" : `?multi=1&project=${to.project}`; },
  };
}
