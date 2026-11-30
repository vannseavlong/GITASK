import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, statSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { appArgs, findBrowser, launchWindow, type Probe } from "../src/app-window.ts";
import { findProject, openCmd, parseOpenArgs, projectsCmd, type OpenDeps } from "../src/open-cmd.ts";
import { startMultiServer } from "../src/multi-server.ts";
import { ProjectStore } from "../src/projects.ts";
import { readServerState, serverFile } from "../src/server-state.ts";
import type { RunningServer } from "../src/serve.ts";

const VERSION = "9.9.9-test";
let home = "";
const servers: RunningServer[] = [];
beforeEach(() => { home = mkdtempSync(join(tmpdir(), "gitask-open-home-")); process.env.GITASK_HOME = home; });
after(async () => { for (const s of servers) await s.close().catch(() => undefined); delete process.env.GITASK_HOME; });

function repo(name: string, withTasks = true) {
  const root = mkdtempSync(join(tmpdir(), `gitask-open-${name}-`));
  if (withTasks) {
    mkdirSync(join(root, "Tasks", "2-todo"), { recursive: true });
    writeFileSync(join(root, "Tasks", "2-todo", `${name}-a.md`), `# ${name}-a\n\n- **Due:** 2020-01-01\n`);
  }
  const g = (...a: string[]) => execFileSync("git", a, { cwd: root, stdio: "pipe" }).toString();
  g("init", "-q", "-b", "main"); g("config", "user.email", "t@t.t"); g("config", "user.name", "T");
  writeFileSync(join(root, "README.md"), "x"); g("add", "-A"); g("commit", "-q", "-m", "init");
  return root;
}

/** Deps with an in-process server standing in for the detached one, and a recording launcher. */
function deps() {
  const launched: { cmd: string; args: string[] }[] = [];
  const opened: string[] = [];
  const lines: string[] = [];
  let started = 0;
  const d: OpenDeps = {
    version: VERSION,
    log: (l) => lines.push(l),
    startServer: async (o) => {
      started++;
      const s = await startMultiServer({ assets: { js: "1", css: "a{}" }, version: VERSION, port: o.port ?? 0, debounceMs: 20 });
      servers.push(s);
      return readServerState()!;
    },
    probe: { platform: "darwin", env: {}, home: "/h", exists: (p) => p === "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", which: async () => undefined, registry: async () => undefined },
    spawn: async (cmd, args) => { launched.push({ cmd, args }); },
    openDefault: (u) => { opened.push(u); },
  };
  return { d, launched, opened, lines, started: () => started };
}

test("parseOpenArgs: folder, flags and errors", () => {
  assert.deepEqual(parseOpenArgs([]), { dir: ".", home: false, noApp: false });
  assert.deepEqual(parseOpenArgs(["../x", "--home", "--no-app", "--browser", "/b", "--port", "4000", "--dir", "Board"]), { dir: "../x", home: true, noApp: true, browser: "/b", port: 4000, tasks: "Board" });
  for (const p of ["Work/Board", "..\\x", "../Tasks"]) assert.throws(() => parseOpenArgs(["--dir", p]), /not a path/, p);
  for (const bad of [["--port"], ["--port", "x"], ["--port", "70000"], ["--nope"], ["a", "b"], ["--browser", "--home"]]) assert.throws(() => parseOpenArgs(bad), undefined, JSON.stringify(bad));
});

test("open on a folder without Tasks fails clearly, creates nothing and starts no server", async () => {
  const bare = repo("bare", false);
  const x = deps();
  await assert.rejects(openCmd(parseOpenArgs([bare]), x.d), /gitask init/);
  assert.equal(existsSync(join(bare, "Tasks")), false);
  assert.equal(x.started(), 0);
  assert.equal(existsSync(serverFile()), false);
  const plain = mkdtempSync(join(tmpdir(), "gitask-open-plain-"));
  await assert.rejects(openCmd(parseOpenArgs([plain]), x.d), /not inside a git repository/);
  await assert.rejects(openCmd(parseOpenArgs([join(plain, "nope")]), x.d), /is not a folder/);
  assert.equal(x.launched.length + x.opened.length, 0);
});

