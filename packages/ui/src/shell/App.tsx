import * as React from "react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { BoardData, Host, UiState } from "@/host/index.ts";
import { DEFAULT_VIEW, VIEWS } from "@/views/registry.tsx";
import { SV, derive } from "./logic.ts";
import { ViewTabs } from "./view-tabs.tsx";
import { resolveOrder, sameOrder } from "@/lib/view-order.ts";
import { FilterBar } from "./filter-bar.tsx";
import { ProjectHeader } from "./project-header.tsx";
import { MultiShell } from "./multi-shell.tsx";
import { HomePage } from "@/home/home-page.tsx";
import { StatusBar } from "./status-bar.tsx";
import { SprintStrip } from "./sprint-strip.tsx";
import { CompleteSprintDialog } from "@/components/complete-sprint-dialog.tsx";
import { ExportDialog } from "@/components/export-dialog.tsx";
import { DeleteConfirm } from "@/components/delete-confirm.tsx";
import { EditDialogs } from "@/components/edit-dialogs.tsx";
import { GithubDialog } from "@/components/github-dialog.tsx";
import { ThemeControls } from "@/theme/theme-controls.tsx";
import { readyToOpen } from "@/detail/pending-open.ts";
import { hasVsCodeApi } from "@/host/vscode-host.ts";
import { DetailPanel } from "@/detail/detail-panel.tsx";

const DEFAULT_ORDER = VIEWS.map((v) => v.id);

export function App({ host, initialView }: { host: Host; initialView: string }) {
  // Home is its own page in multi-project mode; a board is never loaded for it.
  if (host.multi?.view === "home") {
    return (
      <TooltipProvider>
        <MultiShell multi={host.multi}>
          <HomePage multi={host.multi} />
        </MultiShell>
      </TooltipProvider>
    );
  }
  const board = <BoardApp host={host} initialView={initialView} />;
  return host.multi ? <MultiShell multi={host.multi}>{board}</MultiShell> : board;
}

