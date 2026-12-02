// Pure rules for the Home page (no DOM), tested in packages/vscode/test.
import type { HomeData, HomeProject } from "../host/types.ts";

type Live = Extract<HomeProject, { open: number }>;
export const isLive = (p: HomeProject): p is Live => !p.missing;

/** Colours for status columns that have none in gitask.json, in column order. */
const FALLBACK = ["#8b949e", "#d18616", "#3794ff", "#b180d7", "#89d185", "#2aa198", "#e5534b", "#cca700"];
export const columnColor = (c: { color?: string }, index: number): string => c.color ?? FALLBACK[index % FALLBACK.length];

export interface Segment { id: string; label: string; count: number; color: string; pct: number }

/** The stacked status bar: one segment per column that has tasks, widths adding up to 100. */
export function statusSegments(columns: readonly { id: string; label: string; count: number; color?: string }[]): Segment[] {
  const total = columns.reduce((n, c) => n + c.count, 0);
  return columns.flatMap((c, i) => (c.count > 0 && total > 0 ? [{ id: c.id, label: c.label, count: c.count, color: columnColor(c, i), pct: (c.count / total) * 100 }] : []));
}

/** The text a screen reader gets for the status bar, e.g. "backlog 3, todo 2, done 6", or "No tasks". */
export function statusLabel(columns: readonly { label: string; count: number }[]): string {
  const parts = columns.filter((c) => c.count > 0).map((c) => `${c.label} ${c.count}`);
  return parts.length ? parts.join(", ") : "No tasks";
}

/** "just now", "5 minutes ago", "3 days ago", "2 months ago"; empty when there is no time. */
export function timeAgo(iso: string | undefined, now: number): string {
  const t = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(t)) return "";
  const s = Math.max(0, Math.round((now - t) / 1000));
  const unit = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"} ago`;
  if (s < 60) return "just now";
  if (s < 3600) return unit(Math.floor(s / 60), "minute");
  if (s < 86400) return unit(Math.floor(s / 3600), "hour");
  if (s < 86400 * 30) return unit(Math.floor(s / 86400), "day");
  if (s < 86400 * 365) return unit(Math.floor(s / (86400 * 30)), "month");
  return unit(Math.floor(s / (86400 * 365)), "year");
}

export function greeting(hour: number): string {
  return hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}

const DAY = 86_400_000;
const dayNo = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / DAY;
/** Whole days from `today` to `due` (negative when overdue); both `YYYY-MM-DD`. */
export const daysUntil = (due: string, today: string): number => dayNo(due) - dayNo(today);
export const isOverdue = (due: string | undefined, today: string): boolean => !!due && daysUntil(due, today) < 0;
/** Overdue, or due within the next 7 days. */
export const isDueSoon = (due: string | undefined, today: string): boolean => !!due && daysUntil(due, today) <= 7;

export interface MyRow { project: string; projectName: string; id: string; displayId?: string; title: string; column: string; path: string; due?: string; subtask?: string; /** Line of the sub-task in its file (makes a row unique). */ line?: number }

/** Every open task (or sub-task) of `me` across projects, soonest due first, tasks without a date last. */
export function myRows(data: HomeData | undefined, statusLabelOf: (project: Live, column: string) => string = (p, c) => p.columns.find((x) => x.id === c)?.label ?? c): MyRow[] {
  const rows: MyRow[] = [];
  for (const p of data?.projects ?? []) {
    if (!isLive(p)) continue;
    for (const t of p.myTasks) rows.push({ project: p.id, projectName: p.name, id: t.id, ...(t.displayId ? { displayId: t.displayId } : {}), title: t.title, column: statusLabelOf(p, t.column), path: t.path, ...(t.due ? { due: t.due } : {}), ...(t.subtask ? { subtask: t.subtask.text, line: t.subtask.line } : {}) });
  }
  return rows.sort((a, b) => (a.due ?? "9999-99-99").localeCompare(b.due ?? "9999-99-99") || a.projectName.localeCompare(b.projectName) || a.id.localeCompare(b.id));
}

/** The people ids across all projects, for the "Me" picker. */
export function peopleIds(data: HomeData | undefined): string[] {
  return [...new Set((data?.projects ?? []).flatMap((p) => (isLive(p) ? p.people.map((x) => x.id) : [])))].sort();
}
