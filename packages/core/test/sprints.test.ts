import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadBoard, parseSprintConfig, parseSprint, parseTask, parseFields, readSprints, splitTokens, SPRINT_DEFAULTS } from "../src/index.ts";

const COLUMNS = ["1-backlog", "2-todo", "3-in-progress", "5-done", "6-deploy"];
const cfg = (sprint: unknown, columns = COLUMNS) => parseSprintConfig(JSON.stringify({ sprint }), columns);

/** A real temp git repo with a Tasks/ folder; returns the Tasks dir. */
function ws(config?: unknown, sprints: Record<string, string> = {}) {
  const root = mkdtempSync(join(tmpdir(), "gitask-sprints-"));
  execFileSync("git", ["init", "-q"], { cwd: root });
  const dir = join(root, "Tasks");
  for (const c of COLUMNS) mkdirSync(join(dir, c), { recursive: true });
  writeFileSync(join(dir, "2-todo", "Core-a.md"), "# A\n\n- **Sprint:** S2\n- **Estimate:** 3.5\n");
  if (config !== undefined) writeFileSync(join(dir, "gitask.json"), typeof config === "string" ? config : JSON.stringify(config));
  if (Object.keys(sprints).length) mkdirSync(join(dir, "_sprints"));
  for (const [name, text] of Object.entries(sprints)) writeFileSync(join(dir, "_sprints", name), text);
  return dir;
}

test("parseSprintConfig: off without an object block", () => {
  for (const t of ["", "{", "[]", "null", "{}", '{"sprint":true}', '{"sprint":[]}', '{"sprint":null}']) assert.equal(parseSprintConfig(t, COLUMNS), undefined, t);
});

test("parseSprintConfig: an empty block takes every default", () => {
  assert.deepEqual(cfg({}), SPRINT_DEFAULTS);
});

test("parseSprintConfig: valid values are kept", () => {
  const v = { lengthDays: 7, estimate: "hours", doneColumns: ["6-deploy"], unfinished: "next", resetStatus: "3-in-progress" };
  assert.deepEqual(cfg(v), v);
  assert.equal(cfg({ resetStatus: null })!.resetStatus, null);
});

test("parseSprintConfig: each bad key falls back alone", () => {
  for (const lengthDays of [0, 61, 1.5, "14", null]) assert.equal(cfg({ lengthDays, estimate: "none" })!.lengthDays, 14);
  const c = cfg({ lengthDays: 60, estimate: "days", doneColumns: ["nope", 5], unfinished: "later", resetStatus: "nope" })!;
  assert.deepEqual(c, { ...SPRINT_DEFAULTS, lengthDays: 60 });
  assert.deepEqual(cfg({ doneColumns: ["nope", "5-done", "5-done"] })!.doneColumns, ["5-done"]);
});

test("parseSprintConfig: defaults never name a missing column", () => {
  const c = cfg({}, ["1-todo", "2-done"])!;
  assert.deepEqual(c.doneColumns, []);
  assert.equal(c.resetStatus, null);
});

test("parseSprint: full file", () => {
  const s = parseSprint("/t/_sprints/S7.md", "# Launch\n- **ID:** S7\n- **State:** Active\n- **Start:** 2026-11-16\n- **End:** 2026-11-29\n- **Goal:** Ship it\n- **Capacity:** 30\n\n## Review\n- **State:** closed\n");
  assert.deepEqual(s, { id: "S7", name: "Launch", path: "/t/_sprints/S7.md", state: "active", start: "2026-11-16", end: "2026-11-29", goal: "Ship it", capacity: 30 });
});

test("parseSprint: bad values are dropped one by one", () => {
  const s = parseSprint("/t/S3.md", "- **State:** done\n- **Start:** 2026-02-30\n- **End:** soon\n- **Goal:**\n- **Capacity:** -1\n");
  assert.deepEqual(s, { id: "S3", name: "Sprint 3", path: "/t/S3.md", state: "planned" });
  assert.equal(parseSprint("/t/S3.md", "- **Capacity:** 0\n").capacity, 0);
});

test("parseTask: Sprint and Estimate headers", () => {
  const t = (h: string) => parseTask("/t/2-todo/x.md", "2-todo", `# X\n${h}\n`);
  assert.equal(t("- **Sprint:** S12").sprint, "S12");
  for (const bad of ["S0", "s1", "S", "7", "S1, S2", "none", ""]) assert.equal(t(`- **Sprint:** ${bad}`).sprint, undefined, bad);
  assert.equal(t("- **Estimate:** 0").estimate, 0);
  assert.equal(t("- **Estimate:** 2.25").estimate, 2.25);
  for (const bad of ["-1", "1.234", "3 pts", "1e3", "Infinity", ""]) assert.equal(t(`- **Estimate:** ${bad}`).estimate, undefined, bad);
  assert.equal(t("\n## Notes\n- **Sprint:** S1").sprint, undefined);
});