test("first open writes server.json at 0600 and opens an app window; the second reuses the server and adds the project", async () => {
  const a = repo("alpha"), b = repo("beta");
  const x = deps();
  await openCmd(parseOpenArgs([a]), x.d);
  assert.equal(x.started(), 1);
  const first = readServerState()!;
  if (process.platform !== "win32") assert.equal(statSync(serverFile()).mode & 0o777, 0o600);
  assert.equal(x.launched.length, 1);
  assert.equal(x.launched[0].cmd, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome");
  assert.equal(x.launched[0].args[0].startsWith(`--app=http://127.0.0.1:${first.port}/?code=`), true);
  assert.ok(x.launched[0].args.includes(`--user-data-dir=${join(home, "browser")}`));
  await openCmd(parseOpenArgs([b]), x.d);
  assert.equal(x.started(), 1, "the running server was reused");
  assert.equal(readServerState()!.pid, first.pid);
  assert.equal(readServerState()!.port, first.port);
  assert.deepEqual(new ProjectStore().list().map((p) => p.name).sort().length, 2);
  await openCmd(parseOpenArgs([a]), x.d); // the same project again is not added twice
  assert.equal(new ProjectStore().list().length, 2);
  assert.match(x.lines.join("\n"), /Added .* \(.*\)\nGITASK window opened with/);
  assert.match(x.lines.join("\n"), /Opened /);
});

test("the launched URL carries only a one-time code and the project id, never the token", async () => {
  const a = repo("alpha");
  const x = deps();
  await openCmd(parseOpenArgs([a]), x.d);
  const token = readServerState()!.token;
  const everything = JSON.stringify(x.launched);
  assert.ok(!everything.includes(token), "token must not reach argv");
  const url = new URL(x.launched[0].args[0].slice("--app=".length));
  assert.equal(url.searchParams.get("project"), new ProjectStore().list()[0].id);
  const code = url.searchParams.get("code")!;
  // the code buys the token exactly once, at the page's own exchange endpoint
  const port = Number(url.port);
  const ex = () => fetch(`http://127.0.0.1:${port}/api/auth`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) });
  assert.equal((await ex()).status, 200);
  assert.equal((await ex()).status, 401);
  await openCmd(parseOpenArgs([a, "--home"]), x.d);
  const home2 = new URL(x.launched[1].args[0].slice("--app=".length));
  assert.equal(home2.searchParams.get("view"), "home");
  assert.equal(home2.searchParams.get("project"), null);
});

test("a stale server.json (dead pid) is recovered by starting a fresh server", async () => {
  const a = repo("alpha");
  const x = deps();
  mkdirSync(home, { recursive: true });
  writeFileSync(serverFile(), JSON.stringify({ pid: 2 ** 22 + 99, port: 1, token: "0".repeat(64), version: VERSION, startedAt: "x" }));
  await openCmd(parseOpenArgs([a]), x.d);
  assert.equal(x.started(), 1);
  assert.notEqual(readServerState()!.pid, 2 ** 22 + 99);
});

test("--no-app and a missing browser use the default browser; --browser is used as given and must exist", async () => {
  const a = repo("alpha");
  const x = deps();
  await openCmd(parseOpenArgs([a, "--no-app"]), x.d);
  assert.equal(x.launched.length, 0);
  assert.match(x.opened[0], /^http:\/\/127\.0\.0\.1:\d+\/\?code=/);
  const none = { ...x.d, probe: { ...x.d.probe!, exists: () => false } };
  await openCmd(parseOpenArgs([a]), none);
  assert.equal(x.opened.length, 2);
  assert.match(x.lines.join("\n"), /default browser/);
  await openCmd(parseOpenArgs([a, "--browser", "/custom/chromium"]), { ...x.d, probe: { ...x.d.probe!, exists: (p) => p === "/custom/chromium" } });
  assert.equal(x.launched.at(-1)!.cmd, "/custom/chromium");
  await assert.rejects(openCmd(parseOpenArgs([a, "--browser", "/missing"]), x.d), /does not exist/);
});

test("--dir names a different Tasks folder; a bad name is refused", async () => {
  const root = repo("alpha", false);
  mkdirSync(join(root, "Board", "1-backlog"), { recursive: true });
  const x = deps();
  await openCmd(parseOpenArgs([root, "--dir", "Board"]), x.d);
  assert.match(new ProjectStore().list()[0].tasksDir, /Board$/);
  await assert.rejects(openCmd(parseOpenArgs([root, "--dir", ".git"]), x.d), /plain folder/);
});

