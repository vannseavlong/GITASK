import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const MAIN = resolve(import.meta.dirname, "../src/main.ts");

function repo(config: unknown = { sprint: {} }) {
  const root = mkdtempSync(join(tmpdir(), "gitask-clisprint-"));
  const tasks = join(root, "Tasks");
  for (const c of ["1-backlog", "2-todo", "3-in-progress", "5-done"]) {
    mkdirSync(join(tasks, c), { recursive: true });
    writeFileSync(join(tasks, c, ".gitkeep"), "");
  }
  writeFileSync(join(tasks, "gitask.json"), JSON.stringify(config));
  writeFileSync(join(tasks, "2-todo", "A-one.md"), "# One\n\n- **ID:** T-0001\n");
  writeFileSync(join(tasks, "3-in-progress", "A-two.md"), "# Two\n\n- **ID:** T-0002\n");
  writeFileSync(join(tasks, "5-done", "A-done.md"), "# Done\n\n- **ID:** T-0003\n");
  const g = (...a: string[]) => execFileSync("git", a, { cwd: root, stdio: "pipe" }).toString().trim();
  g("init", "-q", "-b", "main"); g("config", "user.email", "t@t.t"); g("config", "user.name", "T");
  g("add", "--", "Tasks"); g("commit", "-q", "-m", "init");
  const read = (f: string) => readFileSync(join(tasks, f), "utf8");
  const cli = (...args: string[]) => {
    const r = spawnSync(process.execPath, [MAIN, ...args], { cwd: root, encoding: "utf8" });
    return { code: r.status, out: r.stdout, err: r.stderr };
  };
  const ok = (...args: string[]) => {
    const r = cli(...args);
    assert.equal(r.code, 0, `${args.join(" ")}: ${r.err}`);
    return r.out;
  };
  const fails = (match: RegExp, ...args: string[]) => {
    const r = cli(...args);
    assert.notEqual(r.code, 0, args.join(" "));
    assert.match(r.err, match, args.join(" "));
  };
  return { root, tasks, g, read, cli, ok, fails };
}

test("a sprint from start to close", () => {
  const r = repo();
  assert.match(r.ok("sprint", "list"), /No sprints yet/);
  assert.match(r.ok("sprint", "new", "--name", "First", "--goal", "Ship", "--capacity", "20"), /created S1 {2}First \(committed\)/);
  assert.match(r.ok("sprint", "add", "A-one"), /added to S1/);
  assert.match(r.ok("sprint", "start", "S1"), /S1 started/);
  for (const t of ["A-two", "A-done"]) r.ok("sprint", "add", t);
  assert.match(r.ok("estimate", "A-one", "3"), /estimate 3/);
  r.ok("estimate", "A-done", "2.5");
  assert.match(r.ok("sprint", "list"), /S1 {2}active {3}First .* 1\/3 tasks · 2\.5\/5\.5 pts/);
  const json = JSON.parse(r.ok("sprint", "list", "--json"));
  assert.deepEqual([json[0].id, json[0].tasks, json[0].done, json[0].path], ["S1", 3, 1, undefined]);
  assert.match(r.ok("board", "--sprint", "active"), /A-one[\s\S]*A-two[\s\S]*A-done/);

  const head = r.g("rev-parse", "HEAD");
  assert.match(r.ok("sprint", "complete", "S1", "--dry-run"), /1 done, 2 unfinished[\s\S]*Dry run/);
  assert.match(r.ok("sprint", "complete", "S1", "--dry-run", "--yes"), /Dry run/);
  r.fails(/without --yes/, "sprint", "complete", "S1");
  r.fails(/Unknown option --dry-ran/, "sprint", "complete", "S1", "--dry-ran", "--yes");
  r.fails(/Invalid --unfinished/, "sprint", "complete", "S1", "--unfinished", "later", "--yes");
  assert.equal(r.g("rev-parse", "HEAD"), head);

  assert.match(r.ok("sprint", "complete", "S1", "--unfinished", "next", "--keep-status", "--yes"), /S1 closed: 1 done, 0 to backlog, 2 to S2 \(committed\)/);
  assert.match(r.read("3-in-progress/A-two.md"), /Sprint:\*\* S2/);
  assert.equal(r.g("status", "--porcelain"), "");
});

