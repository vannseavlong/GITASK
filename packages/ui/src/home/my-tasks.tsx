import * as React from "react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { MultiHost } from "@/host/index.ts";
import { isDueSoon, isOverdue, type MyRow } from "@/lib/home.ts";

/** "My tasks across projects": ID, Task, Project, Status, Due. Overdue dates are red (and say "overdue" to a screen reader). A row opens that task in its project. */
export function MyTasks({ multi, rows, today, filter, onFilter, heading = true }: { multi: MultiHost; rows: MyRow[]; today: string; filter: "soon" | "all"; onFilter: (f: "soon" | "all") => void; /** false on the My tasks page, whose own h1 already names the table. */ heading?: boolean }) {
  const shown = filter === "soon" ? rows.filter((r) => isDueSoon(r.due, today)) : rows;
  return (
    <section {...(heading ? { "aria-labelledby": "my-tasks-h" } : { "aria-label": "Tasks assigned to you" })} className="grid gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {heading ? <h2 id="my-tasks-h" className="text-base font-semibold">My tasks across projects</h2> : <span />}
        <div role="group" aria-label="Filter my tasks" className="flex gap-1">
          <Button size="sm" variant={filter === "soon" ? "secondary" : "ghost"} aria-pressed={filter === "soon"} onClick={() => onFilter("soon")}>Due soon</Button>
          <Button size="sm" variant={filter === "all" ? "secondary" : "ghost"} aria-pressed={filter === "all"} onClick={() => onFilter("all")}>All ({rows.length})</Button>
        </div>
      </div>
      {shown.length === 0 ? (
        <p role="status" className="rounded-md border border-dashed border-border p-4 text-sm text-muted-foreground">
          {rows.length === 0 ? "No open tasks are assigned to you." : "Nothing is due in the next 7 days."}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-md border border-border">
          <Table>
            <TableHeader>
              <TableRow><TableHead>ID</TableHead><TableHead>Task</TableHead><TableHead>Project</TableHead><TableHead>Status</TableHead><TableHead>Due</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((r) => {
                const late = isOverdue(r.due, today);
                return (
                  <TableRow key={`${r.project}:${r.path}:${r.line ?? ""}`} className="cursor-pointer" onClick={() => multi.navigate({ project: r.project, task: r.path })}>
                    <TableCell className="whitespace-nowrap font-mono text-xs">{r.displayId ?? r.id}</TableCell>
                    <TableCell className="min-w-48">
                      <button type="button" className="text-left font-medium underline-offset-2 outline-none hover:underline focus-visible:underline focus-visible:ring-1 focus-visible:ring-ring" onClick={(e) => { e.stopPropagation(); multi.navigate({ project: r.project, task: r.path }); }}>{r.title}</button>
                      {r.subtask && <span className="block text-xs text-muted-foreground">Sub-task: {r.subtask}</span>}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{r.projectName}</TableCell>
                    <TableCell className="whitespace-nowrap">{r.column}</TableCell>
                    <TableCell className={`whitespace-nowrap tabular-nums ${late ? "font-medium text-destructive" : ""}`}>{r.due ?? "–"}{late && <span className="sr-only"> (overdue)</span>}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </section>
  );
}
