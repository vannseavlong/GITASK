import * as React from "react";
import { Plus } from "lucide-react";
import type { MultiHost } from "@/host/index.ts";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { greeting, myRows, peopleIds } from "@/lib/home.ts";
import { AUTO } from "@/lib/me.ts";
import { MY_TASKS_HASH, useHash } from "@/lib/hash.ts";
import { useMultiState } from "@/shell/multi-shell.tsx";
import { RemoveProjectDialog, RenameProjectDialog } from "./card-dialogs.tsx";
import { HomeSearch } from "./home-search.tsx";
import { MyTasks } from "./my-tasks.tsx";
import { ProjectCard } from "./project-card.tsx";

const todayStr = (): string => new Date().toLocaleDateString("sv-SE");

function Tile({ label, value, tone }: { label: string; value: number; tone?: "bad" }) {
  return (
    <div className="rounded-lg border border-border bg-card p-3">
      <div className={`text-2xl font-semibold tabular-nums ${tone === "bad" && value > 0 ? "text-destructive" : ""}`}>{value}</div>
      <div className="text-xs text-muted-foreground">{label}</div>
    </div>
  );
}

/**
 * Home (multi-project mode): a greeting with totals and a search across projects, four stat tiles, a grid of project
 * cards and "My tasks across projects". Data comes from the shared server's Home stream (summaries, never emails).
 */
export function HomePage({ multi }: { multi: MultiHost }) {
  const { owner, data, error, me, setMe, refresh, openManage } = useMultiState();
  const [filter, setFilter] = React.useState<"soon" | "all">("soon");
  const [renaming, setRenaming] = React.useState<{ id: string; name: string } | null>(null);
  const [removing, setRemoving] = React.useState<{ id: string; name: string } | null>(null);
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => setNow(Date.now()), [data]);

  const [pageFilter, setPageFilter] = React.useState<"soon" | "all">("all");
  const tasksPage = useHash() === MY_TASKS_HASH;
  const rows = React.useMemo(() => myRows(data), [data]);
  const today = todayStr();
  const people = peopleIds(data);
  const totals = data?.totals;

  if (tasksPage) {
    return (
      <main className="min-w-0 flex-1 overflow-auto p-4 md:p-6" aria-label="My tasks">
        <h1 className="text-xl font-semibold">My tasks</h1>
        <p role="status" className="text-sm text-muted-foreground">{data ? `${rows.length} open ${rows.length === 1 ? "task" : "tasks"} assigned to ${owner || "you"}, across ${data.totals.projects} ${data.totals.projects === 1 ? "project" : "projects"}` : error ? "" : "Loading…"}</p>
        {error && <p role="alert" className="mt-3 text-destructive">{error}</p>}
        <div className="mt-3"><HomeSearch multi={multi} /></div>
        <div className="mt-4"><MyTasks multi={multi} rows={rows} today={today} filter={pageFilter} onFilter={setPageFilter} heading={false} /></div>
      </main>
    );
  }
  return (
    <>
      <main className="min-w-0 flex-1 overflow-auto p-4 md:p-6" aria-label="Home">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 basis-80">
            <h1 className="text-xl font-semibold">{greeting(new Date().getHours())}{owner ? `, ${owner}` : ""}</h1>
            <p role="status" className="text-sm text-muted-foreground">{totals ? `${totals.projects} ${totals.projects === 1 ? "project" : "projects"} · ${totals.open} open ${totals.open === 1 ? "task" : "tasks"}` : error ? "" : "Loading…"}</p>
            <div className="mt-3"><HomeSearch multi={multi} /></div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span id="me-l">Me</span>
              <Select value={me || AUTO} onValueChange={(v) => setMe(v === AUTO ? "" : v)}>
                <SelectTrigger aria-labelledby="me-l" className="h-8 min-w-36 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent align="end">
                  <SelectItem value={AUTO}>Auto (git user)</SelectItem>
                  {people.map((id) => <SelectItem key={id} value={id}>{id}</SelectItem>)}
                  {me && !people.includes(me) && <SelectItem value={me}>{me}</SelectItem>}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
        {error && <p role="alert" className="mt-3 text-destructive">{error}</p>}

        {totals && (
          <div role="group" aria-label="Totals" className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile label="Open tasks" value={totals.open} />
            <Tile label="Due this week" value={totals.dueThisWeek} />
            <Tile label="Late" value={totals.late} tone="bad" />
            <Tile label="Done this week" value={totals.doneThisWeek} />
          </div>
        )}

        <section aria-labelledby="projects-h" className="mt-6">
          <h2 id="projects-h" className="mb-2 text-base font-semibold">Projects</h2>
          {data && data.projects.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-8 text-center">
              <p className="font-medium">No projects yet</p>
              <p className="mt-1 text-sm text-muted-foreground">Add a repository that has a Tasks folder, or run <code>gitask open</code> inside one.</p>
              <button type="button" onClick={() => openManage()} className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"><Plus className="size-4" aria-hidden />Add project</button>
            </div>
          ) : (
            <div className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(16rem,1fr))]">
              {data?.projects.map((p) => <ProjectCard key={p.id} multi={multi} p={p} now={now} onRename={() => setRenaming({ id: p.id, name: p.name })} onRemove={() => setRemoving({ id: p.id, name: p.name })} />)}
            </div>
          )}
        </section>

        <div className="mt-8">
          <MyTasks multi={multi} rows={rows} today={today} filter={filter} onFilter={setFilter} />
        </div>
      </main>

      <RenameProjectDialog multi={multi} project={renaming} onClose={() => setRenaming(null)} onDone={refresh} />
      <RemoveProjectDialog multi={multi} project={removing} onClose={() => setRemoving(null)} onDone={refresh} />
    </>
  );
}
