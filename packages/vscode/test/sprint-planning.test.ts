import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadBoard, validateMessage } from "../../core/src/index.ts";
import { capacityUse, planningSprint } from "../src/sprint-scope.ts";
import { createHandler } from "../../cli/src/handler.ts";
import type { Sprint, SprintData } from "../../core/src/types.ts";

const sprint = (id: string, state: Sprint["state"], extra: Partial<Sprint> = {}): Sprint => ({ id, name: id, path: `/t/${id}.md`, state, ...extra });
const data = (list: Sprint[]): SprintData => ({
  config: { lengthDays: 14, estimate: "points", doneColumns: ["5-done"], unfinished: "backlog", resetStatus: "2-todo" },
  list,
  ...(list.some((s) => s.state === "active") ? { active: list.find((s) => s.state === "active")!.id } : {}),
});

test("planningSprint: scope when open, else active, else newest planned", () => {
  const d = data([sprint("S1", "closed"), sprint("S2", "active"), sprint("S3", "planned"), sprint("S4", "planned")]);
  assert.equal(planningSprint(d, "S3")!.id, "S3");
  for (const saved of [undefined, "all", "backlog", "S1", "S9"]) assert.equal(planningSprint(d, saved)!.id, "S2", String(saved));
  assert.equal(planningSprint(data([sprint("S1", "planned"), sprint("S2", "planned")]), undefined)!.id, "S2");
  assert.equal(planningSprint(data([sprint("S1", "closed")]), undefined), undefined);
});

test("capacityUse", () => {
  const board = { sprints: data([]), columns: [{ id: "2-todo", tasks: [{ column: "2-todo", sprint: "S1", estimate: 5 }, { column: "2-todo", sprint: "S1" }] }] };
  assert.deepEqual(capacityUse(board, sprint("S1", "active", { capacity: 4 })), { used: 5, capacity: 4, over: true });
  assert.deepEqual(capacityUse(board, sprint("S1", "active", { capacity: 5 })), { used: 5, capacity: 5, over: false });
  assert.equal(capacityUse(board, sprint("S1", "active")), undefined);
});

const ctx = { tasksDir: "/t/Tasks", columns: ["2-todo"], views: [] };
const path = "/t/Tasks/2-todo/a.md";

test("sprint messages: valid shapes pass and are cleaned", () => {
  const ok = (m: unknown) => {
    const r = validateMessage(m, ctx);
    assert.equal(r.ok, true, JSON.stringify(m));
    return (r as { message: unknown }).message;
  };
  assert.deepEqual(ok({ type: "createSprint" }), { type: "createSprint" });
  assert.deepEqual(ok({ type: "createSprint", name: " A ", capacity: 0, start: "2026-01-01", end: "2026-01-01" }), { type: "createSprint", name: "A", capacity: 0, start: "2026-01-01", end: "2026-01-01" });
  assert.deepEqual(ok({ type: "updateSprint", id: "S1", patch: { goal: null, end: null, capacity: null } }), { type: "updateSprint", id: "S1", patch: { goal: null, end: null, capacity: null } });
  ok({ type: "startSprint", id: "S12" });
  ok({ type: "setTaskSprint", path, sprint: null });
  ok({ type: "setEstimate", path, value: 2.5 });
  assert.equal((ok({ type: "new", column: "2-todo", sprint: "S1" }) as { sprint: string }).sprint, "S1");
});

test("sprint messages: bad input is refused", () => {
  const bad = [
    { type: "createSprint", name: "" }, { type: "createSprint", name: "a\nb" }, { type: "createSprint", goal: "x".repeat(201) },
    { type: "createSprint", capacity: -1 }, { type: "createSprint", capacity: "3" }, { type: "createSprint", start: "2026-02-30" },
    { type: "createSprint", start: "2026-02-02", end: "2026-02-01" }, { type: "createSprint", state: "active" }, { type: "createSprint", name: null },
    { type: "updateSprint", id: "S1", patch: {} }, { type: "updateSprint", id: "S1", patch: { name: null } }, { type: "updateSprint", id: "../S1", patch: { name: "x" } },
    { type: "updateSprint", id: "S1" }, { type: "startSprint", id: "S0" }, { type: "startSprint" },
    { type: "setTaskSprint", path: "/t/Tasks/_sprints/S1.md", sprint: "S1" }, { type: "setTaskSprint", path, sprint: "next" },
    { type: "setEstimate", path, value: 1.234 }, { type: "setEstimate", path, value: Infinity }, { type: "setEstimate", path: "/etc/x.md", value: 1 },
    { type: "new", column: "2-todo", sprint: "S1\n" },
  ];
  for (const m of bad) assert.equal(validateMessage(m, ctx).ok, false, JSON.stringify(m));
});

test("gitask serve handles sprint messages end to end", async () => {
  const root = mkdtempSync(join(tmpdir(), "gitask-plan-"));
  const dir = join(root, "Tasks");
  for (const c of ["1-backlog", "2-todo", "5-done"]) mkdirSync(join(dir, c), { recursive: true });
  writeFileSync(join(dir, "gitask.json"), '{"sprint":{}}');
  writeFileSync(join(dir, "2-todo", "a.md"), "# A\n");
  const g = (...a: string[]) => execFileSync("git", a, { cwd: root, stdio: "pipe" });
  g("init", "-q"); g("config", "user.email", "t@t.t"); g("config", "user.name", "T"); g("add", "--", "Tasks"); g("commit", "-qm", "init");
  const h = createHandler({ dir });
  const task = async (id = "a") => (await loadBoard(dir)).columns.flatMap((c) => c.tasks).find((t) => t.id === id);
  const file = (await task())!.path;

  assert.deepEqual((await h.handle({ type: "createSprint", name: "One", capacity: 8 })).reply, { type: "sprintSaved", ok: true, id: "S1" });
  assert.equal((await h.handle({ type: "setTaskSprint", path: file, sprint: "S1" })).reply, undefined);
  await h.handle({ type: "setEstimate", path: file, value: 3 });
  await h.handle({ type: "startSprint", id: "S1" });
  assert.deepEqual([(await task())!.sprint, (await task())!.estimate, (await loadBoard(dir)).sprints!.active], ["S1", 3, "S1"]);
  assert.deepEqual((await h.handle({ type: "startSprint", id: "S1" })).reply, { type: "sprintSaved", ok: false, error: "S1 is active" });
  assert.match(((await h.handle({ type: "setTaskSprint", path: file, sprint: "S9" })).reply as { message: string }).message, /No sprint S9/);

  await h.handle({ type: "new", column: "2-todo", id: "b", sprint: "S1" });
  assert.equal((await task("b"))!.sprint, "S1");
  assert.equal((await h.handle({ type: "new", column: "2-todo", id: "c", sprint: "S9" })).reply!.type, "error");
  assert.equal(await task("c"), undefined);
});
