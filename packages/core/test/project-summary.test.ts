import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, renameSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { projectSummary, weekOf } from "../src/index.ts";
import type { ProjectSummary } from "../src/index.ts";

const FOLDERS = ["1-backlog", "2-todo", "3-in-progress", "4-testing", "5-done", "6-deploy"];

function body(title: string, f: { owner?: string; due?: string; updated?: string; subs?: string[] } = {}) {
  const lines = [`# ${title}`, ""];
  if (f.owner) lines.push(`- **Owner:** ${f.owner}`);
  if (f.due) lines.push(`- **Due:** ${f.due}`);
  lines.push(`- **Started / updated:** 2026-01-01 / ${f.updated ?? "2026-01-01"}`, "", "## Goal", "x", "");
  if (f.subs) lines.push("## Sub-tasks", ...f.subs, "");
  return lines.join("\n");
}

function repo() {
  const root = mkdtempSync(join(tmpdir(), "gitask-summary-"));
  const tasks = join(root, "Tasks");
  for (const f of FOLDERS) mkdirSync(join(tasks, f), { recursive: true });
  const g = (...a: string[]) => execFileSync("git", a, { cwd: root, stdio: "pipe" }).toString().trim();
  g("init", "-q", "-b", "main");
  g("config", "user.email", "t@t.t");
  g("config", "user.name", "T");
  const commit = (date: string) => {
    g("add", "-A");
    execFileSync("git", ["commit", "-q", "-m", "c"], { cwd: root, stdio: "pipe", env: { ...process.env, GIT_AUTHOR_DATE: `${date}T12:00:00Z`, GIT_COMMITTER_DATE: `${date}T12:00:00Z` } });
  };
  const put = (folder: string, id: string, text: string) => writeFileSync(join(tasks, folder, `${id}.md`), text);
  const move = (id: string, from: string, to: string) => renameSync(join(tasks, from, `${id}.md`), join(tasks, to, `${id}.md`));
  return { root, tasks, g, commit, put, move };
}

// 2026-11-25 is a Wednesday: the week is Mon 2026-11-23 to Sun 2026-11-29.
const TODAY = "2026-11-25";
const ok = (r: Awaited<ReturnType<typeof projectSummary>>): ProjectSummary => {
  assert.equal(r.missing, undefined);
  return r as ProjectSummary;
};

test("weekOf: Monday to Sunday, including both edges", () => {
  assert.deepEqual(weekOf("2026-11-23"), { start: "2026-11-23", end: "2026-11-29" });
  assert.deepEqual(weekOf("2026-11-29"), { start: "2026-11-23", end: "2026-11-29" });
  assert.deepEqual(weekOf("2026-11-30"), { start: "2026-11-30", end: "2026-12-06" });
  assert.deepEqual(weekOf("2026-12-31"), { start: "2026-12-28", end: "2027-01-03" });
});

test("counts per column, open excludes done and deploy, colours kept", async () => {
  const r = repo();
  writeFileSync(join(r.tasks, "gitask.json"), JSON.stringify({ columns: { "2-todo": { color: "#d18616" } }, project: { title: "Acme" } }));
  r.put("1-backlog", "A", body("A"));
  r.put("2-todo", "B", body("B"));
  r.put("2-todo", "C", body("C"));
  r.put("5-done", "D", body("D", { updated: "2026-01-02" }));
  r.put("6-deploy", "E", body("E", { updated: "2026-01-02" }));
  r.commit("2026-11-01");
  const s = ok(await projectSummary(r.tasks, { today: TODAY }));
  assert.equal(s.title, "Acme");
  assert.equal(s.open, 3);
  assert.deepEqual(s.columns.map((c) => [c.id, c.count, c.done]), [["1-backlog", 1, false], ["2-todo", 2, false], ["3-in-progress", 0, false], ["4-testing", 0, false], ["5-done", 1, true], ["6-deploy", 1, true]]);
  assert.equal(s.columns[1].color, "#d18616");
  assert.equal(s.doneThisWeek, 0);
  assert.equal(s.lastActivity?.slice(0, 10), "2026-11-01");
});

test("late and due this week: today, week end, week boundary, no due date, done tasks ignored", async () => {
  const r = repo();
  r.put("2-todo", "Yesterday", body("y", { due: "2026-11-24" }));          // late
  r.put("2-todo", "Today", body("t", { due: TODAY }));                       // due this week, not late
  r.put("2-todo", "Sunday", body("s", { due: "2026-11-29" }));               // last day of the week
  r.put("2-todo", "Monday", body("m", { due: "2026-11-30" }));               // next week
  r.put("2-todo", "NoDue", body("n"));
  r.put("2-todo", "BadDue", body("b", { due: "2026-02-31" }));              // not a real date: no due
  r.put("5-done", "OldDone", body("o", { due: "2026-01-01", updated: "2026-01-01" })); // done, never late
  r.commit("2026-11-20");
  const s = ok(await projectSummary(r.tasks, { today: TODAY }));
  assert.equal(s.late, 1);
  assert.equal(s.dueThisWeek, 2);
  assert.equal(s.open, 6);
});

