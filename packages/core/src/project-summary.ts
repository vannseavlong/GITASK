// What the Home page shows for one project. Pure reads: never writes; an unreadable board is reported as missing.
import { loadBoard } from "./board.ts";
import { lastCommitTime, repoRoot } from "./git.ts";
import { readPeople, personId } from "./people.ts";
import { gitDoneDate, inBatches, inReportRange, isDoneColumn, reportDate, resolver } from "./report.ts";
import type { Board, ProjectCover, ProjectLogo, Task } from "./types.ts";
import type { Person } from "./people.ts";

export interface SummaryColumn {
  id: string;
  label: string;
  color?: string;
  count: number;
  done: boolean;
}

/** Ids and initials only, never an email. */
export interface SummaryPerson {
  id: string;
  initials: string;
}

export interface MyTask {
  /** Task file id (`Core-x`). */
  id: string;
  displayId?: string;
  title: string;
  path: string;
  column: string;
  /** Due date of the task (a sub-task uses its task's). */
  due?: string;
  /** Set when the row is an unchecked sub-task assigned to `me`; a task `me` owns and has sub-tasks on appears once as a task row and once per sub-task. */
  subtask?: { text: string; line: number };
}

export interface ProjectSummary {
  missing?: false;
  title?: string;
  logo?: ProjectLogo;
  cover?: ProjectCover;
  columns: SummaryColumn[];
  open: number;
  late: number;
  dueThisWeek: number;
  doneThisWeek: number;
  people: SummaryPerson[];
  /** ISO time of the newest commit touching the Tasks folder. */
  lastActivity?: string;
  myTasks: MyTask[];
}

export interface MissingSummary {
  missing: true;
}

export interface SummaryOptions {
  /** Who "my tasks" are for: a person id, name or GitHub login (e.g. `git config user.name`). */
  me?: string;
  /** `YYYY-MM-DD`. The week runs Monday to Sunday around it. */
  today: string;
}

const DAY = 86_400_000;
const dayNo = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / DAY;
const fromDayNo = (n: number) => new Date(n * DAY).toISOString().slice(0, 10);

/** Monday and Sunday (inclusive) of the week containing `today`. */
export function weekOf(today: string): { start: string; end: string } {
  const n = dayNo(today);
  const dow = (new Date(n * DAY).getUTCDay() + 6) % 7; // Monday = 0
  return { start: fromDayNo(n - dow), end: fromDayNo(n - dow + 6) };
}

export function initialsOf(name: string): string {
  const words = name.trim().split(/[\s._-]+/).filter(Boolean).map((w) => Array.from(w)); // code points, not UTF-16 units
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return (words[0] ?? ["?"]).slice(0, 2).join("").toUpperCase();
}

/** Done = the folders `report.ts` treats as done; only when none exists, the sprint config's done columns. */
function doneIds(board: Board): Set<string> {
  const byRule = board.columns.filter((c) => isDoneColumn(c.id)).map((c) => c.id);
  return new Set(byRule.length ? byRule : (board.sprints?.config.doneColumns ?? []));
}

function updatedDate(task: Task): string {
  const raw = task.fields["started / updated"];
  if (typeof raw !== "string") return "";
  const parts = raw.split("/");
  return reportDate(parts[parts.length - 1]);
}

const byDue = (a: MyTask, b: MyTask) =>
  (a.due ?? "9999-99-99").localeCompare(b.due ?? "9999-99-99") || a.id.localeCompare(b.id) || (a.subtask?.line ?? 0) - (b.subtask?.line ?? 0);

export async function projectSummary(dir: string, opts: SummaryOptions): Promise<ProjectSummary | MissingSummary> {
  const today = reportDate(opts.today);
  if (!today) throw new TypeError("projectSummary: today must be a real YYYY-MM-DD date");
  let board: Board;
  try {
    board = await loadBoard(dir);
  } catch {
    return { missing: true };
  }
  const done = doneIds(board);
  const week = weekOf(today);
  const roster: Person[] = await readPeople(dir);
  const who = resolver(roster);
  const me = opts.me?.trim() ? who(opts.me).key : undefined;

  let open = 0, late = 0, dueThisWeek = 0, doneThisWeek = 0;
  const myTasks: MyTask[] = [];
  const doneTasks: Task[] = [];
  for (const col of board.columns) {
    const isDone = done.has(col.id);
    for (const t of col.tasks) {
      if (isDone) { doneTasks.push(t); continue; }
      open++;
      if (t.due && t.due < today) late++;
      else if (t.due && t.due >= today && t.due <= week.end) dueThisWeek++;
      if (!me) continue;
      const base = { id: t.id, ...(t.displayId ? { displayId: t.displayId } : {}), title: t.title, path: t.path, column: col.id, ...(t.due ? { due: t.due } : {}) };
      if (t.owner && who(t.owner).key === me) myTasks.push(base);
      for (const s of t.subtasks) if (!s.checked && s.assignee && who(s.assignee).key === me) myTasks.push({ ...base, subtask: { text: s.text, line: s.line } });
    }
  }
  // Done date as in reports: the git move commit, else the `updated` date.
  const dates = await inBatches(doneTasks, 8, async (t) => (await gitDoneDate(t)) || updatedDate(t));
  for (const d of dates) if (inReportRange(d, week.start, week.end)) doneThisWeek++;

  const root = (await repoRoot(dir)) ?? undefined;
  const lastActivity = root ? await lastCommitTime(root, dir) : undefined;
  const logo = board.project?.logo;
  return {
    ...(board.project?.title ? { title: board.project.title } : {}),
    ...(logo ? { logo } : {}),
    ...(board.project?.cover ? { cover: board.project.cover } : {}),
    columns: board.columns.map((c) => ({ id: c.id, label: c.label, ...(c.color ? { color: c.color } : {}), count: c.tasks.length, done: done.has(c.id) })),
    open, late, dueThisWeek, doneThisWeek,
    people: roster.map((p) => ({ id: p.id || personId(p.name), initials: initialsOf(p.name) })),
    ...(lastActivity ? { lastActivity } : {}),
    myTasks: myTasks.sort(byDue),
  };
}
