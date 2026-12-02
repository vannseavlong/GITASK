import { test } from "node:test";
import assert from "node:assert/strict";
import { closeOverrides, dateTile, filterSprint, resolveScope, sprintDates, sprintProgress } from "../src/sprint-scope.ts";
import type { Sprint, SprintData } from "../../core/src/types.ts";

const sprint = (id: string, state: Sprint["state"], extra: Partial<Sprint> = {}): Sprint => ({ id, name: id, path: `/t/_sprints/${id}.md`, state, ...extra });
const data = (over: Partial<SprintData> = {}, estimate: "points" | "hours" | "none" = "points"): SprintData => ({
  config: { lengthDays: 14, estimate, doneColumns: ["5-done"], unfinished: "backlog", resetStatus: "2-todo" },
  list: [sprint("S1", "closed"), sprint("S2", "active")],
  active: "S2",
  ...over,
});
const t = (id: string, column: string, extra: { sprint?: string; estimate?: number } = {}) => ({ id, column, ...extra });
const board = (sprints?: SprintData) => ({
  ...(sprints ? { sprints } : {}),
  columns: [
    { id: "2-todo", tasks: [t("a", "2-todo", { sprint: "S2", estimate: 3 }), t("b", "2-todo"), t("c", "2-todo", { sprint: "S1" })] },
    { id: "5-done", tasks: [t("d", "5-done", { sprint: "S2", estimate: 2.5 }), t("e", "5-done")] },
  ],
});
const ids = (b: ReturnType<typeof board>) => b.columns.flatMap((c) => c.tasks.map((x) => x.id));

test("resolveScope: default is the active sprint, else all; unknown falls back to all", () => {
  const id = (saved: string | undefined, d: SprintData | undefined) => {
    const s = resolveScope(saved, d);
    return s.kind === "sprint" ? s.sprint.id : s.kind;
  };
  assert.equal(id(undefined, data()), "S2");
  assert.equal(id("active", data()), "S2");
  assert.equal(id("S1", data()), "S1");
  assert.equal(id("all", data()), "all");
  assert.equal(id("backlog", data()), "backlog");
  assert.equal(id("S9", data()), "all");
  assert.equal(id(undefined, data({ active: undefined })), "all");
  assert.equal(id("active", data({ active: undefined })), "all");
  assert.equal(id("S1", undefined), "all");
  assert.equal(id("backlog", data({ list: [], active: undefined })), "all");
});

test("filterSprint: sprint, backlog without done tasks, all; off changes nothing", () => {
  assert.deepEqual(ids(filterSprint(board(data()), undefined)), ["a", "d"]);
  assert.deepEqual(ids(filterSprint(board(data()), "S1")), ["c"]);
  assert.deepEqual(ids(filterSprint(board(data()), "backlog")), ["b"]);
  const b = board(data());
  assert.equal(filterSprint(b, "all"), b);
  const off = board();
  assert.equal(filterSprint(off, "backlog"), off);
});

test("sprintProgress: counts and points; points hidden without estimates or with estimate none", () => {
  assert.deepEqual(sprintProgress(board(data()), "S2"), { done: 1, total: 2, points: { done: 2.5, total: 5.5, unit: "pts" } });
  assert.deepEqual(sprintProgress(board(data({}, "hours")), "S2").points?.unit, "h");
  assert.deepEqual(sprintProgress(board(data({}, "none")), "S2"), { done: 1, total: 2 });
  assert.deepEqual(sprintProgress(board(data()), "S1"), { done: 0, total: 1 });
});

test("sprintDates: days left, today, overdue, and not active", () => {
  const s = sprint("S2", "active", { start: "2026-11-16", end: "2026-11-29" });
  assert.deepEqual(sprintDates(s, "2026-11-24"), { range: "Nov 16 – Nov 29", status: "5 days left", overdue: false });
  assert.equal(sprintDates(s, "2026-11-28").status, "1 day left");
  assert.equal(sprintDates(s, "2026-11-29").status, "ends today");
  assert.deepEqual(sprintDates(s, "2026-12-01"), { range: "Nov 16 – Nov 29", status: "ended 2 days ago", overdue: true });
  assert.deepEqual(sprintDates(sprint("S1", "closed", { end: "2026-01-02" }), "2026-12-01"), { range: "? – Jan 2", status: "closed", overdue: false });
  assert.deepEqual(sprintDates(sprint("S3", "planned"), "2026-12-01"), { range: "", status: "planned", overdue: false });
});

test("closeOverrides keeps only what differs from the default", () => {
  assert.deepEqual(closeOverrides({ a: "backlog", b: "next" }, "backlog"), { b: "next" });
  assert.deepEqual(closeOverrides({ a: "next" }, "next"), {});
});

test("dateTile: never a blank value", () => {
  const s = (o: object) => ({ id: "S1", name: "S1", state: "active", ...o }) as never;
  const d = (sp: never, today = "2026-11-24") => dateTile(sp, sprintDates(sp, today));
  assert.deepEqual(d(s({ start: "2026-11-16", end: "2026-11-29" })), { value: "5 days", label: "left in the sprint" });
  assert.deepEqual(d(s({ start: "2026-11-16" })), { value: "active", label: "Nov 16 – ?" });
  assert.deepEqual(d(s({})), { value: "active", label: "no end date" });
  assert.deepEqual(d(s({ state: "planned", start: "2026-11-16", end: "2026-11-29" })), { value: "planned", label: "Nov 16 – Nov 29" });
  assert.equal(d(s({ end: "2026-11-20" })).value, "ended 4 days ago");
});
