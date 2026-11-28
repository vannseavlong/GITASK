// The sprint messages, handled the same way by the VS Code extension and `gitask serve`. No `vscode` import.
// Hosts run these through their one write queue; core does not queue concurrent writes itself.
import { applySprintClose, createSprint, loadBoard, planSprintClose, readSprints, setEstimate, setTaskSprint, startSprint, updateSprint } from "gitask-core";
import type { HostMessage, Task, WebviewMessage } from "gitask-core";

export type SprintMessage = Extract<WebviewMessage, { type: "createSprint" | "updateSprint" | "startSprint" | "setTaskSprint" | "setEstimate" | "sprintClosePlan" | "completeSprint" }>;

/** Refuses a sprint that does not exist or is closed. Call before creating a task meant for it. */
export async function assertSprintOpen(dir: string, id: string): Promise<void> {
  const sprint = (await loadBoard(dir)).sprints?.list.find((s) => s.id === id);
  if (!sprint) throw new Error(`No sprint ${id}`);
  if (sprint.state === "closed") throw new Error(`${id} is closed`);
}

/** The task of a message path, looked up on the board: a message never names a file core would not list. */
async function taskAt(dir: string, path: string): Promise<Task> {
  const task = (await loadBoard(dir)).columns.flatMap((c) => c.tasks).find((t) => t.path === path);
  if (!task) throw new Error("task not found");
  return task;
}

/** The preview. Choices for tasks that are no longer unfinished are dropped: only the apply is strict. */
async function closePlan(dir: string, m: Extract<SprintMessage, { type: "sprintClosePlan" }>): Promise<HostMessage> {
  try {
    const board = await loadBoard(dir);
    const reset = m.resetStatus ? undefined : null;
    const unfinished = new Set(planSprintClose(board, m.id, {}, reset).items.map((i) => i.path));
    const actions = Object.fromEntries(Object.entries(m.actions).filter(([path]) => unfinished.has(path)));
    const plan = planSprintClose(board, m.id, actions, reset);
    const { skipped } = await readSprints(dir); // the apply refuses these: never show a plan that cannot run
    return { type: "sprintClosePlanResult", plan: skipped.length ? { ...plan, problems: [...plan.problems, `Cannot read ${skipped.join(", ")}`] } : plan };
  } catch (e) {
    return { type: "sprintClosePlanResult", error: (e as Error).message };
  }
}

async function complete(dir: string, m: Extract<SprintMessage, { type: "completeSprint" }>, opts: { commit: boolean }): Promise<HostMessage> {
  try {
    const items = Object.entries(m.actions).map(([path, action]) => ({ path, action }));
    const r = await applySprintClose(dir, { sprint: m.id, resetStatus: m.resetStatus ? undefined : null, items }, m.planHash, opts);
    const summary = `${r.sprint} closed: ${r.done} done, ${r.toBacklog} to backlog${r.next ? `, ${r.toNext} to ${r.next}` : ""}.${r.committed ? "" : " Not committed."}`;
    return { type: "sprintCompleted", ok: true, summary, ...(r.next ? { next: r.next } : {}) };
  } catch (e) {
    return { type: "sprintCompleted", ok: false, error: (e as Error).message };
  }
}

/**
 * Create, edit and start answer `sprintSaved` (also on failure, so the dialog can show why). The two task messages
 * answer nothing and throw on failure.
 */
export async function handleSprintMessage(dir: string, m: SprintMessage, opts: { commit: boolean }): Promise<HostMessage | undefined> {
  if (m.type === "sprintClosePlan") return closePlan(dir, m);
  if (m.type === "completeSprint") return complete(dir, m, opts);
  if (m.type === "setTaskSprint") return void (await setTaskSprint(await taskAt(dir, m.path), m.sprint, opts));
  if (m.type === "setEstimate") return void (await setEstimate(await taskAt(dir, m.path), m.value, opts));
  try {
    let id: string;
    if (m.type === "createSprint") {
      const { type: _t, ...input } = m;
      id = (await createSprint(dir, input, opts)).sprint.id;
    } else if (m.type === "updateSprint") {
      id = (await updateSprint(dir, m.id, m.patch, opts)).sprint.id;
    } else id = (await startSprint(dir, m.id, opts)).sprint.id;
    return { type: "sprintSaved", ok: true, id };
  } catch (e) {
    return { type: "sprintSaved", ok: false, error: (e as Error).message };
  }
}
