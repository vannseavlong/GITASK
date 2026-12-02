// Pure sprint-scope logic for the UI: which tasks a scope shows, and the numbers of the sprint strip. No I/O.
import type { Sprint, SprintData } from "../../core/src/types.ts";

/** What the switcher can hold: `active`, `all`, `backlog` or a sprint id. */
export type SprintScope = { kind: "all" } | { kind: "backlog" } | { kind: "sprint"; sprint: Sprint };

type ScopedTask = { sprint?: string; estimate?: number; column: string };
type ScopedBoard = { sprints?: SprintData; columns: { id: string; tasks: ScopedTask[] }[] };

/** Nothing saved means the active sprint, else everything. An unknown or deleted sprint means everything. */
export function resolveScope(saved: string | undefined, data: SprintData | undefined): SprintScope {
  if (!data?.list.length) return { kind: "all" }; // no sprint, no switcher: nothing may stay hidden
  if (saved === "backlog") return { kind: "backlog" };
  const id = saved === undefined || saved === "active" ? data.active : saved;
  const sprint = data.list.find((s) => s.id === id);
  return sprint ? { kind: "sprint", sprint } : { kind: "all" };
}

/** A copy of the board with only the tasks of the scope; the same object back for `all` or with sprints off. */
export function filterSprint<B extends ScopedBoard>(board: B, saved: string | undefined): B {
  const scope = resolveScope(saved, board.sprints);
  if (scope.kind === "all") return board;
  const done = board.sprints!.config.doneColumns;
  const keep = (t: ScopedTask) => (scope.kind === "sprint" ? t.sprint === scope.sprint.id : !t.sprint && !done.includes(t.column));
  return { ...board, columns: board.columns.map((c) => ({ ...c, tasks: c.tasks.filter(keep) })) };
}

export interface SprintProgress {
  done: number;
  total: number;
  /** Present when estimates are on and at least one task of the sprint has one. */
  points?: { done: number; total: number; unit: "pts" | "h" };
}

export const estimateUnit = (data: SprintData): "pts" | "h" | undefined => ({ points: "pts", hours: "h", none: undefined }) [data.config.estimate] as "pts" | "h" | undefined;

const sum = (list: ScopedTask[]) => Math.round(list.reduce((n, t) => n + (t.estimate ?? 0), 0) * 100) / 100;

/** Counted on the whole board, never on a filtered one. */
export function sprintProgress(board: ScopedBoard, id: string): SprintProgress {
  const done = board.sprints?.config.doneColumns ?? [];
  const members = board.columns.flatMap((c) => c.tasks).filter((t) => t.sprint === id);
  const finished = members.filter((t) => done.includes(t.column));
  const unit = board.sprints && estimateUnit(board.sprints);
  return {
    done: finished.length,
    total: members.length,
    ...(unit && members.some((t) => t.estimate !== undefined) ? { points: { done: sum(finished), total: sum(members), unit } } : {}),
  };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const shortDay = (day: string) => `${MONTHS[Number(day.slice(5, 7)) - 1]} ${Number(day.slice(8, 10))}`;
const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;

/** `Nov 16 – Nov 29 · 5 days left`. `overdue` only for an active sprint whose end has passed. */
export function sprintDates(sprint: Sprint, today: string): { range: string; status: string; overdue: boolean } {
  const range = sprint.start || sprint.end ? `${sprint.start ? shortDay(sprint.start) : "?"} – ${sprint.end ? shortDay(sprint.end) : "?"}` : "";
  if (sprint.state !== "active") return { range, status: sprint.state, overdue: false };
  if (!sprint.end) return { range, status: "", overdue: false };
  const left = Math.round((Date.parse(`${sprint.end}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
  if (left < 0) return { range, status: `ended ${days(-left)} ago`, overdue: true };
  return { range, status: left === 0 ? "ends today" : `${days(left)} left`, overdue: false };
}

/** The fourth Sprint tile: days left while active (a sprint with no end date says "active", never a blank), else the state. */
export function dateTile(sprint: Sprint, dates: { range: string; status: string; overdue: boolean }): { value: string; label: string } {
  if (sprint.state !== "active") return { value: sprint.state, label: dates.range || "sprint" };
  if (/ left$/.test(dates.status)) return { value: dates.status.replace(/ left$/, ""), label: "left in the sprint" };
  return { value: dates.status || "active", label: dates.status ? dates.range || "sprint" : dates.range || "no end date" };
}

/** The sprint the planning pane works on: the one in scope when still open, else the active one, else the newest planned. */
export function planningSprint(data: SprintData, saved: string | undefined): Sprint | undefined {
  const scope = resolveScope(saved, data);
  if (scope.kind === "sprint" && scope.sprint.state !== "closed") return scope.sprint;
  return data.list.find((s) => s.id === data.active) ?? [...data.list].reverse().find((s) => s.state === "planned");
}

/** Sum of the sprint's estimates against its capacity; `undefined` when there is nothing to compare. */
export function capacityUse(board: ScopedBoard, sprint: Sprint): { used: number; capacity: number; over: boolean } | undefined {
  if (sprint.capacity === undefined || board.sprints?.config.estimate === "none") return undefined;
  const used = sum(board.columns.flatMap((c) => c.tasks).filter((t) => t.sprint === sprint.id));
  return { used, capacity: sprint.capacity, over: used > sprint.capacity };
}

/**
 * Only the choices that differ from the team default are sent: an unlisted task gets the default, so a large sprint
 * stays within the message limits.
 */
export function closeOverrides(actions: Record<string, "backlog" | "next">, fallback: "backlog" | "next"): Record<string, "backlog" | "next"> {
  return Object.fromEntries(Object.entries(actions).filter(([, action]) => action !== fallback));
}