test("a browser that cannot start (a folder, not executable) falls back to the default browser and says so", async () => {
  const a = repo("alpha");
  const x = deps();
  const realSpawn = (await import("../src/app-window.ts")).detachedSpawn;
  await assert.rejects(realSpawn(tmpdir(), []), /EACCES|ENOENT/);
  await assert.rejects(realSpawn(join(tmpdir(), "no-such-browser"), []), /ENOENT/);
  const ghost = join(tmpdir(), "gitask-no-such-browser"); // never a real program
  await openCmd(parseOpenArgs([a, "--browser", ghost]), { ...x.d, spawn: realSpawn, probe: { ...x.d.probe!, exists: () => true } });
  assert.equal(x.opened.length, 1, "fell back to the default browser");
  assert.match(x.lines.join("\n"), /default browser/);
  assert.ok(!/window opened with/.test(x.lines.join("\n")));
});

test("--port that differs from the running server is called out", async () => {
  const a = repo("alpha");
  const x = deps();
  await openCmd(parseOpenArgs([a]), x.d);
  await openCmd(parseOpenArgs([a, "--port", "65000"]), x.d);
  assert.match(x.lines.join("\n"), /already running on port \d+; --port only applies/);
});

test("projects remove does not stop a server of another version", async () => {
  const a = repo("alpha");
  const x = deps();
  await openCmd(parseOpenArgs([a]), x.d);
  const st = readServerState()!;
  await projectsCmd(["remove", new ProjectStore().list()[0].id], { version: "0.0.1-other", log: () => undefined });
  assert.equal(readServerState()?.pid, st.pid, "server.json untouched");
  const h = await fetch(`http://127.0.0.1:${st.port}/api/health`, { headers: { "X-Gitask-Token": st.token } });
  assert.equal(h.status, 200, "server still running");
});

test("the one-time code endpoint needs the token", async () => {
  const s = await startMultiServer({ assets: { js: "1", css: "a{}" }, version: VERSION, port: 0 });
  servers.push(s);
  const r = await fetch(`http://127.0.0.1:${s.port}/api/code`, { method: "POST" });
  assert.equal(r.status, 401);
});

// ---- browser detection with fakes ----
const probe = (over: Partial<Probe>): Probe => ({ platform: "linux", env: {}, home: "/home/u", exists: () => false, which: async () => undefined, registry: async () => undefined, ...over });

test("findBrowser macOS: Chrome first, then Edge, Chromium, Brave; also ~/Applications", async () => {
  const have = (...paths: string[]) => probe({ platform: "darwin", exists: (p) => paths.includes(p) });
  assert.equal(await findBrowser(have("/Applications/Brave Browser.app/Contents/MacOS/Brave Browser", "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge")), "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge");
  assert.equal(await findBrowser(have("/home/u/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")), "/home/u/Applications/Google Chrome.app/Contents/MacOS/Google Chrome");
  assert.equal(await findBrowser(have()), undefined);
});

