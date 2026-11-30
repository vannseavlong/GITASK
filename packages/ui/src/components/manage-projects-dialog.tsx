import * as React from "react";
import { ArrowDown, ArrowUp, Pencil, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { MultiHost, ProjectInfo, ProjectResult } from "@/host/index.ts";
import { checkName, moveId } from "@/lib/multi.ts";
import { ProjectSwatch } from "@/shell/project-swatch.tsx";

/**
 * "Manage projects": rename, reorder, remove, and add by a typed folder path. The list lives on the shared server
 * (`~/.gitask/projects.json`). Removing only forgets the project: no file is touched. There is no folder browser: the
 * server checks the typed path itself and answers with the reason when it is not a project.
 */
export function ManageProjectsDialog({ multi, open, onOpenChange, onChanged }: { multi: MultiHost; open: boolean; onOpenChange: (o: boolean) => void; onChanged: () => void }) {
  const [list, setList] = React.useState<ProjectInfo[]>([]);
  const [renaming, setRenaming] = React.useState<{ id: string; text: string } | null>(null);
  const [removing, setRemoving] = React.useState<string | null>(null);
  const [path, setPath] = React.useState("");
  const [error, setError] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  const load = React.useCallback(() => multi.listProjects().then(setList, (e: unknown) => setError(e instanceof Error ? e.message : String(e))), [multi]);
  React.useEffect(() => {
    if (!open) return;
    setRenaming(null); setRemoving(null); setPath(""); setError("");
    void load();
  }, [open, load]);

  /** Run one change; on success reload the list, on failure show the server's reason. */
  const run = async (job: () => Promise<ProjectResult>, after?: () => void) => {
    setBusy(true); setError("");
    const r = await job();
    setBusy(false);
    if (!r.ok) { setError(r.error); void load(); return; } // the list may be stale (another window changed it): show the truth for the next click
    await load();
    onChanged();
    after?.();
  };

  const submitRename = () => {
    if (!renaming || busy) return;
    const c = checkName(renaming.text);
    if (!c.ok) return setError(c.error);
    void run(() => multi.renameProject(renaming.id, c.name), () => setRenaming(null));
  };
  const submitAdd = () => {
    if (busy) return;
    if (!path.trim()) return setError("Type the path of a repository folder.");
    void run(() => multi.addProject(path.trim()), () => setPath(""));
  };
  const ids = list.map((p) => p.id);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[34rem] max-w-[95vw]" aria-describedby="manage-projects-desc">
        <DialogHeader>
          <DialogTitle>Manage projects</DialogTitle>
          <DialogDescription id="manage-projects-desc">The projects GITASK shows on Home. Removing one only takes it off this list; its files stay where they are.</DialogDescription>
        </DialogHeader>
        <ul className="grid max-h-72 gap-1 overflow-auto" aria-label="Projects">
          {list.length === 0 && <li className="text-sm text-muted-foreground">No projects yet.</li>}
          {list.map((p, i) => (
            <li key={p.id} className="flex items-center gap-2 rounded-md border border-border px-2 py-1.5">
              <ProjectSwatch id={p.id} color={p.cover?.value} size={20} />
              {renaming?.id === p.id ? (
                <form className="flex min-w-0 flex-1 items-center gap-1" onSubmit={(e) => { e.preventDefault(); submitRename(); }}>
                  <Input autoFocus aria-label={`New name for ${p.name}`} value={renaming.text} maxLength={80} onChange={(e) => { setRenaming({ id: p.id, text: e.target.value }); setError(""); }} />
                  <Button type="submit" size="sm" disabled={busy}>Save</Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => { setRenaming(null); setError(""); }}>Cancel</Button>
                </form>
              ) : removing === p.id ? (
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                  <span className="text-sm">Remove <strong>{p.name}</strong> from the list? Files are not deleted.</span>
                  <Button size="sm" variant="destructive" disabled={busy} onClick={() => void run(() => multi.removeProject(p.id), () => { setRemoving(null); if (p.id === multi.projectId) multi.navigate({ home: true }); })}>Remove</Button>
                  <Button size="sm" variant="ghost" onClick={() => setRemoving(null)}>Keep</Button>
                </div>
              ) : (
                <>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2"><span className="truncate text-sm font-medium">{p.name}</span>{p.missing && <Badge variant="outline">missing</Badge>}</span>
                    <span className="block truncate text-xs text-muted-foreground" title={p.path}>{p.path}</span>
                  </span>
                  <Button size="icon" variant="ghost" aria-label={`Move ${p.name} up`} disabled={busy || i === 0} onClick={() => void run(() => multi.reorderProjects(moveId(ids, p.id, -1)))}><ArrowUp aria-hidden /></Button>
                  <Button size="icon" variant="ghost" aria-label={`Move ${p.name} down`} disabled={busy || i === list.length - 1} onClick={() => void run(() => multi.reorderProjects(moveId(ids, p.id, 1)))}><ArrowDown aria-hidden /></Button>
                  <Button size="icon" variant="ghost" aria-label={`Rename ${p.name}`} disabled={busy} onClick={() => { setRenaming({ id: p.id, text: p.name }); setError(""); }}><Pencil aria-hidden /></Button>
                  <Button size="icon" variant="ghost" aria-label={`Remove ${p.name} from the list`} disabled={busy} onClick={() => { setRemoving(p.id); setError(""); }}><Trash2 aria-hidden /></Button>
                </>
              )}
            </li>
          ))}
        </ul>
        <form className="grid gap-1.5" onSubmit={(e) => { e.preventDefault(); submitAdd(); }}>
          <label htmlFor="add-project-path" className="text-sm font-medium">Add a project</label>
          <div className="flex gap-2">
            <Input id="add-project-path" value={path} placeholder="/path/to/repo" autoComplete="off" spellCheck={false} aria-invalid={Boolean(error)} aria-describedby={error ? "manage-projects-error" : undefined} onChange={(e) => { setPath(e.target.value); setError(""); }} />
            <Button type="submit" disabled={busy || !path.trim()}>Add</Button>
          </div>
          <p className="text-xs text-muted-foreground">A folder inside a git repository that already has a Tasks folder (run <code>gitask init</code> there first).</p>
        </form>
        <p id="manage-projects-error" role="alert" className="min-h-4 text-xs text-destructive">{error}</p>
        <DialogFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
