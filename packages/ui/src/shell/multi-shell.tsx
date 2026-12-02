import * as React from "react";
import { Home, ListChecks, PanelLeftClose, PanelLeftOpen, Plus } from "lucide-react";
import type { HomeData, MultiHost } from "@/host/index.ts";
import { ManageProjectsDialog } from "@/components/manage-projects-dialog.tsx";
import { isLive, myRows } from "@/lib/home.ts";
import { readCollapsed, readMe, writeCollapsed, writeMe } from "@/lib/me.ts";
import { MY_TASKS_HASH, useHash } from "@/lib/hash.ts";
import { cn } from "@/lib/utils";
import { ProjectSwatch } from "./project-swatch.tsx";

interface MultiState {
  /** The person shown as owner and greeted: the choice, else the name the server resolved. */
  owner: string;
  data: HomeData | undefined;
  error: string;
  /** The stored choice only (empty = Auto). */
  me: string;
  setMe(v: string): void;
  refresh(): void;
  openManage(): void;
}
const Ctx = React.createContext<MultiState | null>(null);
/** Home's data and the chosen person, shared with the sidebar (one stream for the whole window). */
export function useMultiState(): MultiState {
  const v = React.useContext(Ctx);
  if (!v) throw new Error("useMultiState needs MultiShell");
  return v;
}

const initials = (s: string): string => (s.match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, 2).map((w) => [...w][0]!.toUpperCase()).join("") || "?";

/**
 * The window of multi-project mode (`gitask open`): one sidebar that stays on Home and on every board, with the logo, Home,
 * My tasks, the projects, Add project and the owner. It collapses to icons and remembers that. Not used in VS Code or `gitask serve`.
 */
