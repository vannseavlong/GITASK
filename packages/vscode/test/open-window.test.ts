import { test } from "node:test";
import assert from "node:assert/strict";
import { buildOpenCommand, onlyFolder, tasksArg, type Probe } from "../src/open-window.ts";

const probe = (over: Partial<Probe> & { have?: string[]; bins?: Record<string, string> }): Probe => ({
  platform: over.platform ?? "linux",
  exists: over.exists ?? ((p) => (over.have ?? []).includes(p)),
  which: over.which ?? (async (c) => over.bins?.[c]),
});
const EXT = "/ext/gitask";

test("no Node: a clear message, nothing to run", async () => {
  const r = await buildOpenCommand("/w/a", { extensionPath: EXT, cwd: "/home/u", probe: probe({}) });
  assert.equal(r.ok, false);
  assert.match((r as { error: string }).error, /Node\.js/);
  assert.equal((await buildOpenCommand("/w/a", { extensionPath: EXT, cwd: "/home/u", probe: probe({ bins: { npx: "/usr/bin/npx" } }) })).ok, false, "npx alone is not enough");
});

test("a CLI shipped with the extension wins and is run with Node", async () => {
  const r = await buildOpenCommand("/w/a", { extensionPath: EXT, cwd: "/home/u", probe: probe({ bins: { node: "/usr/bin/node", npx: "/usr/bin/npx" }, have: [`${EXT}/dist/gitask.js`] }) });
  assert.deepEqual(r, { ok: true, cmd: "/usr/bin/node", args: [`${EXT}/dist/gitask.js`, "open", "/w/a"], cwd: "/home/u", via: "bundled" });
});

test("otherwise npx gitask-cli", async () => {
  const r = await buildOpenCommand("/w/a", { extensionPath: EXT, cwd: "/home/u", probe: probe({ bins: { node: "/usr/bin/node", npx: "/usr/bin/npx" } }) });
  assert.deepEqual(r, { ok: true, cmd: "/usr/bin/npx", args: ["--yes", "--no-workspaces", "--registry=https://registry.npmjs.org/", "gitask-cli", "open", "/w/a"], cwd: "/home/u", via: "npx" });
  const no = await buildOpenCommand("/w/a", { extensionPath: EXT, cwd: "/home/u", probe: probe({ bins: { node: "/usr/bin/node" } }) });
  assert.equal(no.ok, false);
  assert.match((no as { error: string }).error, /npx/);
});

test("Windows runs npm's npx-cli.js with node.exe (no .cmd, no shell) or says what is missing", async () => {
  const node = "C:\\Program Files\\nodejs\\node.exe";
  const joined = "C:\\Program Files\\nodejs\\node_modules\\npm\\bin\\npx-cli.js";
  const ok = await buildOpenCommand("C:\\w\\a & b", { extensionPath: "C:\\ext", cwd: "C:\\Users\\u", probe: probe({ platform: "win32", bins: { node }, have: [joined] }) });
  assert.equal(ok.ok, true);
  assert.equal((ok as { cmd: string }).cmd, node);
  assert.deepEqual((ok as { args: string[] }).args.slice(1), ["--yes", "--no-workspaces", "--registry=https://registry.npmjs.org/", "gitask-cli", "open", "C:\\w\\a & b"]);
  const missing = await buildOpenCommand("C:\\w\\a", { extensionPath: "C:\\ext", cwd: "C:\\Users\\u", probe: probe({ platform: "win32", bins: { node } }) });
  assert.equal(missing.ok, false);
});

test("the folder is one argument, whatever it contains: no shell is ever involved", async () => {
  for (const folder of ["/w/my project", "/w/a & b", "/w/$(touch x)", "/w/`id`", "/w/a;b", "/w/-rf", "/w/é 世界"]) {
    const r = await buildOpenCommand(folder, { extensionPath: EXT, cwd: "/home/u", probe: probe({ bins: { node: "/usr/bin/node", npx: "/usr/bin/npx" } }) });
    assert.equal(r.ok, true);
    const args = (r as { args: string[] }).args;
    assert.equal(args.filter((a) => a === folder).length, 1);
    assert.equal(args[args.indexOf(folder) - 1], "open", "right after `open`, so a leading dash is a folder, not an option of its own");
  }
});

test("--dir is passed only for a plain Tasks folder name other than Tasks", () => {
  assert.deepEqual(tasksArg(undefined), []);
  assert.deepEqual(tasksArg("Tasks"), []);
  assert.deepEqual(tasksArg(" "), []);
  assert.deepEqual(tasksArg("Board"), ["--dir", "Board"]);
  assert.deepEqual(tasksArg("docs/Tasks"), []);
  assert.deepEqual(tasksArg("..\\x"), []);
});

test("onlyFolder: one folder opens at once, none or several need a decision", () => {
  assert.equal(onlyFolder(["/a"]), "/a");
  assert.equal(onlyFolder([]), undefined);
  assert.equal(onlyFolder(["/a", "/b"]), undefined);
});

test("a gitask.tasksDir that is a path is refused with a clear message instead of opening the wrong board", async () => {
  for (const setting of ["docs/Tasks", "..\\x", "a/b"]) {
    const r = await buildOpenCommand("/w/a", { extensionPath: EXT, cwd: "/home/u", tasksSetting: setting, probe: probe({ bins: { node: "/usr/bin/node", npx: "/usr/bin/npx" } }) });
    assert.equal(r.ok, false, setting);
    assert.match((r as { error: string }).error, /folder name/);
  }
  assert.equal((await buildOpenCommand("/w/a", { extensionPath: EXT, cwd: "/home/u", tasksSetting: "Board", probe: probe({ bins: { node: "/usr/bin/node", npx: "/usr/bin/npx" } }) })).ok, true);
});

test("npx runs outside the workspace, with the public registry and no workspaces", async () => {
  const r = await buildOpenCommand("/w/a", { extensionPath: EXT, cwd: "/home/u", probe: probe({ bins: { node: "/usr/bin/node", npx: "/usr/bin/npx" } }) });
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.cwd, "/home/u");
  assert.notEqual(r.cwd, "/w/a");
  assert.ok(r.args.includes("--no-workspaces") && r.args.includes("--registry=https://registry.npmjs.org/"));
  const refused = await buildOpenCommand("/w/a", { extensionPath: EXT, cwd: "/w/a", probe: probe({ bins: { node: "/usr/bin/node", npx: "/usr/bin/npx" } }) });
  assert.equal(refused.ok, false, "the workspace is never the working directory");
});
