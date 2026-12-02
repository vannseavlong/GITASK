import type { BoardData, Host, UiState } from "./types.ts";
import { createMockMulti } from "./mock-multi.ts";

function task(col: string, id: string, title: string, extra: Record<string, unknown> = {}) {
  return {
    id, title, path: `/fixture/Tasks/${col}/${id}.md`, column: col, fields: {}, prefix: id.split("-")[0],
    subtasks: [], progress: { done: 0, total: 0 }, dependsOn: [], ...extra,
  };
}

export const FIXTURE_PEOPLE = [
  { id: "snlrlong", name: "SNLRLONG", github: "snlrlong", role: "backend" },
  { id: "ann-roe", name: "Ann Roe", github: "annroe", role: "design" },
  { id: "bob-ng", name: "Bob Ng" },
];

/** Deterministic fake git activity for the last year, so the Overview heatmap has something to show. */
function fixtureActivity(): { date: string; count: number }[] {
  const out: { date: string; count: number }[] = [];
  for (let i = 0; i < 365; i++) {
    const v = (i * 7919 + (i % 13) * 31) % 11;
    const dow = new Date(Date.now() - i * 86400000).getUTCDay();
    if (dow === 0 || dow === 6 ? v > 8 : v > 3) out.push({ date: new Date(Date.now() - i * 86400000).toISOString().slice(0, 10), count: v - 2 + (i < 14 ? 3 : 0) });
  }
  return out.reverse();
}

export const FIXTURE: BoardData = {
  dir: "/fixture/Tasks",
  activity: fixtureActivity(),
  people: FIXTURE_PEOPLE,
  github: { repo: "acme/app", project: 3 },
  settings: { staleDays: 14 },
  config: { fields: [{ key: "platform", label: "Platform", multi: false, values: [
    { id: "admin-portal", label: "Admin Portal", color: "#3794ff" }, { id: "app", label: "App", color: "#89d185" }, { id: "landing-page", label: "Landing Page", color: "#d18616" },
  ] }] },
  columns: [
    { id: "1-backlog", label: "backlog", tasks: [task("1-backlog", "Ext-dark-mode", "Dark mode polish", { displayId: "T-0004", tier: "T1", owner: "Ann Roe", due: "2026-11-20", fields: { "started / updated": "2026-10-01 / 2026-10-12" } })] },
    { id: "2-todo", label: "todo", color: "#3794ff", tasks: [
      task("2-todo", "Core-people", "Contributors from git history", { displayId: "T-0035", tier: "T2", owner: "SNLRLONG", due: "2026-11-05", progress: { done: 1, total: 4 }, dependsOn: ["CLI-serve"], subtasks: [
        { section: "Sub-tasks", text: "Read authors from git log", checked: true, line: 9, col: 3, assignee: "ann-roe", lane: "backend", values: { platform: ["admin-portal"] } },
        { section: "Sub-tasks", text: "Merge duplicate emails", checked: false, line: 10, col: 3, assignee: "bob-ng", lane: "backend" },
        { section: "Sub-tasks", text: "Contributor list screen", checked: false, line: 11, col: 3, assignee: "SNLRLONG", lane: "frontend", values: { platform: ["app"] } },
        { section: "Sub-tasks", text: "Empty-state design", checked: false, line: 12, col: 3, lane: "uxui", values: { platform: ["landing-page"] } },
      ], fields: { "started / updated": "2026-10-20 / 2026-10-28" } }),
      task("2-todo", "CLI-serve", "Local web server", { displayId: "T-0040", tier: "T3", owner: "Bob Ng", claimedBy: "agent-7", due: "2026-12-01", values: { platform: ["admin-portal"] } }),
    ] },
    { id: "3-in-progress", label: "in-progress", color: "#cca700", tasks: [
      task("3-in-progress", "Ext-ui-foundation", "React + shadcn shell and Board", { displayId: "T-0037", tier: "T2", owner: "SNLRLONG", due: "2026-11-02", progress: { done: 1, total: 3 }, subtasks: [
        { section: "Sub-tasks", text: "Shell and tabs", checked: true, line: 8, col: 3, assignee: "ann-roe", lane: "frontend" },
        { section: "Sub-tasks", text: "Board cards", checked: false, line: 9, col: 3, assignee: "SNLRLONG", lane: "frontend" },
        { section: "Sub-tasks", text: "Theme tokens", checked: false, line: 10, col: 3, assignee: "bob-ng", lane: "uxui" },
      ], fields: { "started / updated": "2026-10-30 / 2026-10-30" } }),
    ] },
    { id: "4-testing", label: "testing", tasks: [] },
    { id: "5-done", label: "done", color: "#89d185", tasks: [
      task("5-done", "Ext-tab-icon", "Icon on the editor tab", { displayId: "T-0036", tier: "T1", owner: "Ann Roe", progress: { done: 2, total: 2 }, due: "2026-10-25", fields: { "started / updated": "2026-10-22 / 2026-10-25" } }),
    ] },
  ],
} as unknown as BoardData;