test("done this week uses the git move date; a move last week does not count", async () => {
  const r = repo();
  r.put("4-testing", "ThisWeek", body("a"));
  r.put("4-testing", "LastWeek", body("b"));
  r.put("4-testing", "SunBefore", body("c"));
  r.commit("2026-11-01");
  r.move("LastWeek", "4-testing", "5-done");
  r.commit("2026-11-20");
  r.move("SunBefore", "4-testing", "5-done");
  r.commit("2026-11-22"); // Sunday before the week
  r.move("ThisWeek", "4-testing", "6-deploy");
  r.commit("2026-11-23"); // Monday, first day
  const s = ok(await projectSummary(r.tasks, { today: TODAY }));
  assert.equal(s.doneThisWeek, 1);
  assert.equal(s.open, 0);
});

test("done without git history falls back to the updated date", async () => {
  const r = repo();
  r.put("5-done", "A", body("a", { updated: "2026-11-26" }));
  r.put("5-done", "B", body("b", { updated: "2026-11-10" }));
  const s = ok(await projectSummary(r.tasks, { today: TODAY }));
  assert.equal(s.doneThisWeek, 1);
});

test("people are ids and initials only; myTasks lists owned tasks and assigned sub-tasks, sorted by due", async () => {
  const r = repo();
  writeFileSync(join(r.tasks, "gitask.json"), JSON.stringify({ people: [{ id: "sam-lee", name: "Sam Lee", github: "samlee" }, { id: "ann", name: "Ann Roe" }] }));
  r.put("2-todo", "Late", body("late", { owner: "Sam Lee", due: "2026-11-01" }));
  r.put("2-todo", "NoDue", body("nodue", { owner: "samlee" }));
  r.put("3-in-progress", "Sub", body("sub", { owner: "Ann Roe", due: "2026-11-27", subs: ["- [ ] mine @sam-lee", "- [x] finished @sam-lee", "- [ ] theirs @ann"] }));
  r.put("5-done", "Closed", body("closed", { owner: "Sam Lee", updated: "2026-01-01" }));
  r.put("2-todo", "Other", body("other", { owner: "Ann Roe" }));
  const s = ok(await projectSummary(r.tasks, { today: TODAY, me: "Sam Lee" }));
  assert.deepEqual(s.people, [{ id: "sam-lee", initials: "SL" }, { id: "ann", initials: "AR" }]);
  assert.deepEqual(s.myTasks.map((t) => [t.id, t.subtask?.text]), [["Late", undefined], ["Sub", "mine"], ["NoDue", undefined]]);
  assert.ok(!JSON.stringify(s).includes("@t.t"));
  assert.deepEqual(ok(await projectSummary(r.tasks, { today: TODAY })).myTasks, []);
  assert.deepEqual(ok(await projectSummary(r.tasks, { today: TODAY, me: "Nobody" })).myTasks, []);
});

test("custom board without 5-/6- folders uses the sprint done columns", async () => {
  const r = repo();
  for (const f of FOLDERS) rmSync(join(r.tasks, f), { recursive: true });
  mkdirSync(join(r.tasks, "1-new"));
  mkdirSync(join(r.tasks, "2-shipped"));
  writeFileSync(join(r.tasks, "gitask.json"), JSON.stringify({ sprint: { doneColumns: ["2-shipped"] } }));
  r.put("1-new", "A", body("a"));
  r.put("2-shipped", "B", body("b"));
  const s = ok(await projectSummary(r.tasks, { today: TODAY }));
  assert.equal(s.open, 1);
  assert.deepEqual(s.columns.map((c) => c.done), [false, true]);
});

test("a missing or broken project is reported as missing, never thrown", async () => {
  const r = repo();
  assert.deepEqual(await projectSummary(join(r.root, "nope"), { today: TODAY }), { missing: true });
  writeFileSync(join(r.root, "file"), "x");
  assert.deepEqual(await projectSummary(join(r.root, "file"), { today: TODAY }), { missing: true });
});

test("no git history and no commits: lastActivity is absent", async () => {
  const root = mkdtempSync(join(tmpdir(), "gitask-summary-nogit-"));
  mkdirSync(join(root, "1-backlog"), { recursive: true });
  writeFileSync(join(root, "1-backlog", "A.md"), body("a"));
  const s = ok(await projectSummary(root, { today: TODAY }));
  assert.equal(s.lastActivity, undefined);
  assert.equal(s.open, 1);
});

test("a bad today is a programmer error", async () => {
  await assert.rejects(projectSummary("/tmp", { today: "2026-02-31" }), TypeError);
});

test("initials work on code points", async () => {
  const { initialsOf } = await import("../src/index.ts");
  assert.equal(initialsOf("Sam Lee"), "SL");
  assert.equal(initialsOf("longcelot"), "LO");
  assert.equal(initialsOf("😀 Dev"), "😀D");
});

test("the project cover is carried (colour here; image details come from readProject)", async () => {
  const r = repo();
  writeFileSync(join(r.tasks, "gitask.json"), JSON.stringify({ project: { title: "A", cover: { type: "color", value: "#F59E0B" } } }));
  const s = ok(await projectSummary(r.tasks, { today: TODAY }));
  assert.deepEqual(s.cover, { type: "color", value: "#f59e0b" });
});
