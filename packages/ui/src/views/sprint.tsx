import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { NewTaskDialog } from "@/components/new-task-dialog.tsx";
import { SprintDialog } from "@/components/sprint-dialog.tsx";
import { StatTile } from "@/components/stat-tile.tsx";
import { cn } from "@/lib/utils";
import type { Sprint, Task } from "gitask-core";
import { isAmount } from "@core-src/sprint-rules.ts";
import { capacityUse, estimateUnit, planningSprint, sprintDates, sprintProgress } from "@host-src/sprint-scope.ts";
import type { Host } from "@/host/index.ts";
import type { ViewProps } from "./registry.tsx";

const pad2 = (n: number) => String(n).padStart(2, "0");
const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };

/** Inline estimate: saved on Enter or when focus leaves; text that is not a number goes back. */
function Estimate({ task, unit, host }: { task: Task; unit: string; host: Host }) {
  const saved = task.estimate === undefined ? "" : String(task.estimate);
  const ref = React.useRef<HTMLInputElement>(null);
  // Every board push: show what the file holds (a refused write would otherwise look saved), unless being typed in.
  React.useEffect(() => {
    if (ref.current && ref.current !== document.activeElement) ref.current.value = saved;
  }, [task, saved]);
  const save = (input: HTMLInputElement) => {
    const text = input.value.trim();
    const value = text === "" ? null : Number(text);
    if (input.validity.badInput || (value !== null && !isAmount(value))) return void (input.value = saved);
    if (value !== (task.estimate ?? null)) host.send({ type: "setEstimate", path: task.path, value });
  };
  return (
    <label className="flex items-center gap-1 text-[11px]">
      <Input
        ref={ref}
        type="number"
        min={0}
        step="any"
        defaultValue={saved}
        aria-label={`Estimate of ${task.title} in ${unit}`}
        className="h-6 w-16 text-xs"
        onBlur={(e) => save(e.currentTarget)}
        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") e.currentTarget.value = saved; }}
      />
      {unit}
    </label>
  );
}

