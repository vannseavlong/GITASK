import * as React from "react";
import { computeOverview, type Item } from "@host-src/views/overview-logic.ts";
import type { OverviewBoard } from "@host-src/views/overview-logic.ts";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { completedPerWeek, heatmap, tasksPerPerson, type ChartBoard } from "@host-src/views/charts-logic.ts";
import { ActivityHeatmap, Donut, PersonBars, WeekBars, slot } from "./overview-charts.tsx";
import type { ViewProps } from "./registry.tsx";

const LIMIT = 6; // rows per list before "Show all"
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const pad = (n: number) => (n < 10 ? "0" : "") + n;
function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function Tile({ n, label, warn }: { n: number; label: string; warn?: boolean }) {
  return (
    <div className={cn("rounded-lg border border-border bg-sidebar px-5 py-4", warn && n > 0 && "border-destructive")}>
      <div className="text-4xl font-semibold tabular-nums leading-none">{n}</div>
      <div className="mt-2 text-sm opacity-80">{label}</div>
    </div>
  );
}

function ItemList({ id, title, items, none, detail, all, onToggleAll, openTask, warn }: {
  id: string; title: string; items: Item[]; none: string; detail: (i: Item) => string;
  all: boolean; onToggleAll: () => void; openTask: (p: string) => void; warn?: boolean;
}) {
  const shown = all ? items : items.slice(0, LIMIT);
  return (
    <section className="flex min-w-0 flex-col rounded-lg border border-border bg-sidebar" aria-label={`${title} (${items.length})`}>
      <header className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
        <h3 className="text-sm font-semibold">{title}</h3>
        <span aria-hidden className={cn("rounded-full bg-secondary px-2 text-xs font-medium tabular-nums", warn && items.length > 0 && "bg-destructive/15 text-destructive")}>{items.length}</span>
      </header>
      {items.length === 0 ? (
        <p className="px-4 py-4 text-sm opacity-70">{none}</p>
      ) : (
        <ul className={cn("m-0 list-none divide-y divide-border p-0", all && "max-h-96 overflow-y-auto")}>
          {shown.map((it) => (
            <li key={`${id}-${it.path}`}>
              <button
                type="button"
                className="block w-full px-4 py-2.5 text-left outline-none hover:bg-accent focus-visible:bg-accent focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring"
                onClick={() => openTask(it.path)}
              >
                <span className="block truncate text-sm font-medium" title={it.title}>{it.title}</span>
                <span className="mt-0.5 block truncate text-xs opacity-70" title={detail(it)}>{detail(it)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {items.length > LIMIT && (
        <div className="mt-auto border-t border-border p-2">
          <Button variant="ghost" size="sm" className="w-full" onClick={onToggleAll}>
            {all ? "Show fewer" : `Show all ${items.length}`}
          </Button>
        </div>
      )}
    </section>
  );
}

export function OverviewView({ board, full, ui, update, openTask }: ViewProps) {
  const staleDays = typeof board.settings?.staleDays === "number" ? board.settings.staleDays : 14;
  const o = React.useMemo(
    () => computeOverview(board as unknown as OverviewBoard, { today: localToday(), staleDays }),
    [board, staleDays],
  );
  const today = localToday();
  const charts = React.useMemo(() => ({
    people: tasksPerPerson(board as unknown as ChartBoard, board.people ?? []),
    weeks: completedPerWeek(board as unknown as ChartBoard, today),
    heat: heatmap(board.activity ?? full.activity, today),
  }), [board, full.activity, today]);
  const allMap = ui.overview?.all ?? {};
  const toggle = (id: string) => update({ overview: { ...ui.overview, all: { ...allMap, [id]: !allMap[id] } } });
  if (o.total === 0) return <div className="p-3 py-6 opacity-70">{full.columns.every((c) => c.tasks.length === 0) ? "No tasks yet." : "No tasks match the current filters."}</div>;
  const colorOf = new Map(board.columns.map((c) => [c.id, c.color]));
  const lists = [
    { id: "overdue", title: "Overdue", items: o.overdue, none: "Nothing is overdue.", detail: (i: Item) => `due ${i.date}, ${plural(i.days ?? 0, "day")} late` },
    { id: "stale", title: `Not updated for ${o.staleDays}+ days`, items: o.stale, none: "Nothing is stale.", detail: (i: Item) => `updated ${i.date}, ${plural(i.days ?? 0, "day")} ago` },
    { id: "claimed", title: "Claimed", items: o.claimed, none: "No task is claimed.", detail: (i: Item) => `claimed by ${i.claimedBy}` },
    { id: "recent", title: "Recently updated", items: o.recent, none: "No dated tasks.", detail: (i: Item) => `updated ${i.date} in ${i.column}` },
  ];
  return (
    <div className="space-y-4 p-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile n={o.total} label="tasks" />
        <Tile n={o.overdue.length} label="overdue" warn />
        <Tile n={o.stale.length} label={`not updated for ${o.staleDays}+ days`} warn />
        <Tile n={o.claimed.length} label="claimed" />
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(280px,1fr))] items-start gap-4">
        <Donut
          title="By status" empty="No tasks."
          slices={o.byStatus.map((r) => {
            const i = full.columns.findIndex((c) => c.id === r.id);
            return { key: r.id, label: r.label, count: r.count, color: colorOf.get(r.id) ?? slot(Math.max(0, i)) };
          })}
        />
        <Donut
          title="By tier" empty="No tasks."
          slices={o.byTier.map((r) => ({ key: r.key, label: r.key === "none" ? "no tier" : r.key, count: r.count, color: r.key === "none" ? "var(--chart-muted)" : slot(/^T(\d+)$/.test(r.key) ? Number(r.key.slice(1)) : 7) }))}
        />
        <PersonBars title="Tasks per person" rows={charts.people} empty="No owners or assignees." />
      </div>
      <div className="flex flex-wrap items-start gap-4">
        <div className="min-w-0 flex-1 basis-[34rem]"><ActivityHeatmap heat={charts.heat} /></div>
        <div className="w-full shrink-0 lg:w-[22rem]"><WeekBars title="Completed per week" weeks={charts.weeks} empty="No tasks completed in the last 12 weeks." /></div>
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(300px,1fr))] items-stretch gap-4">
        {lists.map((l) => (
          <ItemList key={l.id} {...l} warn={l.id === "overdue" || l.id === "stale"} all={!!allMap[l.id]} onToggleAll={() => toggle(l.id)} openTask={openTask} />
        ))}
      </div>
      {o.undated > 0 && <div className="text-xs opacity-70">{plural(o.undated, "open task")} without an updated date are not counted as stale.</div>}
    </div>
  );
}
