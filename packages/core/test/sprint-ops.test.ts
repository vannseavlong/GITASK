import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, chmodSync, symlinkSync, renameSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadBoard, createSprint, updateSprint, startSprint, setTaskSprint, setEstimate, planSprintClose, applySprintClose, sprintEnd } from "../src/index.ts";

const COLUMNS = ["1-backlog", "2-todo", "3-in-progress", "5-done"];
const task = (name: string, extra = "") => `# ${name}\n\n- **ID:** ${name}\n- **Started / updated:** 2026-01-01 / 2026-01-01\n${extra}\n## Goal\nx\n`;
const sprintFile = (state: string, extra = "") => `# Sprint\n\n- **State:** ${state}\n${extra}\n## Review\nnice\n\n## Summary\n`;

function repo(files: Record<string, string> = {}, sprint: unknown = {}) {
  const root = mkdtempSync(join(tmpdir(), "gitask-ops-"));
  const dir = join(root, "Tasks");
  for (const c of COLUMNS) {
    mkdirSync(join(dir, c), { recursive: true });
    writeFileSync(join(dir, c, ".gitkeep"), "");
  }
  writeFileSync(join(dir, "gitask.json"), JSON.stringify({ sprint }));
  if (Object.keys(files).some((f) => f.startsWith("_sprints/"))) mkdirSync(join(dir, "_sprints"));
  for (const [f, text] of Object.entries(files)) writeFileSync(join(dir, f), text);
  const g = (...a: string[]) => execFileSync("git", a, { cwd: root, stdio: "pipe" }).toString().trim();
  g("init", "-q", "-b", "main"); g("config", "user.email", "t@t.t"); g("config", "user.name", "T");
  g("add", "--", "Tasks"); g("commit", "-q", "-m", "init");
  const read = (f: string) => readFileSync(join(dir, f), "utf8");
  const get = async (id: string) => (await loadBoard(dir)).columns.flatMap((c) => c.tasks).find((t) => t.id === id)!;
  const files_ = () => g("show", "--name-status", "--format=", "--no-renames", "HEAD").split("\n").filter(Boolean).sort();
  return { root, dir, g, read, get, committed: files_, subject: () => g("log", "-1", "--format=%s") };
}

/** S1 active with: a done task, one in progress (claimed, 5 pts), one in todo (3 pts), one not in the sprint. */
const active = (sprint: unknown = {}) =>
  repo({
    "_sprints/S1.md": sprintFile("active"),
    "5-done/done.md": task("done", "- **Sprint:** S1\n- **Estimate:** 2\n"),
    "3-in-progress/doing.md": task("doing", "- **Sprint:** S1\n- **Estimate:** 5\n- **Claimed by:** amy\n"),
    "2-todo/waiting.md": task("waiting", "- **Sprint:** S1\n- **Estimate:** 3\n"),
    "2-todo/other.md": task("other"),
  }, sprint);

const plan = async (dir: string, actions = {}, reset?: string | null) => planSprintClose(await loadBoard(dir), "S1", actions, reset);

test("sprintEnd counts both ends", () => {
  assert.equal(sprintEnd("2026-11-16", 14), "2026-11-29");
  assert.equal(sprintEnd("2026-12-31", 2), "2027-01-01");
  assert.equal(sprintEnd("2026-03-01", 1), "2026-03-01");
});

test("createSprint: numbering, defaults, dates and one commit of that file", async () => {
  const r = repo();
  writeFileSync(join(r.root, "dirty.txt"), "x");
  const a = await createSprint(r.dir);
  assert.equal(a.sprint.id, "S1");
  assert.equal(a.sprint.name, "Sprint 1");
  assert.equal(a.sprint.state, "planned");
  assert.equal(a.sprint.start, undefined);
  assert.equal(a.committed, true);
  assert.equal(r.subject(), "sprint(S1): create");
  assert.deepEqual(r.committed(), ["A\tTasks/_sprints/S1.md"]);
  const b = await createSprint(r.dir, { name: "Launch $& go", goal: "Ship", start: "2026-11-16", capacity: 30.5 });
  assert.deepEqual([b.sprint.id, b.sprint.name, b.sprint.end, b.sprint.goal, b.sprint.capacity], ["S2", "Launch $& go", "2026-11-29", "Ship", 30.5]);
});