test("findBrowser Windows: Program Files, x86, LocalAppData, then the registry", async () => {
  const env = { ProgramFiles: "C:\\Program Files", "ProgramFiles(x86)": "C:\\Program Files (x86)", LOCALAPPDATA: "C:\\Users\\u\\AppData\\Local" };
  const w = (over: Partial<Probe>) => probe({ platform: "win32", env, ...over });
  assert.equal(await findBrowser(w({ exists: (p) => p === "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe" })), "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe");
  assert.equal(await findBrowser(w({ exists: (p) => p === "C:\\Users\\u\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe" })), "C:\\Users\\u\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe");
  const asked: string[] = [];
  const viaReg = await findBrowser(w({ exists: (p) => p === "D:\\Apps\\chrome.exe", registry: async (k) => { asked.push(k); return k.startsWith("HKCU") && k.endsWith("chrome.exe") ? "D:\\Apps\\chrome.exe" : undefined; } }));
  assert.equal(viaReg, "D:\\Apps\\chrome.exe");
  assert.ok(asked[0].startsWith("HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\"));
  assert.equal(await findBrowser(w({ registry: async () => "D:\\gone.exe" })), undefined, "a registry path that does not exist is ignored");
});

test("findBrowser Linux: first command on PATH that exists, in order", async () => {
  const which = async (c: string) => (["chromium", "brave-browser"].includes(c) ? `/usr/bin/${c}` : undefined);
  assert.equal(await findBrowser(probe({ which, exists: () => true })), "/usr/bin/chromium");
  assert.equal(await findBrowser(probe({ which, exists: (p) => p === "/usr/bin/brave-browser" })), "/usr/bin/brave-browser");
  assert.equal(await findBrowser(probe({})), undefined);
});

test("launchWindow falls back to the default browser when the spawn throws; appArgs is exactly the documented set", async () => {
  const opened: string[] = [];
  const r = await launchWindow({ url: "http://x/", profileDir: join(home, "p"), browser: "/b", probe: probe({ exists: () => true }), spawn: async () => { throw new Error("EACCES"); }, openDefault: (u) => opened.push(u) });
  assert.deepEqual(r, { mode: "default" });
  assert.deepEqual(opened, ["http://x/"]);
  assert.deepEqual(appArgs("http://x/", "/p"), ["--app=http://x/", "--user-data-dir=/p", "--no-first-run", "--no-default-browser-check"]);
});

// ---- gitask projects ----
test("projects lists open and late counts and marks a missing one; remove by name or path leaves files alone", async () => {
  const a = repo("alpha"), b = repo("beta");
  const store = new ProjectStore();
  await store.add(a); await store.add(b);
  const lines: string[] = [];
  const pd = { version: VERSION, log: (l: string) => lines.push(l), today: () => "2026-11-25" };
  await projectsCmd([], pd);
  assert.match(lines.join("\n"), /NAME\s+OPEN\s+LATE\s+PATH/);
  assert.match(lines.join("\n"), /gitask-open-alpha\S*\s+1\s+1\s+/);
  rmSync(join(b, "Tasks"), { recursive: true });
  lines.length = 0;
  await projectsCmd([], pd);
  assert.match(lines.join("\n"), /gitask-open-beta\S*\s+-\s+-\s+.*\(missing\)/);
  mkdirSync(join(b, "Tasks", "2-todo"), { recursive: true });
  const alphaName = store.list().find((p) => p.root.includes("alpha"))!.name;
  await projectsCmd(["remove", alphaName.toUpperCase()], pd);
  assert.deepEqual(store.list().map((p) => p.name), [new ProjectStore().list()[0].name]);
  assert.ok(existsSync(join(a, "Tasks", "2-todo", "alpha-a.md")), "files stay");
  await projectsCmd(["remove", join(b, "Tasks")], pd);
  assert.equal(store.list().length, 0);
  await assert.rejects(projectsCmd(["remove", "ghost"], pd), /No project/);
  await assert.rejects(projectsCmd(["remove"], pd), /usage/);
  await assert.rejects(projectsCmd(["nope"], pd), /usage/);
  lines.length = 0;
  await projectsCmd([], pd);
  assert.match(lines[0], /No projects yet/);
  assert.deepEqual(readdirSync(home).filter((f) => f.endsWith(".lock")), [], "no lock left behind");
});

test("projects remove also drops the project from a running server", async () => {
  const a = repo("alpha");
  const x = deps();
  await openCmd(parseOpenArgs([a]), x.d);
  const st = readServerState()!;
  const id = new ProjectStore().list()[0].id;
  const get = () => fetch(`http://127.0.0.1:${st.port}/api/projects`, { headers: { "X-Gitask-Token": st.token } }).then((r) => r.json() as Promise<{ projects: unknown[] }>);
  assert.equal((await get()).projects.length, 1);
  await projectsCmd(["remove", id], { version: VERSION, log: () => undefined });
  assert.equal((await get()).projects.length, 0);
});

test("findProject: ambiguous names ask for a path", () => {
  const e = (name: string, root: string) => ({ id: root.slice(-10).padStart(10, "a"), name, root, tasksDir: `${root}/Tasks`, addedAt: "", order: 0 });
  assert.throws(() => findProject([e("app", "/x/1"), e("App", "/y/2")], "app"), /Use the path/);
});