test("complete sends unfinished tasks to the backlog by default", () => {
  const r = repo();
  r.ok("sprint", "new");
  r.ok("sprint", "add", "A-one");
  r.ok("sprint", "start", "S1");
  r.ok("sprint", "complete", "S1", "--yes");
  assert.equal(existsSync(join(r.tasks, "1-backlog", "A-one.md")), true);
  assert.match(r.ok("board", "--sprint", "backlog"), /A-one[\s\S]*A-two/);
  assert.doesNotMatch(r.ok("board", "--sprint", "backlog"), /A-done/);
});

test("remove, clear estimate and --no-commit", () => {
  const r = repo();
  r.ok("sprint", "new");
  r.ok("sprint", "add", "A-one", "S1");
  assert.match(r.ok("sprint", "remove", "A-one"), /removed/);
  assert.match(r.ok("sprint", "remove", "A-one"), /was not in a sprint/);
  const head = r.g("rev-parse", "HEAD");
  r.ok("estimate", "A-one", "1", "--no-commit");
  assert.equal(r.g("rev-parse", "HEAD"), head);
  r.ok("estimate", "A-one", "none");
});

test("bad input exits non-zero and changes nothing", () => {
  const r = repo();
  r.ok("sprint", "new");
  const head = r.g("rev-parse", "HEAD");
  r.fails(/No sprint S9/, "sprint", "add", "A-one", "S9");
  r.fails(/Task not found/, "sprint", "add", "nope");
  r.fails(/Invalid estimate/, "estimate", "A-one", "-1");
  r.fails(/Invalid estimate/, "estimate", "A-one", "lots");
  r.fails(/real date/, "sprint", "new", "--start", "2026-02-30");
  r.fails(/Invalid --capacity/, "sprint", "new", "--capacity", "x");
  r.fails(/needs a value/, "sprint", "new", "--name");
  r.fails(/Unexpected: Two/, "sprint", "new", "--name", "Sprint", "Two");
  r.fails(/No sprint S9/, "sprint", "start", "S9");
  r.fails(/Only the active sprint/, "sprint", "complete", "S1", "--yes");
  r.fails(/No sprint is active/, "board", "--sprint", "active");
  r.fails(/No sprint S9/, "board", "--sprint", "S9");
  r.fails(/usage/, "sprint", "frob");
  assert.equal(r.g("rev-parse", "HEAD"), head);
  assert.equal(r.g("status", "--porcelain"), "");
});

test("sprints off", () => {
  const r = repo({});
  for (const args of [["sprint", "list"], ["sprint", "new"], ["estimate", "A-one", "1"], ["board", "--sprint", "backlog"]]) r.fails(/Sprints are off/, ...args);
  assert.match(r.ok("board"), /A-one/);
});

test("strict options, safe output and an honest dry run", () => {
  const r = repo();
  r.fails(/Unknown option --sprint=S9/, "board", "--sprint=S9");
  r.fails(/Unknown option --sprnt/, "board", "--sprnt", "active");
  r.fails(/Give --sprint once/, "board", "--sprint", "backlog", "--sprint", "backlog");
  r.fails(/Give --name once/, "sprint", "new", "--name", "a", "--name", "b");
  writeFileSync(join(r.tasks, "2-todo", "A-one.md"), "# Evil\u001b[2K\u001b[1A\n\n- **ID:** T-0001\n");
  r.ok("sprint", "new");
  r.ok("sprint", "add", "A-one");
  r.ok("sprint", "start", "S1");
  r.fails(/No sprint/, "sprint", "add", "A-two", "");
  assert.doesNotMatch(r.ok("sprint", "complete", "S1", "--dry-run"), /\u001b/);
  mkdirSync(join(r.tasks, "_sprints", "S7.md"));
  r.fails(/Fix the problems/, "sprint", "complete", "S1", "--dry-run");
});