test("createSprint: bad input writes nothing; sprints off refused", async () => {
  const r = repo();
  for (const bad of [{ name: " " }, { name: "a\nb" }, { goal: "x".repeat(201) }, { start: "2026-02-30" }, { start: "2026-02-02", end: "2026-02-01" }, { capacity: -1 }, { capacity: NaN }, { capacity: 1.234 }]) {
    await assert.rejects(createSprint(r.dir, bad), JSON.stringify(bad));
  }
  assert.equal(existsSync(join(r.dir, "_sprints")), false);
  writeFileSync(join(r.dir, "gitask.json"), "{}");
  await assert.rejects(createSprint(r.dir), /Sprints are off/);
});

test("createSprint: refuses an unreadable sprint or a symlinked folder", async () => {
  const r = repo();
  const outside = mkdtempSync(join(tmpdir(), "gitask-out-"));
  symlinkSync(outside, join(r.dir, "_sprints"));
  await assert.rejects(createSprint(r.dir), /cannot be read/);
  assert.deepEqual(readdirSync(outside), []);
  const s = repo({ "_sprints/S1.md": sprintFile("closed") });
  symlinkSync(join(outside, "nope"), join(s.dir, "_sprints", "S5.md"));
  await assert.rejects(createSprint(s.dir), /S5\.md/);
});

