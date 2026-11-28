import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { SprintClosePlan } from "gitask-core";
import { closeOverrides, estimateUnit } from "@host-src/sprint-scope.ts";
import type { BoardData, Host } from "@/host/index.ts";

type Phase = "loading" | "plan" | "applying" | "done";
type Actions = Record<string, "backlog" | "next">;

const actionsOf = (plan: SprintClosePlan): Actions => Object.fromEntries(plan.items.map((i) => [i.path, i.action]));
const points = (list: { estimate?: number }[]) => Math.round(list.reduce((n, t) => n + (t.estimate ?? 0), 0) * 100) / 100;

function Tile({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-md border border-border p-2">
      <div className="text-lg font-semibold">{value}</div>
      <div className="text-[11px] uppercase opacity-70">{label}</div>
    </div>
  );
}

/**
 * Close a sprint: the host plans, the user picks where each unfinished task goes, and only the confirm button sends
 * `completeSprint` with the hash of the plan on screen.
 */
export function CompleteSprintDialog({ host, board, sprintId, onClose, onPlanNext }: {
  host: Host;
  board: BoardData | null;
  sprintId: string | null;
  onClose: () => void;
  onPlanNext: (next: string | undefined) => void;
}) {
  const [phase, setPhaseState] = React.useState<Phase>("loading");
  const phaseRef = React.useRef<Phase>("loading"); // what a reply that arrives now must respect
  const setPhase = React.useCallback((p: Phase) => { phaseRef.current = p; setPhaseState(p); }, []);
  const [plan, setPlan] = React.useState<SprintClosePlan | null>(null);
  const [error, setError] = React.useState("");
  const [summary, setSummary] = React.useState("");
  const [next, setNext] = React.useState<string | undefined>();
  const [reset, setReset] = React.useState(true);
  const waiting = React.useRef(0); // plan requests not yet answered: only the last answer counts
  const choices = React.useRef<Actions>({});

  const request = React.useCallback((actions: Actions, resetStatus: boolean) => {
    if (!sprintId) return;
    choices.current = actions;
    waiting.current++;
    setPhase("loading");
    host.send({ type: "sprintClosePlan", id: sprintId, actions, resetStatus });
  }, [host, sprintId, setPhase]);

  const resetRef = React.useRef(reset);
  resetRef.current = reset;

  React.useEffect(() => {
    if (!sprintId) return;
    return host.onMessage((m) => {
      if (m.type === "sprintClosePlanResult") {
        waiting.current = Math.max(0, waiting.current - 1);
        // A late preview must not replace a running or finished close.
        if (waiting.current || phaseRef.current !== "loading") return;
        setPlan(m.plan ?? null);
        if (m.error) setError(m.error);
        setPhase("plan");
      }
      if (m.type === "sprintCompleted") {
        if (m.ok) {
          setSummary(m.summary ?? "Sprint closed.");
          setNext(m.next);
          setError("");
          setPhase("done");
        } else {
          // Nothing changed. Show why, and plan again so the next confirm matches what is on disk now.
          const why = m.error ?? "";
          setError(why.includes("could not be put back") ? why : `Nothing was changed. ${why}`);
          request(choices.current, resetRef.current);
        }
      }
      if (m.type === "error" && phaseRef.current !== "done") {
        setError(m.message);
        waiting.current = 0; // a rejected request is never answered with a plan
        // Mid-apply the error may be unrelated: plan again, and a real success still arrives as `sprintCompleted`.
        if (phaseRef.current === "applying") request(choices.current, resetRef.current);
        else setPhase("plan");
      }
    });
  }, [host, sprintId, request, setPhase]);

  React.useEffect(() => {
    if (!sprintId) return;
    setPlan(null); setError(""); setSummary(""); setNext(undefined); setReset(true);
    waiting.current = 0;
    setPhase("loading");
    request({}, true);
  }, [sprintId, request, setPhase]);

  const sprint = board?.sprints?.list.find((s) => s.id === sprintId);
  const unit = board?.sprints && estimateUnit(board.sprints);
  const canReset = board?.sprints?.config.resetStatus != null;
  const fallback = board?.sprints?.config.unfinished ?? "backlog";
  const busy = phase !== "plan"; // no change while a preview or the close is on its way
  const choose = (actions: Actions) => { setError(""); request(closeOverrides(actions, fallback), reset); };
  const toAll = (action: "backlog" | "next") => choose(Object.fromEntries((plan?.items ?? []).map((i) => [i.path, action])));
  const confirm = () => {
    if (!plan || !sprintId) return;
    setError("");
    setPhase("applying");
    choices.current = closeOverrides(actionsOf(plan), fallback);
    host.send({ type: "completeSprint", id: sprintId, actions: choices.current, resetStatus: reset, planHash: plan.planHash, confirmed: true });
  };
  const column = (id: string) => id.replace(/^\d+-/, "");

  return (
    <Dialog open={sprintId !== null} onOpenChange={(o) => { if (!o && phase !== "applying") onClose(); }}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-auto" aria-describedby="complete-desc">
        <DialogHeader>
          <DialogTitle>{phase === "done" ? "Sprint completed" : `Complete ${sprint?.name ?? sprintId ?? "sprint"}`}</DialogTitle>
          <DialogDescription id="complete-desc">
            {phase === "done" ? "The sprint is closed." : "Done tasks stay where they are. Choose where each unfinished task goes. Nothing changes until you confirm."}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 text-xs">
          {error && <p role="alert" className="m-0 text-destructive">{error}</p>}
          {phase === "done" ? (
            <p role="status" className="m-0">{summary}</p>
          ) : !plan ? (
            phase === "loading" && <p role="status" className="m-0">Planning…</p>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-2">
                <Tile label="Done" value={plan.done.length} />
                <Tile label="Unfinished" value={plan.items.length} />
                {unit && <Tile label={`Done ${unit}`} value={`${points(plan.done)}/${points([...plan.done, ...plan.items])}`} />}
              </div>
              {plan.items.length > 0 && (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <span>Apply to all:</span>
                    <Button size="sm" variant="secondary" disabled={busy} onClick={() => toAll("backlog")}>Backlog</Button>
                    <Button size="sm" variant="secondary" disabled={busy} onClick={() => toAll("next")}>Next sprint</Button>
                  </div>
                  <table className="w-full border-collapse text-left">
                    <caption className="sr-only">Unfinished tasks</caption>
                    <thead>
                      <tr className="border-b border-border"><th className="py-1 pr-2">Task</th><th className="py-1 pr-2">Now</th><th className="py-1">Goes to</th></tr>
                    </thead>
                    <tbody>
                      {plan.items.map((i) => (
                        <tr key={i.path} className="border-b border-border align-middle">
                          <td className="break-words py-1 pr-2"><span className="mr-1.5 font-mono opacity-70">{i.id}</span>{i.title}</td>
                          <td className="whitespace-nowrap py-1 pr-2">{column(i.column)}{i.to !== i.column && ` → ${column(i.to)}`}</td>
                          <td className="py-1">
                            <Select value={i.action} disabled={busy} onValueChange={(v) => choose({ ...actionsOf(plan), [i.path]: v as "backlog" | "next" })}>
                              <SelectTrigger aria-label={`Where ${i.title} goes`} className="h-6 text-xs"><SelectValue /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value="backlog">Backlog</SelectItem>
                                <SelectItem value="next">Next sprint</SelectItem>
                              </SelectContent>
                            </Select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}
              {canReset && (
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={reset} disabled={busy} onChange={(e) => { setReset(e.target.checked); setError(""); request(closeOverrides(actionsOf(plan), fallback), e.target.checked); }} />
                  Reset carried-over tasks to {column(board!.sprints!.config.resetStatus!)}
                </label>
              )}
              {plan.warnings.length > 0 && <ul className="m-0 pl-4 opacity-90">{plan.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
              {plan.problems.length > 0 && <ul role="alert" className="m-0 pl-4 text-destructive">{plan.problems.map((p) => <li key={p}>{p}</li>)}</ul>}
            </>
          )}
        </div>
        <DialogFooter>
          {phase === "done" ? (
            <>
              <Button variant="secondary" onClick={onClose}>Close</Button>
              <Button onClick={() => onPlanNext(next)}>Plan next sprint</Button>
            </>
          ) : (
            <>
              <Button variant="secondary" disabled={phase === "applying"} onClick={onClose}>Cancel</Button>
              <Button disabled={phase !== "plan" || !plan || plan.problems.length > 0} onClick={confirm}>{phase === "applying" ? "Completing…" : "Complete sprint"}</Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
