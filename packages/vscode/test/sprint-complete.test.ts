import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadBoard, validateMessage } from "../../core/src/index.ts";
import { createHandler } from "../../cli/src/handler.ts";
import type { SprintClosePlan } from "../../core/src/index.ts";

const ctx = { tasksDir: "/t/Tasks", columns: ["2-todo"], views: [] };
const path = "/t/Tasks/2-todo/a.md";
const base = { type: "completeSprint", id: "S1", actions: { [path]: "next" }, resetStatus: true, planHash: "0123456789abcdef", confirmed: true };

test("completeSprint is refused without confirm, a hash or task paths", () => {
  assert.equal(validateMessage(base, ctx).ok, true);
  assert.equal(validateMessage({ ...base, type: "sprintClosePlan" }, ctx).ok, true);
  for (const bad of [
    { confirmed: undefined }, { confirmed: "true" }, { planHash: undefined }, { planHash: "x" }, { id: "S0" }, { resetStatus: "2-todo" },
    { actions: null }, { actions: [] }, { actions: { [path]: "delete" } }, { actions: { "/etc/passwd.md": "next" } }, { actions: { __proto__x: "next" } },
    { actions: Object.fromEntries(Array.from({ length: 501 }, (_, i) => [`/t/Tasks/2-todo/${i}.md`, "next"])) },
  ]) {
    assert.equal(validateMessage({ ...base, ...bad }, ctx).ok, false, JSON.stringify(bad).slice(0, 80));
  }
});

test("gitask serve: plan, a stale hash changes nothing, then close both ways", async () => {
  const root = mkdtempSync(join(tmpdir(), "gitask-close-"));
  const dir = join(root, "Tasks");
  for (const c of ["1-backlog", "2-todo", "3-in-progress", "5-done"]) mkdirSync(join(dir, c), { recursive: true });
  mkdirSync(join(dir, "_sprints"));
  writeFileSync(join(dir, "gitask.json"), '{"sprint":{}}');
  writeFileSync(join(dir, "_sprints", "S1.md"), "# One\n\n- **State:** active\n\n## Summary\n");
  for (const [c, n] of [["2-todo", "a"], ["3-in-progress", "b"], ["5-done", "c"]]) writeFileSync(join(dir, c, `${n}.md`), `# ${n}\n\n- **Sprint:** S1\n`);
  const g = (...a: string[]) => execFileSync("git", a, { cwd: root, stdio: "pipe" }).toString().trim();
  g("init", "-q"); g("config", "user.email", "t@t.t"); g("config", "user.name", "T"); g("add", "--", "Tasks"); g("commit", "-qm", "init");
  const h = createHandler({ dir });
  const at = (c: string, n: string) => join(dir, c, `${n}.md`);
  const plan = async (actions: object) => ((await h.handle({ type: "sprintClosePlan", id: "S1", actions, resetStatus: false })).reply as { plan: SprintClosePlan }).plan;

  // a choice for a task that is not unfinished is dropped from the preview
  const p = await plan({ [at("3-in-progress", "b")]: "next", [at("5-done", "c")]: "backlog" });
  assert.deepEqual(p.items.map((i) => [i.id, i.action, i.to]), [["a", "backlog", "1-backlog"], ["b", "next", "3-in-progress"]]);
  const actions = Object.fromEntries(p.items.map((i) => [i.path, i.action]));
  const send = (planHash: string) => h.handle({ type: "completeSprint", id: "S1", actions, resetStatus: false, planHash, confirmed: true });

  const head = g("rev-parse", "HEAD");
  const stale = (await send("0000000000000000")).reply as { ok: boolean; error: string };
  assert.equal(stale.ok, false);
  assert.match(stale.error, /plan again/);
  assert.equal((await h.handle({ type: "completeSprint", id: "S1", actions, resetStatus: false, planHash: p.planHash })).status, 400);
  assert.equal(g("rev-parse", "HEAD"), head);

  assert.deepEqual((await send(p.planHash)).reply, { type: "sprintCompleted", ok: true, summary: "S1 closed: 1 done, 1 to backlog, 1 to S2.", next: "S2" });
  const tasks = (await loadBoard(dir)).columns.flatMap((c) => c.tasks);
  assert.deepEqual(tasks.map((t) => [t.id, t.column, t.sprint]), [["a", "1-backlog", undefined], ["b", "3-in-progress", "S2"], ["c", "5-done", "S1"]]);
  assert.equal(g("status", "--porcelain"), "");
  assert.match(((await h.handle({ type: "sprintClosePlan", id: "S1", actions: {}, resetStatus: true })).reply as { error: string }).error, /Only the active sprint/);
});