test("updateSprint and startSprint", async () => {
  const r = repo({ "_sprints/S1.md": sprintFile("planned"), "_sprints/S2.md": sprintFile("planned"), "_sprints/S3.md": sprintFile("closed") });
  const u = await updateSprint(r.dir, "S1", { name: "One", goal: "G", capacity: 10 });
  assert.deepEqual([u.sprint.name, u.sprint.goal, u.sprint.capacity], ["One", "G", 10]);
  assert.match(r.read("_sprints/S1.md"), /## Review\nnice/);
  const cleared = await updateSprint(r.dir, "S1", { goal: null, capacity: null });
  assert.equal(cleared.sprint.goal, undefined);
  assert.equal(cleared.sprint.capacity, undefined);
  assert.equal((await updateSprint(r.dir, "S1", { name: "One" })).committed, false);
  await assert.rejects(updateSprint(r.dir, "S3", { name: "x" }), /closed/);
  await assert.rejects(updateSprint(r.dir, "S9", { name: "x" }), /No sprint/);

  const s = await startSprint(r.dir, "S1", { today: "2026-11-16" });
  assert.deepEqual([s.sprint.state, s.sprint.start, s.sprint.end], ["active", "2026-11-16", "2026-11-29"]);
  assert.equal(r.subject(), "sprint(S1): start");
  await assert.rejects(startSprint(r.dir, "S2"), /still active/);
  await assert.rejects(startSprint(r.dir, "S1"), /is active/);
  await assert.rejects(startSprint(r.dir, "S3"), /is closed/);
  await assert.rejects(updateSprint(r.dir, "S1", { end: "2026-01-01" }), /before Start/);
});

test("setTaskSprint and setEstimate change one line and commit that file", async () => {
  const r = repo({ "_sprints/S1.md": sprintFile("planned"), "_sprints/S2.md": sprintFile("closed"), "2-todo/a.md": task("a") });
  const before = r.read("2-todo/a.md");
  await setTaskSprint(await r.get("a"), "S1");
  assert.equal((await r.get("a")).sprint, "S1");
  assert.equal(r.subject(), "task(a): add to S1");
  assert.deepEqual(r.committed(), ["M\tTasks/2-todo/a.md"]);
  await setEstimate(await r.get("a"), 2.5);
  assert.equal((await r.get("a")).estimate, 2.5);
  await setEstimate(await r.get("a"), null);
  await setTaskSprint(await r.get("a"), null);
  assert.equal(r.read("2-todo/a.md"), before);
  assert.equal((await setTaskSprint(await r.get("a"), null)).changed, false);
  await assert.rejects(setTaskSprint(await r.get("a"), "S2"), /closed/);
  await assert.rejects(setTaskSprint(await r.get("a"), "S9"), /No sprint/);
  await assert.rejects(setEstimate(await r.get("a"), -1));
});

test("removing from a sprint also clears frontmatter, CRLF kept", async () => {
  const text = "---\r\nsprint: S1\r\nowner: amy\r\n---\r\n# A\r\n\r\n- **Sprint:** S1\r\n\r\n## Notes\r\n- **Sprint:** S1\r\n";
  const r = repo({ "_sprints/S1.md": sprintFile("planned"), "2-todo/a.md": text });
  await setTaskSprint(await r.get("a"), null);
  assert.equal(r.read("2-todo/a.md"), "---\r\nowner: amy\r\n---\r\n# A\r\n\r\n\r\n## Notes\r\n- **Sprint:** S1\r\n");
});

test("planSprintClose: defaults, choices, warnings and no writes", async () => {
  const r = active();
  const p = await plan(r.dir);
  assert.deepEqual(p.done.map((t) => t.id), ["done"]);
  assert.deepEqual(p.items.map((i) => [i.id, i.action, i.to]), [["waiting", "backlog", "1-backlog"], ["doing", "backlog", "1-backlog"]]);
  assert.equal(p.next, undefined);
  assert.deepEqual(p.warnings, ["doing is claimed by amy"]);
  assert.deepEqual(p.problems, []);

  const doing = join(r.dir, "3-in-progress", "doing.md");
  const q = await plan(r.dir, { [doing]: "next" });
  assert.deepEqual(q.next, { id: "S2", create: true });
  assert.equal(q.items.find((i) => i.id === "doing")!.to, "2-todo");
  assert.notEqual(q.planHash, p.planHash);
  assert.equal((await plan(r.dir, { [doing]: "next" }, null)).items.find((i) => i.id === "doing")!.to, "3-in-progress");

  await assert.rejects(plan(r.dir, { [join(r.dir, "5-done", "done.md")]: "backlog" }), /Not an unfinished task/);
  await assert.rejects(plan(r.dir, { [doing]: "delete" }), /Unknown action/);
  await assert.rejects(plan(r.dir, {}, "5-done"), /Not a status/);
  assert.equal(r.g("status", "--porcelain"), "");
});

test("close to backlog: moves, header removed, summary, one commit by pathspec", async () => {
  const r = active();
  writeFileSync(join(r.root, "staged.txt"), "x");
  r.g("add", "--", "staged.txt");
  writeFileSync(join(r.dir, "2-todo", "other.md"), task("other", "- **Due:** 2026-12-01\n"));
  const doneBefore = r.read("5-done/done.md");
  const p = await plan(r.dir);
  const res = await applySprintClose(r.dir, p, p.planHash, { today: "2026-11-30" });
  assert.deepEqual(res, { sprint: "S1", done: 1, toBacklog: 2, toNext: 0, committed: true });
  assert.equal(r.subject(), "sprint(S1): complete, 1 done, 2 to backlog");
  assert.deepEqual(r.committed(), [
    "A\tTasks/1-backlog/doing.md",
    "A\tTasks/1-backlog/waiting.md",
    "D\tTasks/2-todo/waiting.md",
    "D\tTasks/3-in-progress/doing.md",
    "M\tTasks/_sprints/S1.md",
  ]);
  assert.equal(r.g("status", "--porcelain"), "M Tasks/2-todo/other.md\nA  staged.txt");
  assert.doesNotMatch(r.read("1-backlog/doing.md"), /Sprint/);
  assert.match(r.read("1-backlog/doing.md"), /2026-01-01 \/ 2026-11-30/);
  assert.equal(r.read("5-done/done.md"), doneBefore);
  assert.match(r.read("_sprints/S1.md"), /\*\*State:\*\* closed[\s\S]*## Summary\n- Committed: 3 tasks · 10 pts · Done: 1 · 2 pts\n- To backlog: waiting, doing\n/);
  const board = await loadBoard(r.dir);
  assert.equal(board.sprints!.active, undefined);
  await assert.rejects(applySprintClose(r.dir, p, p.planHash), /plan again/);
});

test("close to next: creates the sprint, resets status", async () => {
  const r = active({ unfinished: "next", estimate: "none" });
  const p = await plan(r.dir);
  const res = await applySprintClose(r.dir, p, p.planHash);
  assert.deepEqual([res.toNext, res.next], [2, "S2"]);
  assert.equal(r.subject(), "sprint(S1): complete, 1 done, 2 to S2");
  assert.equal((await r.get("doing")).column, "2-todo");
  assert.equal((await r.get("doing")).sprint, "S2");
  assert.equal((await r.get("waiting")).sprint, "S2");
  assert.equal((await loadBoard(r.dir)).sprints!.list[1].state, "planned");
  assert.match(r.read("_sprints/S1.md"), /Committed: 3 tasks · Done: 1\n- To backlog: none · To S2: waiting, doing/);
  assert.equal(r.g("status", "--porcelain"), "");
});

test("close to next: reuses a later planned sprint and skips a closed one", async () => {
  const r = active({ unfinished: "next" });
  writeFileSync(join(r.dir, "_sprints", "S2.md"), sprintFile("closed"));
  writeFileSync(join(r.dir, "_sprints", "S4.md"), sprintFile("planned"));
  assert.deepEqual((await plan(r.dir)).next, { id: "S4", create: false });
});

test("close: empty sprint and all done", async () => {
  const r = repo({ "_sprints/S1.md": sprintFile("active") });
  const p = await plan(r.dir);
  assert.deepEqual([p.done, p.items, p.next], [[], [], undefined]);
  await applySprintClose(r.dir, p, p.planHash);
  assert.equal(r.subject(), "sprint(S1): complete, 0 done");

  const s = repo({ "_sprints/S1.md": "# S\n- **State:** active\n", "5-done/d.md": task("d", "- **Sprint:** S1\n") });
  const q = await plan(s.dir);
  await applySprintClose(s.dir, q, q.planHash);
  assert.deepEqual(s.committed(), ["M\tTasks/_sprints/S1.md"]);
  assert.match(s.read("_sprints/S1.md"), /## Summary\n- Committed: 1 tasks/);
});

test("close: refused when not active", async () => {
  const r = repo({ "_sprints/S1.md": sprintFile("planned") });
  await assert.rejects(plan(r.dir), /Only the active sprint/);
});

test("close: a name clash is listed and refused", async () => {
  const r = active();
  writeFileSync(join(r.dir, "1-backlog", "doing.md"), task("doing"));
  const p = await plan(r.dir);
  assert.match(p.problems[0], /1-backlog\/doing\.md already exists/);
  await assert.rejects(applySprintClose(r.dir, p, p.planHash), /already exists/);
  assert.equal((await r.get("waiting")).column, "2-todo");
});

test("close: a changed board makes the plan stale", async () => {
  const r = active();
  const p = await plan(r.dir);
  writeFileSync(join(r.dir, "2-todo", "other.md"), task("other", "- **Sprint:** S1\n"));
  await assert.rejects(applySprintClose(r.dir, p, p.planHash), /plan again/);
  assert.equal((await r.get("doing")).column, "3-in-progress");
});

test("close: untracked tasks are moved but not committed", async () => {
  const r = active();
  writeFileSync(join(r.dir, "2-todo", "new.md"), task("new", "- **Sprint:** S1\n"));
  const p = await plan(r.dir);
  await applySprintClose(r.dir, p, p.planHash);
  assert.equal(r.g("status", "--porcelain", "-uall"), "?? Tasks/1-backlog/new.md");
});

test("close: commit off moves files without committing", async () => {
  const r = active();
  const head = r.g("rev-parse", "HEAD");
  const p = await plan(r.dir);
  const res = await applySprintClose(r.dir, p, p.planHash, { commit: false });
  assert.equal(res.committed, false);
  assert.equal(r.g("rev-parse", "HEAD"), head);
  assert.equal((await r.get("doing")).column, "1-backlog");
});

test("close: a failure halfway puts every file back", async () => {
  const r = active({ unfinished: "next" });
  writeFileSync(join(r.dir, "2-todo", "staged.md"), task("staged", "- **Sprint:** S1\n"));
  r.g("add", "--", "Tasks/2-todo/staged.md");
  writeFileSync(join(r.root, ".git", "hooks", "pre-commit"), "#!/bin/sh\nexit 1\n");
  chmodSync(join(r.root, ".git", "hooks", "pre-commit"), 0o755);
  const snapshot = () => [r.read("3-in-progress/doing.md"), r.read("2-todo/waiting.md"), r.read("_sprints/S1.md"), r.g("status", "--porcelain", "-uall")];
  const before = snapshot();
  const p = await plan(r.dir);
  await assert.rejects(applySprintClose(r.dir, p, p.planHash));
  assert.deepEqual(snapshot(), before);
  assert.equal(existsSync(join(r.dir, "_sprints", "S2.md")), false);
});

const failingCommits = (root: string) => {
  writeFileSync(join(root, ".git", "hooks", "pre-commit"), "#!/bin/sh\nexit 1\n");
  chmodSync(join(root, ".git", "hooks", "pre-commit"), 0o755);
};
const close = async (dir: string, opts = {}) => {
  const p = await plan(dir);
  return applySprintClose(dir, p, p.planHash, opts);
};

test("close: names that differ only in case are a clash", async () => {
  const r = repo({ "_sprints/S1.md": sprintFile("active"), "2-todo/fix.md": task("one", "- **Sprint:** S1\n"), "3-in-progress/Fix.md": task("two", "- **Sprint:** S1\n") });
  await assert.rejects(close(r.dir), /already exists/);
  assert.match(r.read("2-todo/fix.md"), /# one/);
  assert.match(r.read("3-in-progress/Fix.md"), /# two/);
});

test("writes are refused during a merge and the merged index is untouched", async () => {
  const r = active();
  r.g("checkout", "-q", "-b", "other");
  writeFileSync(join(r.dir, "2-todo", "waiting.md"), r.read("2-todo/waiting.md") + "merged line\n");
  r.g("commit", "-q", "-am", "other");
  r.g("checkout", "-q", "main");
  r.g("merge", "-q", "--no-ff", "--no-commit", "other");
  const before = r.g("status", "--porcelain");
  await assert.rejects(close(r.dir), /Finish the merge/);
  await assert.rejects(updateSprint(r.dir, "S1", { name: "x" }), /Finish the merge/);
  await assert.rejects(setEstimate(await r.get("waiting"), 1), /Finish the merge/);
  assert.equal(r.g("status", "--porcelain"), before);
});

test("a failed close keeps partly staged files and raw bytes", async () => {
  const r = active();
  const file = join(r.dir, "2-todo", "waiting.md");
  writeFileSync(file, r.read("2-todo/waiting.md") + "staged\n");
  r.g("add", "--", "Tasks/2-todo/waiting.md");
  writeFileSync(file, Buffer.concat([readFileSync(file), Buffer.from([0xe9, 0x0a])]));
  failingCommits(r.root);
  const snapshot = () => [readFileSync(file).toString("hex"), r.g("ls-files", "-s"), r.g("status", "--porcelain", "-uall")];
  const before = snapshot();
  await assert.rejects(close(r.dir));
  assert.deepEqual(snapshot(), before);
});

test("a change that matches HEAD again succeeds without a commit", async () => {
  const r = repo({ "_sprints/S1.md": sprintFile("planned"), "2-todo/a.md": task("a") });
  await setTaskSprint(await r.get("a"), "S1", { commit: false });
  const res = await setTaskSprint(await r.get("a"), null);
  assert.deepEqual([res.changed, res.committed], [true, false]);
  assert.equal(r.g("status", "--porcelain"), "");
});

test("close after an uncommitted move keeps one copy in HEAD", async () => {
  const r = active();
  r.g("mv", "Tasks/2-todo/waiting.md", "Tasks/3-in-progress/waiting.md");
  await close(r.dir);
  assert.deepEqual(r.g("ls-files", "--", "Tasks/*/waiting.md").split("\n"), ["Tasks/1-backlog/waiting.md"]);
  assert.equal(r.g("status", "--porcelain"), "");
});

test("close: a commit followed by a noisy hook still counts", async () => {
  const r = active();
  const hook = join(r.root, ".git", "hooks", "post-commit");
  writeFileSync(hook, "#!/bin/sh\nhead -c 2000000 /dev/zero\n");
  chmodSync(hook, 0o755);
  assert.equal((await close(r.dir)).committed, true);
  assert.equal(r.g("status", "--porcelain"), "");
});

test("summary ignores headings inside code fences", async () => {
  const text = "# S\n- **State:** active\n\n## Retro\n```\n## Summary\nexample\n```\n\n## Summary\n~~~\n## not a heading\n~~~\n\n## After\nkept\n";
  const r = repo({ "_sprints/S1.md": text });
  await close(r.dir);
  const out = r.read("_sprints/S1.md");
  assert.match(out, /```\n## Summary\nexample\n```/);
  assert.match(out, /## Summary\n- Committed: 0 tasks[^\n]*\n[^\n]*\n\n## After\nkept\n/);
});

test("task writes accept only tasks on the board", async () => {
  const r = repo({ "_sprints/S1.md": sprintFile("planned"), "2-todo/a.md": task("a") });
  const a = await r.get("a");
  await assert.rejects(setEstimate({ ...a, path: join(r.dir, "_sprints", "S1.md") }, 3), /Not a task on the board/);
});

test("rename keeps a BOM in front and frontmatter lists are removed whole", async () => {
  const r = repo({ "_sprints/S1.md": "﻿# Old\n\n- **State:** planned\n", "2-todo/a.md": "---\nowner: amy\nsprint:\n\n- S1\n---\n# A\n" });
  await updateSprint(r.dir, "S1", { name: "New" });
  assert.equal(r.read("_sprints/S1.md"), "﻿# New\n\n- **State:** planned\n");
  await setTaskSprint(await r.get("a"), null);
  assert.equal((await r.get("a")).fields["owner"], "amy");
  assert.doesNotMatch(r.read("2-todo/a.md"), /S1/);
});

test("an ignored _sprints folder is written but not committed", async () => {
  const r = repo();
  writeFileSync(join(r.root, ".gitignore"), "Tasks/_sprints/\n");
  const res = await createSprint(r.dir);
  assert.equal(res.committed, false);
  assert.equal(res.sprint.id, "S1");
});
