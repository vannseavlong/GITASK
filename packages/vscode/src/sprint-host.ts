// The sprint messages, handled the same way by the VS Code extension and `gitask serve`. No `vscode` import.
// Hosts run these through their one write queue; core does not queue concurrent writes itself.
import { createSprint, loadBoard, setEstimate, setTaskSprint, startSprint, updateSprint } from "gitask-core";
import type { HostMessage, Task, WebviewMessage } from "gitask-core";

export type SprintMessage = Extract<WebviewMessage, { type: "createSprint" | "updateSprint" | "startSprint" | "setTaskSprint" | "setEstimate" }>;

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

/**
 * Create, edit and start answer `sprintSaved` (also on failure, so the dialog can show why). The two task messages
 * answer nothing and throw on failure.
 */
export async function handleSprintMessage(dir: string, m: SprintMessage, opts: { commit: boolean }): Promise<HostMessage | undefined> {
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
