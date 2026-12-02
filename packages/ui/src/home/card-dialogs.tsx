import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { MultiHost } from "@/host/index.ts";
import { checkName } from "@/lib/multi.ts";

/** Rename a project (the name GITASK shows; the folder and the repo are not touched). */
export function RenameProjectDialog({ multi, project, onClose, onDone }: { multi: MultiHost; project: { id: string; name: string } | null; onClose: () => void; onDone: () => void }) {
  const [text, setText] = React.useState("");
  const [error, setError] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { if (project) { setText(project.name); setError(""); setBusy(false); } }, [project]);
  const submit = async () => {
    if (!project || busy) return;
    const c = checkName(text);
    if (!c.ok) return setError(c.error);
    setBusy(true);
    const r = await multi.renameProject(project.id, c.name);
    setBusy(false);
    if (r.ok) { onDone(); onClose(); } else setError(r.error);
  };
  return (
    <Dialog open={!!project} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="w-96 max-w-[95vw]" aria-describedby="rename-project-desc">
        <DialogHeader>
          <DialogTitle>Rename project</DialogTitle>
          <DialogDescription id="rename-project-desc">Only the name shown in GITASK changes.</DialogDescription>
        </DialogHeader>
        <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <label htmlFor="rename-project-name" className="text-sm font-medium">Name</label>
          <Input id="rename-project-name" autoFocus value={text} maxLength={80} aria-invalid={Boolean(error)} aria-describedby="rename-project-error" onChange={(e) => { setText(e.target.value); setError(""); }} />
          <p id="rename-project-error" role="alert" className="min-h-4 text-xs text-destructive">{error}</p>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={busy || !text.trim()}>Save</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Confirm taking a project off the list. Nothing on disk is deleted. */
export function RemoveProjectDialog({ multi, project, onClose, onDone }: { multi: MultiHost; project: { id: string; name: string } | null; onClose: () => void; onDone: () => void }) {
  const [error, setError] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { if (project) { setError(""); setBusy(false); } }, [project]);
  const remove = async () => {
    if (!project || busy) return;
    setBusy(true);
    const r = await multi.removeProject(project.id);
    setBusy(false);
    if (r.ok) { onDone(); onClose(); } else setError(r.error);
  };
  return (
    <Dialog open={!!project} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="w-96 max-w-[95vw]" aria-describedby="remove-project-desc">
        <DialogHeader>
          <DialogTitle>Remove {project?.name} from the list?</DialogTitle>
          <DialogDescription id="remove-project-desc">GITASK stops showing it. The repository and its Tasks folder are not touched. Run <code>gitask open</code> there to add it again.</DialogDescription>
        </DialogHeader>
        <p role="alert" className="min-h-4 text-xs text-destructive">{error}</p>
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>Keep</Button>
          <Button variant="destructive" disabled={busy} onClick={() => void remove()}>Remove from list</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
