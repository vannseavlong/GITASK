import * as React from "react";
import { ChevronsUpDown, Home, Settings2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { HomeData, MultiHost, ProjectInfo } from "@/host/index.ts";
import { ManageProjectsDialog } from "@/components/manage-projects-dialog.tsx";
import { ProjectSwatch } from "./project-swatch.tsx";

/** Open count per project id from the Home summaries; projects without one (missing, not loaded yet) have no entry. */
export function openCounts(data: HomeData | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of data?.projects ?? []) if (!p.missing) out[p.id] = p.open;
  return out;
}

/**
 * Multi-project bar above the project header: a Home button, the project switcher and "Manage projects". Rendered only
 * when the host has `multi` (gitask open); VS Code and plain `gitask serve` never show it.
 */
export function MultiBar({ multi }: { multi: MultiHost }) {
  const [projects, setProjects] = React.useState<ProjectInfo[] | undefined>();
  const [counts, setCounts] = React.useState<Record<string, number>>({});
  const [error, setError] = React.useState("");
  const [open, setOpen] = React.useState(false);
  const [manage, setManage] = React.useState(false);

  const refresh = React.useCallback(() => {
    multi.listProjects().then((p) => { setProjects(p); setCounts({}); setError(""); }, (e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, [multi]);
  React.useEffect(refresh, [refresh]);
  // Counts need every project's summary, so they are fetched when the list is opened, not on every page load.
  React.useEffect(() => {
    if (open) multi.summaries().then((d) => setCounts(openCounts(d)), () => setError("Could not load the open counts."));
  }, [open, multi]);

  const current = projects?.find((p) => p.id === multi.projectId);
  const onHome = multi.view === "home";
  return (
    <nav aria-label="Projects" className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border px-3 py-1.5">
      <Button variant={onHome ? "secondary" : "ghost"} size="sm" aria-current={onHome ? "page" : undefined} onClick={() => multi.navigate({ home: true })}>
        <Home aria-hidden />Home
      </Button>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button variant="outline" size="sm" className="max-w-[18rem] justify-between gap-2" aria-label={`Switch project. Current: ${current?.name ?? "none"}`}>
            {current && <ProjectSwatch id={current.id} color={current.cover?.value} />}
            <span className="truncate">{current?.name ?? (onHome ? "Switch project" : "Project")}</span>
            <ChevronsUpDown className="size-3.5 opacity-60" aria-hidden />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-80 p-1">
          {error && <p role="alert" className="px-2 py-1.5 text-xs text-destructive">{error}</p>}
          {!projects && !error && <p role="status" className="px-2 py-1.5 text-xs text-muted-foreground">Loading…</p>}
          {projects?.length === 0 && <p className="px-2 py-1.5 text-xs text-muted-foreground">No projects yet. Run <code>gitask open</code> in a repo.</p>}
          <ul className="max-h-72 overflow-auto">
            {projects?.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  disabled={p.missing}
                  aria-current={p.id === multi.projectId ? "true" : undefined}
                  onClick={() => { setOpen(false); if (p.id !== multi.projectId || onHome) multi.navigate({ project: p.id }); }}
                  className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left outline-none hover:bg-accent focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60 aria-[current=true]:bg-accent"
                >
                  <ProjectSwatch id={p.id} color={p.cover?.value} size={22} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{p.name}</span>
                    <span className="block truncate text-xs text-muted-foreground" title={p.path}>{p.path}</span>
                  </span>
                  {p.missing ? <Badge variant="outline">missing</Badge> : counts[p.id] !== undefined && <span className="text-xs tabular-nums text-muted-foreground" aria-label={`${counts[p.id]} open tasks`}>{counts[p.id]} open</span>}
                </button>
              </li>
            ))}
          </ul>
          <div className="mt-1 border-t border-border pt-1">
            <Button variant="ghost" size="sm" className="w-full justify-start" onClick={() => { setOpen(false); setManage(true); }}>
              <Settings2 aria-hidden />Manage projects…
            </Button>
          </div>
        </PopoverContent>
      </Popover>
      <ManageProjectsDialog multi={multi} open={manage} onOpenChange={setManage} onChanged={refresh} />
    </nav>
  );
}