export function MultiShell({ multi, children }: { multi: MultiHost; children: React.ReactNode }) {
  const [data, setData] = React.useState<HomeData | undefined>();
  const [error, setError] = React.useState("");
  const [me, setMeState] = React.useState(readMe);
  const [collapsed, setCollapsed] = React.useState(() => readCollapsed(typeof matchMedia === "function" && matchMedia("(max-width: 767px)").matches));
  const [manage, setManage] = React.useState(false);
  const [logoOk, setLogoOk] = React.useState(true);

  const load = React.useCallback(() => { multi.summaries(me || undefined).then((d) => { setData(d); setError(""); }, (e: unknown) => setError(e instanceof Error ? e.message : String(e))); }, [multi, me]);
  React.useEffect(() => { load(); }, [load]);
  React.useEffect(() => multi.watchHome(me || undefined, (d) => { setData(d); setError(""); }), [multi, me]);

  const setMe = React.useCallback((v: string) => { writeMe(v); setMeState(v); }, []);
  const toggle = () => setCollapsed((c) => { writeCollapsed(!c); return !c; });
  const owner = me || data?.me || "";
  const state = React.useMemo<MultiState>(() => ({ owner, data, error, me, setMe, refresh: load, openManage: () => setManage(true) }), [owner, data, error, me, setMe, load]);
  const mine = React.useMemo(() => myRows(data).length, [data]);
  const hash = useHash();
  const onTasks = multi.view === "home" && hash === MY_TASKS_HASH;
  const onHome = multi.view === "home" && !onTasks;

  const item = "flex items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring";
  return (
    <Ctx.Provider value={state}>
      <div className="flex h-full min-h-0">
        <aside aria-label="Sidebar" data-collapsed={collapsed} className={cn("flex shrink-0 flex-col border-r border-border bg-sidebar transition-[width] duration-150", collapsed ? "w-12" : "w-56")}>
          <div className={cn("flex h-12 shrink-0 items-center gap-2 px-2", collapsed && "justify-center")}>
            {!collapsed && (
              <a href="/?view=home" className="flex min-w-0 flex-1 items-center gap-2 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {logoOk ? <img src="/favicon.svg" alt="" width={24} height={24} className="size-6 shrink-0" onError={() => setLogoOk(false)} /> : <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-md bg-primary text-xs font-bold text-primary-foreground">G</span>}
                <span className="truncate text-sm font-semibold tracking-wide">GITASK</span>
              </a>
            )}
            <button type="button" onClick={toggle} aria-expanded={!collapsed} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} title={collapsed ? "Expand sidebar" : "Collapse sidebar"} className="grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
              {collapsed ? <PanelLeftOpen className="size-4" aria-hidden /> : <PanelLeftClose className="size-4" aria-hidden />}
            </button>
          </div>

          <nav aria-label="Projects" className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto overflow-x-hidden p-2">
            <a href="/?view=home" title="Home" aria-label={collapsed ? "Home" : undefined} aria-current={onHome ? "page" : undefined} className={cn(item, collapsed && "justify-center", onHome && "bg-accent font-medium")}>
              <Home className="size-4 shrink-0" aria-hidden />{!collapsed && "Home"}
            </a>
            <a href={`/?view=home${MY_TASKS_HASH}`} title="My tasks" aria-label={collapsed ? `My tasks, ${mine}` : undefined} aria-current={onTasks ? "page" : undefined} className={cn(item, collapsed ? "justify-center" : "justify-between", onTasks && "bg-accent font-medium")}>
              <span className="flex items-center gap-2"><ListChecks className="size-4 shrink-0" aria-hidden />{!collapsed && "My tasks"}</span>
              {!collapsed && <span className="rounded-full bg-secondary px-1.5 text-xs tabular-nums"><span aria-hidden>{mine}</span><span className="sr-only">{mine} tasks</span></span>}
            </a>
            {!collapsed && <p className="px-2 pt-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Projects</p>}
            {collapsed && <hr className="my-1 border-border" />}
            <ul className="flex flex-col gap-1">
              {data?.projects.map((p) => {
                const current = p.id === multi.projectId;
                return (
                  <li key={p.id}>
                    <button type="button" disabled={!isLive(p)} title={p.name} aria-label={collapsed ? p.name : undefined} aria-current={current ? "page" : undefined} onClick={() => { if (!current) multi.navigate({ project: p.id }); }} className={cn(item, "w-full text-left disabled:cursor-not-allowed disabled:opacity-50", collapsed && "justify-center", current && "bg-accent font-medium")}>
                      <ProjectSwatch id={p.id} color={isLive(p) && p.cover?.type === "color" ? p.cover.value : undefined} />
                      {!collapsed && <span className="min-w-0 flex-1 truncate">{p.name}</span>}
                      {!collapsed && (isLive(p) ? <span className="text-xs tabular-nums text-muted-foreground"><span aria-hidden>{p.open}</span><span className="sr-only">{p.open} open tasks</span></span> : <span className="text-xs text-muted-foreground">(missing)</span>)}
                    </button>
                  </li>
                );
              })}
            </ul>
            <button type="button" onClick={() => setManage(true)} title="Add or manage projects" aria-label={collapsed ? "Add or manage projects" : undefined} className={cn(item, "whitespace-nowrap", collapsed && "justify-center")}>
              <Plus className="size-4 shrink-0" aria-hidden />{!collapsed && "Add project"}
            </button>
          </nav>

          <div className={cn("flex shrink-0 items-center gap-2 border-t border-border p-2", collapsed && "justify-center")} title={`Owner: ${owner || "not set"}`}>
            <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-secondary text-[11px] font-medium text-secondary-foreground">{owner ? initials(owner) : "?"}</span>
            {!collapsed && <span className="min-w-0"><span className="block text-[11px] leading-none text-muted-foreground">Owner</span><span className="block truncate text-sm">{owner || "Not set"}</span></span>}
            {collapsed && <span className="sr-only">Owner: {owner || "not set"}</span>}
          </div>
        </aside>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">{children}</div>
        <ManageProjectsDialog multi={multi} open={manage} onOpenChange={setManage} onChanged={load} />
      </div>
    </Ctx.Provider>
  );
}
