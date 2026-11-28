import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/edit-dialogs.tsx";
import type { Sprint, SprintData } from "gitask-core";
import { isAmount, MAX_SPRINT_GOAL, MAX_SPRINT_NAME } from "@core-src/sprint-rules.ts";
import type { Host, WebviewMessage } from "@/host/index.ts";

/** New sprint, or edit `sprint`. Stays open with the reason when the host refuses. */
export function SprintDialog({ host, data, sprint, open, onOpenChange, onCreated }: {
  host: Host;
  data: SprintData;
  sprint?: Sprint;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onCreated?: (id: string) => void;
}) {
  const [name, setName] = React.useState("");
  const [goal, setGoal] = React.useState("");
  const [start, setStart] = React.useState("");
  const [end, setEnd] = React.useState("");
  const [capacity, setCapacity] = React.useState("");
  const [error, setError] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setName(sprint?.name ?? ""); setGoal(sprint?.goal ?? ""); setStart(sprint?.start ?? ""); setEnd(sprint?.end ?? "");
    setCapacity(sprint?.capacity === undefined ? "" : String(sprint.capacity)); setError(""); setBusy(false);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  React.useEffect(() => {
    if (!open || !busy) return;
    return host.onMessage((m) => {
      if (m.type === "error") { setBusy(false); setError(m.message); }
      if (m.type !== "sprintSaved") return;
      setBusy(false);
      if (!m.ok) return setError(m.error ?? "Could not save the sprint.");
      if (!sprint && m.id) onCreated?.(m.id);
      onOpenChange(false);
    });
  }, [open, busy, host, sprint, onCreated, onOpenChange]);

  const submit = () => {
    const amount = capacity.trim() === "" ? null : Number(capacity);
    if (amount !== null && !isAmount(amount)) return setError("Capacity must be a number from 0 with at most 2 decimals.");
    if (start && end && end < start) return setError("End must not be before start.");
    const next = { name: name.trim(), goal: goal.trim(), start, end };
    let message: WebviewMessage;
    if (sprint) {
      if (!next.name) return setError("Name must not be empty.");
      const patch: Extract<WebviewMessage, { type: "updateSprint" }>["patch"] = {};
      if (next.name !== sprint.name) patch.name = next.name;
      if (next.goal !== (sprint.goal ?? "")) patch.goal = next.goal || null;
      if (next.start !== (sprint.start ?? "")) patch.start = next.start || null;
      if (next.end !== (sprint.end ?? "")) patch.end = next.end || null;
      if (amount !== (sprint.capacity ?? null)) patch.capacity = amount;
      if (!Object.keys(patch).length) return onOpenChange(false);
      message = { type: "updateSprint", id: sprint.id, patch };
    } else {
      message = { type: "createSprint", name: next.name || undefined, goal: next.goal || undefined, start: start || undefined, end: end || undefined, capacity: amount ?? undefined };
    }
    setError(""); setBusy(true);
    // The listener above must be in place before the host can answer.
    setTimeout(() => host.send(message), 0);
  };

  const unit = data.config.estimate === "none" ? "" : data.config.estimate;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-80" aria-describedby="sprint-desc">
        <DialogHeader>
          <DialogTitle>{sprint ? `Edit ${sprint.id}` : "New sprint"}</DialogTitle>
          <DialogDescription id="sprint-desc">Everything is optional. Empty dates are filled when the sprint starts ({data.config.lengthDays} days).</DialogDescription>
        </DialogHeader>
        <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <Field label="Name" htmlFor="sprint-name"><Input id="sprint-name" autoFocus value={name} maxLength={MAX_SPRINT_NAME} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Goal" htmlFor="sprint-goal"><Input id="sprint-goal" value={goal} maxLength={MAX_SPRINT_GOAL} onChange={(e) => setGoal(e.target.value)} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Start" htmlFor="sprint-start"><Input id="sprint-start" type="date" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
            <Field label="End" htmlFor="sprint-end"><Input id="sprint-end" type="date" value={end} onChange={(e) => setEnd(e.target.value)} /></Field>
          </div>
          {unit && <Field label={`Capacity (${unit})`} htmlFor="sprint-capacity"><Input id="sprint-capacity" inputMode="decimal" value={capacity} onChange={(e) => setCapacity(e.target.value)} /></Field>}
          {error && <span role="alert" className="text-xs text-destructive">{error}</span>}
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? "Saving…" : sprint ? "Save" : "Create"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
