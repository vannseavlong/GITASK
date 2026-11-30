import * as React from "react";
import { Home as HomeIcon, ListChecks, Plus } from "lucide-react";
import type { HomeData, MultiHost } from "@/host/index.ts";
import { ManageProjectsDialog } from "@/components/manage-projects-dialog.tsx";
import { greeting, isLive, myRows, peopleIds } from "@/lib/home.ts";
import { ProjectSwatch } from "@/shell/project-swatch.tsx";
import { RemoveProjectDialog, RenameProjectDialog } from "./card-dialogs.tsx";
import { HomeSearch } from "./home-search.tsx";
import { MyTasks } from "./my-tasks.tsx";
import { ProjectCard } from "./project-card.tsx";

const ME_KEY = "gitask.me";
const readMe = (): string => { try { return localStorage.getItem(ME_KEY) ?? ""; } catch { return ""; } };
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
 * Home (multi-project mode): a left nav, a greeting with totals and a search across projects, four stat tiles, a grid of project
 * cards and "My tasks across projects". Data comes from the shared server's Home stream (summaries, never emails).
 */
export function HomePage({ multi }: { multi: MultiHost }) {
  const [data, setData] = React.useState<HomeData | undefined>();
  const [error, setError] = React.useState("");
  const [me, setMeState] = React.useState(readMe);
  const [filter, setFilter] = React.useState<"soon" | "all">("soon");
  const [manage, setManage] = React.useState(false);
  const [renaming, setRenaming] = React.useState<{ id: string; name: string } | null>(null);
  const [removing, setRemoving] = React.useState<{ id: string; name: string } | null>(null);
  const [now, setNow] = React.useState(() => Date.now());

  const load = React.useCallback(() => { multi.summaries(me || undefined).then((d) => { setData(d); setError(""); }, (e: unknown) => setError(e instanceof Error ? e.message : String(e))); }, [multi, me]);
  React.useEffect(() => { load(); }, [load]);
  React.useEffect(() => multi.watchHome(me || undefined, (d) => { setData(d); setError(""); setNow(Date.now()); }), [multi, me]);

  const setMe = (v: string) => { try { if (v) localStorage.setItem(ME_KEY, v); else localStorage.removeItem(ME_KEY); } catch { /* storage blocked */ } setMeState(v); };
  const rows = React.useMemo(() => myRows(data), [data]);
  const today = todayStr();
  const people = peopleIds(data);
  const totals = data?.totals;
  const refresh = () => { load(); };

  return (
    <div className="flex min-h-0 flex-1 flex-col md:flex-row">
      <nav aria-label="Home" className="flex shrink-0 gap-1 overflow-x-auto border-b border-border p-2 md:w-56 md:flex-col md:overflow-y-auto md:border-b-0 md:border-r">
        <a href="/?view=home" aria-current="page" className="flex items-center gap-2 rounded-md bg-accent px-2 py-1.5 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring"><HomeIcon className="size-4" aria-hidden />Home</a>
        <a href="#my-tasks-h" className="flex items-center justify-between gap-2 whitespace-nowrap rounded-md px-2 py-1.5 text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring">
          <span className="flex items-center gap-2"><ListChecks className="size-4" aria-hidden />My tasks</span>
          <span className="rounded-full bg-secondary px-1.5 text-xs tabular-nums"><span aria-hidden>{rows.length}</span><span className="sr-only">{rows.length} tasks</span></span>
        </a>
        <p className="hidden px-2 pt-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground md:block">Projects</p>
        <ul className="flex gap-1 md:flex-col">
          {data?.projects.map((p) => (
            <li key={p.id}>
              <button type="button" disabled={!isLive(p)} onClick={() => multi.navigate({ project: p.id })} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50">
                <ProjectSwatch id={p.id} color={isLive(p) && p.cover?.type === "color" ? p.cover.value : undefined} />
                <span className="truncate">{p.name}</span>
                {!isLive(p) && <span className="text-xs">(missing)</span>}
              </button>
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => setManage(true)} className="flex items-center gap-2 whitespace-nowrap rounded-md px-2 py-1.5 text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"><Plus className="size-4" aria-hidden />Add project</button>
      </nav>

      <main className="min-w-0 flex-1 overflow-auto p-4 md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold">{greeting(new Date().getHours())}{me ? `, ${me}` : ""}</h1>
            <p role="status" className="text-sm text-muted-foreground">{totals ? `${totals.projects} ${totals.projects === 1 ? "project" : "projects"} · ${totals.open} open ${totals.open === 1 ? "task" : "tasks"}` : error ? "" : "Loading…"}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground">Me
              <select value={me} onChange={(e) => setMe(e.target.value)} className="h-8 rounded-md border border-input-border bg-input px-1.5 text-sm text-input-foreground outline-none focus-visible:ring-1 focus-visible:ring-ring">
                <option value="">Auto (git user)</option>
                {people.map((id) => <option key={id} value={id}>{id}</option>)}
                {me && !people.includes(me) && <option value={me}>{me}</option>}
              </select>
            </label>
            <HomeSearch multi={multi} />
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
              <button type="button" onClick={() => setManage(true)} className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"><Plus className="size-4" aria-hidden />Add project</button>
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

      <ManageProjectsDialog multi={multi} open={manage} onOpenChange={setManage} onChanged={refresh} />
      <RenameProjectDialog multi={multi} project={renaming} onClose={() => setRenaming(null)} onDone={refresh} />
      <RemoveProjectDialog multi={multi} project={removing} onClose={() => setRemoving(null)} onDone={refresh} />
    </div>
  );
}