test("sprint and estimate are reserved field keys", () => {
  assert.deepEqual(parseFields(JSON.stringify({ fields: [{ key: "sprint", values: [{ id: "a" }] }, { key: "estimate", values: [{ id: "a" }] }] })), []);
});

test("loadBoard: no block or a broken config means sprints off", async () => {
  for (const config of [undefined, {}, "{ nope"]) {
    const b = await loadBoard(ws(config, { "S1.md": "# One\n" }));
    assert.equal("sprints" in b, false);
  }
});

test("loadBoard: sprints on, sorted by number, _sprints is not a column", async () => {
  const dir = ws({ sprint: {} }, { "S10.md": "- **State:** planned\n", "S2.md": "- **State:** active\n", "S1.md": "- **State:** closed\n", "notes.md": "# x\n", "S01.md": "# x\n", "S3.txt": "x" });
  const b = await loadBoard(dir);
  assert.deepEqual(b.columns.map((c) => c.id), COLUMNS);
  assert.deepEqual(b.sprints!.list.map((s) => s.id), ["S1", "S2", "S10"]);
  assert.equal(b.sprints!.active, "S2");
  assert.equal(b.sprints!.warnings, undefined);
  const task = b.columns[1].tasks[0];
  assert.equal(task.sprint, "S2");
  assert.equal(task.estimate, 3.5);
});

test("loadBoard: sprints on with no _sprints folder", async () => {
  const b = await loadBoard(ws({ sprint: {} }));
  assert.deepEqual(b.sprints, { config: SPRINT_DEFAULTS, list: [] });
});

test("loadBoard: two active sprints, the lowest number wins with a warning", async () => {
  const b = await loadBoard(ws({ sprint: {} }, { "S10.md": "- **State:** active\n", "S9.md": "- **State:** active\n" }));
  assert.equal(b.sprints!.active, "S9");
  assert.equal(b.sprints!.warnings!.length, 1);
  assert.match(b.sprints!.warnings![0], /S9, S10/);
});

test("readSprints: symlinks, folders and oversized files are skipped", async () => {
  const dir = ws({ sprint: {} }, { "S1.md": "# One\n", "S4.md": "x".repeat(600 * 1024) });
  const outside = join(mkdtempSync(join(tmpdir(), "gitask-out-")), "S2.md");
  writeFileSync(outside, "# Outside\n");
  symlinkSync(outside, join(dir, "_sprints", "S2.md"));
  mkdirSync(join(dir, "_sprints", "S3.md"));
  const { list, skipped } = await readSprints(dir);
  assert.deepEqual(list.map((s) => s.id), ["S1"]);
  assert.deepEqual(skipped, ["_sprints/S2.md", "_sprints/S3.md", "_sprints/S4.md"]);
  assert.match((await loadBoard(dir)).sprints!.warnings![0], /S2\.md.*S4\.md/);
});

test("readSprints: a symlinked _sprints folder is not followed", async () => {
  const dir = ws({ sprint: {} });
  const outside = mkdtempSync(join(tmpdir(), "gitask-out-"));
  writeFileSync(join(outside, "S1.md"), "# Outside\n");
  symlinkSync(outside, join(dir, "_sprints"));
  assert.deepEqual(await readSprints(dir), { list: [], skipped: ["_sprints"] });
});

test("splitTokens: old sprint and estimate field tokens do not hide the person and lane", () => {
  assert.deepEqual(splitTokens("Build login @amy #backend #sprint:a #estimate:l"), {
    text: "Build login", assignee: "amy", lane: "backend", values: { sprint: ["a"], estimate: ["l"] },
  });
});

test("parseSprintConfig: resetStatus is never a done column", () => {
  assert.equal(cfg({ resetStatus: "5-done" })!.resetStatus, "2-todo");
  assert.equal(cfg({ doneColumns: ["2-todo"] })!.resetStatus, null);
});

test("loadBoard: no done column is warned about", async () => {
  const dir = mkdtempSync(join(tmpdir(), "gitask-sprints-"));
  mkdirSync(join(dir, "1-todo"));
  writeFileSync(join(dir, "gitask.json"), '{"sprint":{}}');
  assert.match((await loadBoard(dir)).sprints!.warnings![0], /No done status/);
});

test("loadBoard: a symlinked gitask.json leaves sprints off", async () => {
  const dir = ws();
  const outside = join(mkdtempSync(join(tmpdir(), "gitask-out-")), "g.json");
  writeFileSync(outside, '{"sprint":{}}');
  symlinkSync(outside, join(dir, "gitask.json"));
  assert.equal((await loadBoard(dir)).sprints, undefined);
});

test("parseTask: Sprint and Estimate from frontmatter", () => {
  const t = parseTask("/t/2-todo/x.md", "2-todo", "---\nsprint: S3\nestimate: 5\n---\n# X\n");
  assert.equal(t.sprint, "S3");
  assert.equal(t.estimate, 5);
});