function BoardApp({ host, initialView }: { host: Host; initialView: string }) {
  const [raw, setRaw] = React.useState<BoardData | null>(null);
  const [error, setError] = React.useState("");
  // A just-created task, or the task Home's "My tasks" / search asked for, opened once the board has it.
  const [pendingOpen, setPendingOpen] = React.useState<string | null>(host.multi?.taskToOpen ?? null);
  React.useEffect(() => {
    // The one-shot hints (`task`, `customize`) are used now; a reload must not repeat them.
    if (host.multi?.projectId && (host.multi.taskToOpen || host.multi.customize)) {
      const q = new URLSearchParams(location.search);
      q.delete("task"); q.delete("customize");
      history.replaceState(null, "", `${location.pathname}${q.size ? `?${q}` : ""}`); // other parameters (project, the mock's multi=1) stay
    }
  }, [host]);
  const [ui, setUi] = React.useState<UiState>(() => host.loadState());
  // The Sprint tab exists only with sprints on; a saved or default view that is not there falls back.
  const sprintsOn = !!raw?.sprints;
  const available = React.useMemo(() => VIEWS.filter((v) => v.id !== "sprint" || sprintsOn), [sprintsOn]);
  const has = (id: string | undefined) => available.some((v) => v.id === id);
  const view = has(ui.view) ? ui.view! : has(initialView) ? initialView : DEFAULT_VIEW;

  const defaultOrder = React.useMemo(() => DEFAULT_ORDER.filter((id) => available.some((v) => v.id === id)), [available]);
  const tabs = React.useMemo(() => resolveOrder(ui.viewOrder, DEFAULT_ORDER).flatMap((id) => available.find((v) => v.id === id) ?? []), [ui.viewOrder, available]);

  React.useEffect(() => {
    const offBoard = host.onBoard((b) => { setRaw(b); setError(""); });
    const offMsg = host.onMessage((m) => {
      if (m.type === "error") setError(m.message);
      else if (m.type === "taskCreated" && typeof m.path === "string") setPendingOpen(m.path);
    });
    host.getBoard().then((b) => { setRaw(b); setError(""); }).catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
    return () => { offBoard(); offMsg(); };
  }, [host]);

  const update = React.useCallback((patch: Partial<UiState>) => {
    setUi((cur) => {
      const next = { ...cur, ...patch };
      host.saveState(next);
      return next;
    });
  }, [host]);
  // A view command on an already open panel ("GITASK: Show Board"): switch tab like a click would.
  const sprintsOff = React.useRef(false);
  sprintsOff.current = !!raw && !raw.sprints;
  React.useEffect(() => host.onMessage((m) => {
    if (m.type !== "showView" || !VIEWS.some((v) => v.id === m.id)) return;
    if (m.id === "sprint" && sprintsOff.current) return setError('Sprints are off: add "sprint": {} to Tasks/gitask.json.');
    update({ view: m.id });
  }), [host, update]);

  const [detailPath, setDetailPath] = React.useState<string | null>(null);
  React.useEffect(() => {
    const p = readyToOpen(raw, pendingOpen);
    if (p) { setDetailPath(p); setPendingOpen(null); }
  }, [raw, pendingOpen]);
  const closeDetail = React.useCallback(() => setDetailPath(null), []);
  const [completing, setCompleting] = React.useState<string | null>(null); // the sprint id the dialog was opened for
  const [exportOpen, setExportOpen] = React.useState(false);
  const [githubOpen, setGithubOpen] = React.useState(false);
  const d = React.useMemo(() => derive(raw, ui), [raw, ui]);

  return (
    <TooltipProvider>
      <div className="flex h-full min-h-0 flex-1 flex-col overflow-y-auto">
        <ProjectHeader project={raw?.project} host={host} autoOpen={!!raw && !!host.multi?.customize} />
        <Tabs
          value={view}
          onValueChange={(id) => { update({ view: id }); host.send({ type: "view", id }); }}
        >
          <ViewTabs
            items={tabs}
            defaultOrder={defaultOrder}
            onOrder={(order) => update({ viewOrder: sameOrder(order, defaultOrder) ? undefined : order })}
          />
          {error && <div role="alert" className="shrink-0 px-3 pt-1 text-destructive">{error}</div>}
          <FilterBar ui={ui} range={d.range} board={d.visible} matched={d.shown} onChange={update} extra={<span className="ml-auto flex gap-1.5">{!hasVsCodeApi() && <ThemeControls />}<Button variant="outline" size="sm" onClick={() => setGithubOpen(true)}>Sync to GitHub</Button><Button variant="outline" size="sm" onClick={() => setExportOpen(true)}>Export</Button></span>} />
          <StatusBar raw={raw} ui={ui} onChange={update} />
          <SprintStrip ui={ui} board={raw} onComplete={setCompleting} />
          {raw && d.shown && d.visible ? (SV.summary(raw, ui.hiddenStatuses).allHidden ? null : (
            available.map((v) => (
              <TabsContent key={v.id} value={v.id}>
                {renderView(v.id, d.shown!, d.unscoped!, raw, host, ui, update, setDetailPath, setCompleting)}
              </TabsContent>
            ))
          )) : (
            <div className="p-6 text-muted-foreground" role="status">{error ? "" : "Loading…"}</div>
          )}
        </Tabs>
        <DeleteConfirm host={host} />
        <EditDialogs host={host} board={raw} />
        <ExportDialog host={host} board={raw} ui={ui} open={exportOpen} onOpenChange={setExportOpen} />
        <GithubDialog host={host} github={raw?.github ?? undefined} open={githubOpen} onOpenChange={setGithubOpen} />
        <CompleteSprintDialog host={host} board={raw} sprintId={completing} onClose={() => setCompleting(null)} onPlanNext={(next) => { setCompleting(null); update({ view: "sprint", sprintScope: next ?? "active" }); }} />
        <DetailPanel host={host} board={raw} path={detailPath} onOpenTask={setDetailPath} onClose={closeDetail} />
      </div>
    </TooltipProvider>
  );
}

function renderView(id: string, board: BoardData, unscoped: BoardData, full: BoardData, host: Host, ui: UiState, update: (p: Partial<UiState>) => void, openTask: (path: string) => void, completeSprint: (id: string) => void) {
  const v = VIEWS.find((x) => x.id === id)!;
  const C = v.component;
  return <C board={board} unscoped={unscoped} full={full} host={host} ui={ui} update={update} openTask={openTask} completeSprint={completeSprint} />;
}