/** In-memory host with a fixture board, used by `vite --mode mock` to look at the UI in a plain browser. */
const BODY = (t: { title: string; subtasks: { text: string; checked: boolean }[] }) =>
  `# ${t.title}\n\n## Goal\nShow **who** works on the repo. See [docs](https://example.com/docs) and [bad](javascript:alert(1)).\n\n<script>alert(1)</script>\n\n## Done when\n${t.subtasks.map((s) => `- [${s.checked ? "x" : " "}] ${s.text}`).join("\n")}\n`;

const REPORT_FIXTURE = (from: string, to: string) => `<!doctype html><html><head><meta charset="utf-8"><title>Report</title><style>body{font:14px sans-serif;margin:16px}th,td{padding:4px 8px;text-align:left}</style></head><body><h1>Done report</h1><p>${from || "start"} to ${to || "end"}</p><table><tr><th>Person</th><th>Tasks</th></tr><tr><td>samlee</td><td>3</td></tr><tr><td>ann</td><td>1</td></tr></table></body></html>`;

const slug = (title: string) => title.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "new-task";

const MOCK_LOGO = `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="12" fill="#0969da"/><path d="M18 34l10 10 18-24" fill="none" stroke="#fff" stroke-width="7"/></svg>')}`;

/** Mock project header; `?align=&size=&logo=&title=&project=none` in the page URL picks the layout to look at. */
function mockProject(): BoardData["project"] {
  const q = typeof location === "undefined" ? new URLSearchParams() : new URLSearchParams(location.search);
  if (q.get("project") === "none") return undefined;
  const pick = <T extends string>(k: string, ok: readonly T[], d: T): T => (ok.includes(q.get(k) as T) ? (q.get(k) as T) : d);
  return {
    title: "Acme Platform", subtitle: "Roadmap and delivery board for the whole team",
    logo: q.get("logo") === "missing" ? undefined : { path: "assets/logo.svg", mime: "image/svg+xml" },
    layout: { align: pick("align", ["left", "center", "right"], "left"), size: pick("size", ["sm", "md", "lg"], "md"), logoPosition: pick("logo", ["left", "top", "right", "hidden"], "left") },
  };
}

function mockSprints(board: BoardData): void {
  const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
  board.sprints = {
    config: { lengthDays: 14, estimate: "points", doneColumns: ["5-done"], unfinished: "backlog", resetStatus: "2-todo" },
    list: [
      { id: "S1", name: "Sprint 1", path: "/fixture/Tasks/_sprints/S1.md", state: "closed", start: day(-19), end: day(-6) },
      { id: "S2", name: "Sprint 2", path: "/fixture/Tasks/_sprints/S2.md", state: "active", start: day(-5), end: day(8), goal: "Ship sprint planning", capacity: 20 },
    ],
    active: "S2",
  };
  const pick: Record<string, [string, number]> = { "Core-people": ["S2", 5], "CLI-serve": ["S2", 3], "Ext-ui-foundation": ["S2", 8], "Ext-tab-icon": ["S2", 2] };
  for (const t of board.columns.flatMap((c) => c.tasks)) if (pick[t.id]) [t.sprint, t.estimate] = pick[t.id];
}