function Pane({ title, badge, count, tasks, empty, action, onDropPath, host, unit, openTask, header }: {
  title: string;
  badge?: string;
  count: string;
  tasks: Task[];
  empty: string;
  action: { label: string; verb: (t: Task) => string; run: (path: string) => void };
  onDropPath: (path: string) => void;
  host: Host;
  unit?: string;
  openTask: (path: string) => void;
  header?: React.ReactNode;
}) {
  const [over, setOver] = React.useState(false);
  return (
    <section
      aria-label={badge ? `${title} (${badge})` : title}
      className={cn("min-w-0 overflow-hidden rounded-lg border border-border bg-sidebar", over && "outline-2 outline-dashed outline-ring")}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); }}
      onDrop={(e) => { e.preventDefault(); setOver(false); onDropPath(e.dataTransfer.getData("text/plain")); }}
    >
      <header className="flex items-center gap-2 border-b border-border px-4 py-3">
        <h3 className="text-sm font-semibold">{title}</h3>
        {badge && <Badge variant="outline">{badge}</Badge>}
        <span className="ml-auto rounded-full bg-secondary px-2 text-xs font-medium tabular-nums">{count}</span>
      </header>
      {header && <div className="border-b border-border px-4 py-2.5">{header}</div>}
      {tasks.length === 0 && <p className="px-4 py-4 text-sm opacity-70">{empty}</p>}
      <ul className="m-0 list-none divide-y divide-border p-0">
        {tasks.map((t) => (
          <li
            key={t.path}
            draggable
            data-testid="sprint-task"
            onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", t.path); }}
            className="flex cursor-grab flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-2.5 hover:bg-accent/40"
          >
            <button type="button" className="min-w-0 flex-1 basis-40 rounded-sm text-left outline-none focus-visible:ring-1 focus-visible:ring-ring" onClick={() => openTask(t.path)}>
              <span className="block truncate text-sm font-medium hover:underline" title={t.title}>{t.title}</span>
              {t.displayId && <span className="block font-mono text-[11px] opacity-60">{t.displayId}</span>}
            </button>
            <Badge variant="outline">{t.column.replace(/^\d+-/, "")}</Badge>
            {unit && <Estimate task={t} unit={unit} host={host} />}
            <Button size="sm" variant="secondary" aria-label={action.verb(t)} onClick={() => action.run(t.path)}>{action.label}</Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function SprintView({ unscoped, full, host, ui, update, openTask, completeSprint }: ViewProps) {
  const data = full.sprints;
  // `edit` is a snapshot: a board push must never retarget an open form to another sprint.
  const [dialog, setDialog] = React.useState<{ edit?: Sprint } | null>(null);
  const [newTask, setNewTask] = React.useState(false);
  const [q, setQ] = React.useState("");
  const [error, setError] = React.useState("");
  const dialogOpen = React.useRef(false);
  dialogOpen.current = dialog !== null;
  // "Start sprint" answers `sprintSaved`; the dialog shows its own errors.
  React.useEffect(() => host.onMessage((m) => {
    if (m.type === "sprintSaved" && !dialogOpen.current) setError(m.ok ? "" : m.error ?? "Could not save the sprint.");
  }), [host]);
  if (!data) return null;

  const sprint = planningSprint(data, ui.sprintScope);
  const unit = estimateUnit(data);
  const done = data.config.doneColumns;
  const shown = unscoped.columns.flatMap((c) => c.tasks);
  const all = full.columns.flatMap((c) => c.tasks);
  const open = all.filter((t) => !t.sprint && !done.includes(t.column));
  const needle = q.trim().toLowerCase();
  const backlog = shown.filter((t) => !t.sprint && !done.includes(t.column) && `${t.title} ${t.id} ${t.displayId ?? ""}`.toLowerCase().includes(needle));
  const members = sprint ? shown.filter((t) => t.sprint === sprint.id) : [];
  const total = sprint ? all.filter((t) => t.sprint === sprint.id).length : 0;
  const use = sprint && capacityUse(full, sprint);
  // Only a path of a task on the board, and only when its sprint would change.
  const assign = (path: string, id: string | null) => {
    const task = all.find((t) => t.path === path);
    if (task && (task.sprint ?? null) !== id) host.send({ type: "setTaskSprint", path, sprint: id });
  };

  const progress = sprint && sprintProgress(full, sprint.id);
  const dates = sprint && sprintDates(sprint, localToday());
  return (
    <div className="space-y-4 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant={sprint ? "secondary" : "default"} onClick={() => setDialog({})}>{data.list.length ? "New sprint" : "Plan a sprint"}</Button>
        {sprint && <Button size="sm" variant="secondary" onClick={() => setDialog({ edit: sprint })}>Edit sprint</Button>}
        {sprint && <Button size="sm" variant="secondary" onClick={() => setNewTask(true)}>+ New task</Button>}
        {sprint?.state === "planned" && (
          <>
            <Button size="sm" disabled={!!data.active} onClick={() => { setError(""); host.send({ type: "startSprint", id: sprint.id }); }}>Start sprint</Button>
            {data.active && <span className="text-xs opacity-70">{data.active} is still active.</span>}
          </>
        )}
        {sprint && sprint.id === data.active && <Button size="sm" onClick={() => completeSprint(sprint.id)}>Complete sprint</Button>}
        {error && <span role="alert" className="text-xs text-destructive">{error}</span>}
      </div>
      {sprint && progress && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatTile value={total} label={total === 1 ? "task in sprint" : "tasks in sprint"} />
          <StatTile value={`${progress.done}/${progress.total}`} label="done" />
          {use ? <StatTile value={`${use.used}/${use.capacity}`} label={`${unit ?? "points"} planned${use.over ? " · over capacity" : ""}`} warn={use.over} /> : <StatTile value={open.length} label="in the backlog" />}
          <StatTile value={dates && sprint.state === "active" ? dates.status.replace(/ left$/, "") : sprint.state} label={dates && sprint.state === "active" && /left$/.test(dates.status) ? "left in the sprint" : dates?.range || "sprint"} warn={!!dates?.overdue} />
        </div>
      )}
      {!sprint ? (
        <div className="rounded-lg border border-dashed border-border py-8 text-center text-sm opacity-70">No open sprint. Plan one to pick tasks from the backlog.</div>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Pane
            title="Backlog"
            count={String(backlog.length)}
            tasks={backlog}
            empty={open.length ? "No tasks match the filters." : "Backlog is empty."}
            header={<Input type="search" value={q} placeholder="Search backlog" aria-label="Search backlog" onChange={(e) => setQ(e.target.value)} />}
            action={{ label: "Add", verb: (t) => `Add ${t.title} to ${sprint.name}`, run: (p) => assign(p, sprint.id) }}
            onDropPath={(p) => assign(p, null)}
            host={host}
            unit={unit}
            openTask={openTask}
          />
          <Pane
            title={sprint.name}
            badge={`${sprint.id}, ${sprint.state}`}
            count={String(members.length)}
            tasks={members}
            empty={total ? "No tasks match the filters." : "Add tasks from the backlog."}
            header={use && (
              <div className="flex items-center gap-2 text-xs">
                <Progress value={use.capacity ? Math.min(100, (100 * use.used) / use.capacity) : 100} className="flex-1" />
                <span className={cn("whitespace-nowrap", use.over && "font-semibold text-destructive")}>{use.used}/{use.capacity} {unit}{use.over && " · over capacity"}</span>
              </div>
            )}
            action={{ label: "Remove", verb: (t) => `Remove ${t.title} from ${sprint.name}`, run: (p) => assign(p, null) }}
            onDropPath={(p) => assign(p, sprint.id)}
            host={host}
            unit={unit}
            openTask={openTask}
          />
        </div>
      )}
      <SprintDialog host={host} data={data} sprint={dialog?.edit} open={dialog !== null} onOpenChange={(o) => { if (!o) setDialog(null); }} onCreated={(id) => update({ sprintScope: id })} />
      <NewTaskDialog host={host} columns={full.columns} people={full.people} sprints={data} defaultSprint={sprint?.id} open={newTask} onOpenChange={setNewTask} />
    </div>
  );
}