export function createMockHost(): Host {
  const board: BoardData = structuredClone(FIXTURE);
  board.project = mockProject();
  if (typeof location !== "undefined" && new URLSearchParams(location.search).get("sprint")) mockSprints(board);
  const subs = new Set<(b: BoardData) => void>();
  const msgSubs = new Set<Parameters<Host["onMessage"]>[0]>();
  const find = (path: string) => board.columns.flatMap((c) => c.tasks).find((t) => t.path === path);
  const emit = () => { for (const cb of subs) cb(structuredClone(board)); };
  // `?view=board&platform=app,landing-page&expand=1` opens the page on a view with a field filter (and sub-tasks open) to look at.
  const qs = typeof location === "undefined" ? new URLSearchParams() : new URLSearchParams(location.search);
  const paths = board.columns.flatMap((c) => c.tasks.map((t) => t.path));
  let state: UiState = {
    ...(qs.get("view") ? { view: qs.get("view")! } : {}),
    ...(qs.get("platform") ? { fields: { platform: qs.get("platform")!.split(",") } } : {}),
    ...(qs.get("expand") ? { board: { expanded: paths }, list: { expanded: paths } } : {}),
  };
  const logos = new Map<string, string>();
  return {
    confirmsDelete: true,
    getBoard: () => Promise.resolve(structuredClone(board)),
    send(m) {
      if (m.type === "ready") queueMicrotask(emit);
      if (m.type === "readTask") {
        const t = find(m.path);
        for (const cb of msgSubs) cb(t ? { type: "taskBody", path: m.path, text: BODY(t) } : { type: "taskBody", path: m.path, error: "not found" });
      }
      if (m.type === "githubPlan") {
        const issues = board.columns.filter((c) => !/done/.test(c.id)).flatMap((c) => c.tasks).map((t, i) => ({ taskId: t.id, title: t.title, action: (i % 2 ? "update" : "create") as "create" | "update", issue: i % 2 ? 40 + i : undefined, state: "open" as const, assignees: t.owner === "Ann Roe" ? ["annroe"] : t.owner === "SNLRLONG" ? ["snlrlong"] : [], subIssues: t.subtasks.slice(0, 2).map((s) => ({ title: s.text, state: s.checked ? "closed" as const : "open" as const, assignees: [] })) }));
        for (const cb of msgSubs) cb({ type: "githubPlanResult", plan: { repo: "acme/app", hash: "0".repeat(64), project: 3, issues, notify: [{ login: "annroe", name: "Ann Roe", tasks: ["Ext-dark-mode"] }, { login: "snlrlong", name: "SNLRLONG", tasks: ["Core-people", "Ext-ui-foundation"] }], warnings: ['Bob Ng has no GitHub name; skipped (set "github" for them in Tasks/gitask.json).'] } });
      }
      if (m.type === "githubSync") for (const cb of msgSubs) cb({ type: "githubSyncResult", ok: true, summary: "Synced 3 task(s) to acme/app (2 new issue(s)).", warnings: [] });
      if (m.type === "previewReport") { const r = m.options; for (const cb of msgSubs) cb({ type: "reportPreview", html: REPORT_FIXTURE(r.from, r.to) }); }
      if (m.type === "exportReport") for (const cb of msgSubs) cb({ type: "reportExported", ok: true, path: `gitask-report-${m.options.from}_${m.options.to}.${m.format}` });
      if (m.type === "toggleSubtask") { const st = find(m.path)?.subtasks[m.index]; if (st) { st.checked = !st.checked; emit(); } }
      if (m.type === "addSubtask") {
        const t = find(m.path);
        if (t) {
          const line = Math.max(7, ...t.subtasks.map((x) => x.line)) + 1;
          t.subtasks.push({ section: "Sub-tasks", text: m.text, checked: false, line, col: 3, assignee: m.assignee, lane: m.lane });
          t.progress = { done: t.subtasks.filter((x) => x.checked).length, total: t.subtasks.length };
          emit();
        }
      }
      if (m.type === "setSubtaskAssignee" || m.type === "setSubtaskLane") {
        const st = find(m.path)?.subtasks[m.index];
        if (st && st.line === m.line) {
          if (m.type === "setSubtaskAssignee") st.assignee = m.assignee ?? undefined;
          else st.lane = m.lane ?? undefined;
          emit();
        }
      }
      if (m.type === "setTaskField") {
        const t = find(m.path);
        if (t) { t.values = { ...(t.values ?? {}) }; if (m.ids.length) t.values[m.key] = m.ids; else delete t.values[m.key]; emit(); }
      }
      if (m.type === "setSubtaskField") {
        const st = find(m.path)?.subtasks[m.index];
        if (st && st.line === m.line) { st.values = { ...(st.values ?? {}) }; if (m.ids.length) st.values[m.key] = m.ids; else delete st.values[m.key]; emit(); }
      }
      if (m.type === "editTask") {
        const t = find(m.path), p = m.patch;
        if (t) {
          if (p.title !== undefined) t.title = p.title;
          if (p.due !== undefined) t.due = p.due ?? undefined;
          if (p.tier !== undefined) t.tier = p.tier ?? undefined;
          if (p.owner !== undefined) t.owner = p.owner === null ? undefined : board.people?.find((x) => x.id === p.owner)?.name ?? p.owner;
          if (p.claimedBy !== undefined) t.claimedBy = p.claimedBy ?? undefined;
          emit();
        }
      }
      if (m.type === "editSubtask") {
        const st = find(m.path)?.subtasks[m.index];
        if (st && st.line === m.line) {
          if (m.text !== undefined) st.text = m.text;
          if (m.assignee !== undefined) st.assignee = m.assignee ?? undefined;
          if (m.lane !== undefined) st.lane = m.lane ?? undefined;
          emit();
        }
      }
      if (m.type === "deleteSubtask") {
        const t = find(m.path);
        if (t && t.subtasks[m.index]?.line === m.line && m.confirmed) {
          t.subtasks.splice(m.index, 1);
          t.progress = { done: t.subtasks.filter((x) => x.checked).length, total: t.subtasks.length };
          emit();
        }
      }
      if (m.type === "move") {
        const from = board.columns.find((c) => c.tasks.some((t) => t.path === m.path));
        const to = board.columns.find((c) => c.id === m.to);
        const t = from?.tasks.find((x) => x.path === m.path);
        if (from && to && t) { from.tasks = from.tasks.filter((x) => x !== t); t.column = to.id; to.tasks.push(t); emit(); }
      }
      if (m.type === "setOwner") {
        const t = find(m.path), p = board.people?.find((x) => x.id === m.person);
        if (t && (m.person === null || p)) { t.owner = p?.name; emit(); }
      }
      if (m.type === "addPerson") {
        const id = m.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
        if (id && board.people && !board.people.some((x) => x.id === id)) board.people.push({ id, name: m.name });
        const t = m.path ? find(m.path) : undefined;
        if (t) t.owner = m.name;
        emit();
      }
      if (m.type === "deleteImpact") for (const cb of msgSubs) cb({ type: "deleteImpact", path: m.path, impact: "recoverable", detail: "The file is removed and the removal is committed, so it can be restored from git history." });
      if (m.type === "deleteTask") { for (const c of board.columns) c.tasks = c.tasks.filter((t) => t.path !== m.path); emit(); }
      if (m.type === "deleteColumn") { board.columns = board.columns.filter((c) => c.id !== m.column); emit(); }
      if (m.type === "addColumn") {
        const ids = board.columns.map((c) => c.id);
        // Mock only: the real rules live in core `validateStatusName`.
        const slugged = String(m.name).trim().toLowerCase().replace(/[ -]+/g, "-");
        const bad = !/^[A-Za-z0-9][A-Za-z0-9 -]*$/.test(String(m.name).trim()) ? "Use only letters (A-Z), digits, spaces and hyphens." : ids.some((i) => i.replace(/^\d+-/, "") === slugged) ? `A status named "${slugged}" already exists (names are compared ignoring case).` : "";
        if (bad) { for (const cb of msgSubs) cb({ type: "columnAdded", ok: false, error: bad }); return; }
        const v = { slug: slugged };
        const nums = ids.map((i) => parseInt(i, 10));
        const afterIdx = m.after ? ids.indexOf(m.after) : -1;
        const n = afterIdx >= 0 ? nums[afterIdx] + 1 : Math.max(0, ...nums) + 1;
        if (nums.includes(n)) { for (const cb of msgSubs) cb({ type: "columnAdded", ok: false, error: "There is no free number after that status." }); return; }
        const col = { id: `${n}-${v.slug}`, label: v.slug, ...(m.color ? { color: m.color } : {}), tasks: [] };
        board.columns.splice(afterIdx >= 0 ? afterIdx + 1 : board.columns.length, 0, col);
        emit();
        for (const cb of msgSubs) cb({ type: "columnAdded", ok: true, column: col.id });
      }
      if (m.type === "new") {
        const id = m.id ?? slug(m.title ?? "new-task");
        const col = board.columns.find((c) => c.id === m.column);
        if (!col) { for (const cb of msgSubs) cb({ type: "error", message: `unknown column ${m.column}` }); return; }
        if (col.tasks.some((t) => t.id === id)) { for (const cb of msgSubs) cb({ type: "error", message: `Task ${id} already exists` }); return; }
        col.tasks.push({ id, title: m.title ?? id, path: `/fixture/Tasks/${m.column}/${id}.md`, column: col.id, fields: {}, prefix: id.split("-")[0], subtasks: [], progress: { done: 0, total: 0 }, dependsOn: [] });
        emit();
      }
      if (m.type === "setProject" && typeof location !== "undefined" && new URLSearchParams(location.search).get("saveError")) { for (const cb of msgSubs) cb({ type: "projectSaved", ok: false, error: "could not save the project header: mock failure" }); return; }
      if (m.type === "setProject") {
        const p = board.project ?? { layout: { align: "left" as const, size: "md" as const, logoPosition: "left" as const } };
        if (m.title !== undefined) p.title = m.title ?? undefined;
        if (m.subtitle !== undefined) p.subtitle = m.subtitle ?? undefined;
        if (m.layout) p.layout = { ...p.layout, ...m.layout };
        if (m.logo === null) p.logo = undefined;
        else if (m.logo) { const path = `logo-${m.logo.name}`; logos.set(path, `data:${m.logo.name.endsWith(".svg") ? "image/svg+xml" : "image/png"};base64,${m.logo.data}`); p.logo = { path, mime: "image/png" }; }
        board.project = p.title || p.subtitle || p.logo ? p : undefined;
        emit();
        for (const cb of msgSubs) cb({ type: "projectSaved", ok: true });
      }
      if (m.type === "setCover") {
        const p = board.project ?? { layout: { align: "left" as const, size: "md" as const, logoPosition: "left" as const } };
        const c = m.cover;
        if (c === null) p.cover = undefined;
        else if (c.type === "color") p.cover = { type: "color", value: c.value };
        else if ("data" in c) p.cover = { type: "image", path: `cover-${c.name}`, position: c.position ?? "center", mime: "image/png", version: String(Date.now()) };
        else if (p.cover?.type === "image") p.cover = { ...p.cover, position: c.position };
        board.project = p.title || p.subtitle || p.logo || p.cover ? p : undefined;
        emit();
        for (const cb of msgSubs) cb({ type: "coverSaved", ok: true });
      }
      if (m.type === "setColumnColor") { const c = board.columns.find((x) => x.id === m.column); if (c) { c.color = m.color ?? undefined; emit(); } }
    },
    onBoard(cb) { subs.add(cb); return () => void subs.delete(cb); },
    onMessage(cb) { msgSubs.add(cb); return () => void msgSubs.delete(cb); },
    logoSrc: (l) => Promise.resolve(logos.get(l.path) ?? MOCK_LOGO),
    coverSrc: () => Promise.resolve(MOCK_LOGO),
    loadState: () => state,
    saveState: (s) => { state = s; },
    ...(typeof location !== "undefined" && new URLSearchParams(location.search).get("multi") === "1" ? { multi: createMockMulti(location.search) } : {}),
  };
}
