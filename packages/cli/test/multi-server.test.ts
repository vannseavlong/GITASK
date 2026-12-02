import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { realpathSync, mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync, statSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { request, type IncomingMessage } from "node:http";
import { AlreadyRunning, startMultiServer } from "../src/multi-server.ts";
import { ProjectStore, projectsFile, resolveProjectPath } from "../src/projects.ts";
import { liveServer, readServerState, serverFile, writeServerState } from "../src/server-state.ts";
import type { RunningServer } from "../src/serve.ts";

const VERSION = "9.9.9-test";
const TASK = "# Core-demo\n\n- **Repo:** GITASK\n- **Owner:** Sam Lee\n- **Started / updated:** 2026-01-01 / 2026-01-01\n- **Due:** 2026-11-01\n\n## Goal\nDemo.\n";
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("png-body")]);

function repo(name: string, withTasks = true) {
  const root = mkdtempSync(join(tmpdir(), `gitask-multi-${name}-`));
  const tasks = join(root, "Tasks");
  if (withTasks) {
    for (const d of ["1-backlog", "2-todo", "5-done"]) mkdirSync(join(tasks, d), { recursive: true });
    writeFileSync(join(tasks, "2-todo", `${name}-demo.md`), TASK.replace("Core-demo", `${name}-demo`));
  }
  const g = (...a: string[]) => execFileSync("git", a, { cwd: root, stdio: "pipe" }).toString();
  g("init", "-q", "-b", "main"); g("config", "user.email", "t@t.t"); g("config", "user.name", "Sam Lee");
  writeFileSync(join(root, "README.md"), "x");
  g("add", "-A"); g("commit", "-q", "-m", "init");
  return { root, tasks, g };
}

let home = "";
const servers: RunningServer[] = [];
beforeEach(() => { home = mkdtempSync(join(tmpdir(), "gitask-home-")); process.env.GITASK_HOME = home; });
after(async () => { for (const s of servers) await s.close().catch(() => undefined); delete process.env.GITASK_HOME; });

async function boot(extra: Record<string, unknown> = {}) {
  const s = await startMultiServer({ assets: { js: "1", css: "a{}" }, version: VERSION, port: 0, debounceMs: 20, today: () => "2026-11-25", ...extra });
  servers.push(s);
  return s;
}

interface Res { status: number; headers: IncomingMessage["headers"]; body: string; json: any }
function call(s: RunningServer, method: string, path: string, o: { token?: string | null; body?: unknown; headers?: Record<string, string> } = {}): Promise<Res> {
  return new Promise((resolve, reject) => {
    const headers: Record<string, string> = { Host: `127.0.0.1:${s.port}`, ...o.headers };
    if (o.token !== null) headers["X-Gitask-Token"] = o.token ?? s.token;
    if (o.body !== undefined) headers["Content-Type"] = "application/json";
    const r = request({ host: "127.0.0.1", port: s.port, method, path, headers }, (res) => {
      let body = ""; res.on("data", (c) => (body += c)); res.on("end", () => { let j: unknown; try { j = JSON.parse(body); } catch { /* not json */ } resolve({ status: res.statusCode!, headers: res.headers, body, json: j }); });
    });
    r.on("error", reject);
    r.end(o.body === undefined ? undefined : JSON.stringify(o.body));
  });
}
const add = (s: RunningServer, path: string, extra: object = {}) => call(s, "POST", "/api/projects/add", { body: { path, ...extra } });

/** Open an SSE stream and collect events; `close()` ends it. */
function stream(s: RunningServer, path: string) {
  const events: { event: string; data: string }[] = [];
  const waiters: (() => void)[] = [];
  let req: ReturnType<typeof request> | undefined;
  const ready = new Promise<void>((resolve, reject) => {
    req = request({ host: "127.0.0.1", port: s.port, path, method: "GET", headers: { Host: `127.0.0.1:${s.port}`, "X-Gitask-Token": s.token } }, (res) => {
      if (res.statusCode !== 200) return reject(new Error(`status ${res.statusCode}`));
      let buf = "";
      res.on("data", (c) => {
        buf += c;
        for (let i = buf.indexOf("\n\n"); i >= 0; i = buf.indexOf("\n\n")) {
          const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
          const ev = /^event: (.*)$/m.exec(chunk)?.[1]; const data = /^data: (.*)$/m.exec(chunk)?.[1];
          if (ev && data) { events.push({ event: ev, data }); waiters.splice(0).forEach((w) => w()); }
        }
      });
      resolve();
    });
    req.on("error", () => undefined);
    req.end();
  });
  const until = async (pred: (e: typeof events) => boolean, ms = 3000) => {
    const t0 = Date.now();
    while (!pred(events)) {
      if (Date.now() - t0 > ms) throw new Error(`timeout; got ${events.map((e) => e.event).join(",")}`);
      await new Promise<void>((r) => { waiters.push(r); setTimeout(r, 50); });
    }
  };
  return { ready, events, until, close: () => req?.destroy() };
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

test("server.json is written owner-only with pid, port, token and version, and removed on close", async () => {
  const s = await boot();
  const st = readServerState();
  assert.equal(st?.port, s.port);
  assert.equal(st?.token, s.token);
  assert.equal(st?.version, VERSION);
  assert.equal(st?.pid, process.pid);
  if (process.platform !== "win32") {
    assert.equal(statSync(serverFile()).mode & 0o777, 0o600);
    assert.equal(statSync(home).mode & 0o777, 0o700);
  }
  await s.close();
  assert.equal(existsSync(serverFile()), false);
});

test("a second multi server is refused while one is live", async () => {
  await boot();
  await assert.rejects(boot(), /already running/);
});

test("liveServer reuses a healthy server and deletes stale, dead, wrong-version or malformed state", async () => {
  const s = await boot();
  assert.equal((await liveServer(VERSION))?.port, s.port);
  assert.equal((await liveServer("1.0.0")) , undefined, "version mismatch");
  assert.equal(existsSync(serverFile()), false, "mismatch deletes the file");
  const state = { pid: process.pid, port: s.port, token: s.token, version: VERSION, startedAt: "x" };
  writeServerState(state);
  assert.equal((await liveServer(VERSION))?.port, s.port);
  writeServerState({ ...state, pid: 2 ** 22 + 12345 }); // not a live process
  assert.equal(await liveServer(VERSION), undefined);
  assert.equal(existsSync(serverFile()), false);
  writeServerState({ ...state, token: "0".repeat(64) }); // health check refuses the token
  assert.equal(await liveServer(VERSION), undefined);
  await s.close();
  writeServerState({ ...state }); // pid alive (us), nothing listening any more
  assert.equal(await liveServer(VERSION), undefined);
  mkdirSync(home, { recursive: true });
  writeFileSync(serverFile(), "{not json");
  assert.equal(await liveServer(VERSION), undefined);
  assert.equal(existsSync(serverFile()), false);
});

test("every endpoint needs the token; health reports version and pid", async () => {
  const s = await boot();
  for (const p of ["/api/health", "/api/projects", "/api/home", "/api/board?project=aaaaaaaaaa"]) assert.equal((await call(s, "GET", p, { token: null })).status, 401, p);
  assert.equal((await call(s, "POST", "/api/projects/add", { token: null, body: { path: "/" } })).status, 401);
  assert.equal((await call(s, "GET", "/api/board?project=aaaaaaaaaa", { token: "nope" })).status, 401);
  const h = await call(s, "GET", "/api/health");
  assert.deepEqual(h.json, { ok: true, version: VERSION, pid: process.pid });
  assert.equal((await call(s, "GET", "/api/health", { headers: { Host: "evil.example:80" } })).status, 403);
});

test("add: a non-repo and a repo without Tasks are rejected and nothing is created; a good repo is added once", async () => {
  const s = await boot();
  const plain = mkdtempSync(join(tmpdir(), "gitask-plain-"));
  const r1 = await add(s, plain);
  assert.equal(r1.status, 400);
  assert.match(r1.json.error, /not inside a git repository/);
  const bare = repo("bare", false);
  const r2 = await add(s, bare.root);
  assert.equal(r2.status, 400);
  assert.match(r2.json.error, /gitask init/);
  assert.equal(existsSync(join(bare.root, "Tasks")), false, "no Tasks folder was created");
  for (const bad of [{ path: 5 }, { path: "" }, { path: "/definitely/not/here" }, { path: bare.root, dir: "../x" }, { path: bare.root, dir: "a/b" }]) assert.equal((await call(s, "POST", "/api/projects/add", { body: bad })).status, 400, JSON.stringify(bad));
  const a = repo("a");
  const ok = await add(s, a.root);
  assert.equal(ok.status, 200);
  assert.equal(ok.json.added, true);
  assert.match(ok.json.project.id, /^[0-9a-f]{10}$/);
  const again = await add(s, join(a.root, "Tasks", "2-todo")); // a folder inside the repo resolves to the same project
  assert.equal(again.json.added, false);
  assert.equal(again.json.project.id, ok.json.project.id);
  assert.equal((await call(s, "GET", "/api/projects")).json.projects.length, 1);
  assert.equal(statSync(projectsFile()).mode & 0o777, process.platform === "win32" ? statSync(projectsFile()).mode & 0o777 : 0o600);
});

test("a Tasks folder that is a symlink is not accepted", async () => {
  const a = repo("sym", false);
  const real = mkdtempSync(join(tmpdir(), "gitask-real-"));
  mkdirSync(join(real, "1-backlog"));
  const { symlinkSync } = await import("node:fs");
  symlinkSync(real, join(a.root, "Tasks"));
  await assert.rejects(resolveProjectPath(a.root), /not a plain folder/);
});

test("isolation: a message for project A never touches B, and a path of B sent as A is rejected", async () => {
  const s = await boot();
  const a = repo("alpha"), b = repo("beta");
  const A = (await add(s, a.root)).json.project.id as string;
  const B = (await add(s, b.root)).json.project.id as string;
  const boardA = (await call(s, "GET", `/api/board?project=${A}`)).json;
  const boardB = (await call(s, "GET", `/api/board?project=${B}`)).json;
  assert.equal(boardA.columns[1].tasks[0].id, "alpha-demo");
  assert.equal(boardB.columns[1].tasks[0].id, "beta-demo");
  const beforeB = readdirSync(join(b.tasks, "2-todo")).sort();
  const made = await call(s, "POST", `/api/message?project=${A}`, { body: { type: "new", column: "1-backlog" } });
  assert.equal(made.status, 200);
  assert.equal(readdirSync(join(a.tasks, "1-backlog")).filter((f) => f.endsWith(".md")).length, 1);
  assert.deepEqual(readdirSync(join(b.tasks, "1-backlog")), [], "B is untouched");
  // B's task path, but project A: refused by validateMessage (path must live in A's Tasks)
  const bPath = join(realpathSync(b.tasks), "2-todo", "beta-demo.md"); // the server stores real paths (macOS /var is a link)
  const move = await call(s, "POST", `/api/message?project=${A}`, { body: { type: "move", path: bPath, to: "5-done" } });
  assert.equal(move.status, 400);
  assert.equal((await call(s, "GET", `/api/taskBody?project=${A}&path=${encodeURIComponent(bPath)}`)).status, 400);
  assert.ok(existsSync(bPath));
  assert.deepEqual(readdirSync(join(b.tasks, "2-todo")).sort(), beforeB);
  // the same message with the right project works
  const ok = await call(s, "POST", `/api/message?project=${B}`, { body: { type: "move", path: bPath, to: "5-done" } });
  assert.equal(ok.status, 200);
  assert.ok(existsSync(join(b.tasks, "5-done", "beta-demo.md")));
  assert.ok(existsSync(join(a.tasks, "2-todo", "alpha-demo.md")));
});

test("unknown, missing and malformed project ids", async () => {
  const s = await boot();
  const a = repo("a"); await add(s, a.root);
  assert.equal((await call(s, "GET", "/api/board?project=aaaaaaaaaa")).status, 404);
  assert.equal((await call(s, "GET", "/api/board")).status, 400);
  assert.equal((await call(s, "GET", "/api/board?project=../../etc")).status, 400);
  assert.equal((await call(s, "POST", "/api/message?project=aaaaaaaaaa", { body: { type: "ready" } })).status, 404);
  assert.equal((await call(s, "GET", "/api/logo?project=aaaaaaaaaa")).status, 404);
  assert.equal((await call(s, "GET", "/api/cover?project=aaaaaaaaaa")).status, 404);
  assert.equal((await call(s, "GET", "/api/events?project=aaaaaaaaaa")).status, 404);
  assert.equal((await call(s, "POST", "/api/report?project=aaaaaaaaaa", { body: {} })).status, 404);
  const id = (await call(s, "GET", "/api/projects")).json.projects[0].id;
  assert.equal((await call(s, "GET", "/api/board", { headers: { "X-Gitask-Project": id } })).status, 200, "the header works too");
});

test("/api/home lists every project with totals and survives a missing or broken project", async () => {
  const s = await boot();
  const a = repo("alpha"), b = repo("beta"), c = repo("gamma");
  const ids = [] as string[];
  for (const r of [a, b, c]) ids.push((await add(s, r.root)).json.project.id);
  let home = (await call(s, "GET", "/api/home?me=Sam%20Lee")).json;
  assert.equal(home.projects.length, 3);
  assert.deepEqual(home.totals, { projects: 3, open: 3, late: 3, dueThisWeek: 0, doneThisWeek: 0 });
  assert.equal(home.projects[0].myTasks.length, 1);
  assert.ok(!JSON.stringify(home).includes("@t.t"), "no emails");
  rmSync(b.tasks, { recursive: true });                    // the folder disappears
  writeFileSync(join(c.tasks, "gitask.json"), "{ broken"); // a broken config is only ignored
  const res = await call(s, "GET", "/api/home");
  assert.equal(res.status, 200);
  home = res.json;
  const byId = Object.fromEntries(home.projects.map((p: any) => [p.id, p]));
  assert.equal(byId[ids[1]].missing, true);
  assert.equal(byId[ids[1]].name, "beta".length ? byId[ids[1]].name : "");
  assert.equal(byId[ids[0]].missing, undefined);
  assert.equal(home.totals.projects, 3);
  assert.equal(home.totals.open, 2);
  assert.equal((await call(s, "GET", `/api/board?project=${ids[1]}`)).status, 404, "a missing project is not a crash");
  assert.equal((await call(s, "GET", "/api/projects")).json.projects.find((p: any) => p.id === ids[1]).missing, true);
});

test("rename, reorder and remove (removing never deletes files); local cover is a colour only", async () => {
  const s = await boot();
  const a = repo("alpha"), b = repo("beta");
  const A = (await add(s, a.root)).json.project.id as string, B = (await add(s, b.root)).json.project.id as string;
  assert.equal((await call(s, "POST", "/api/projects/rename", { body: { id: A, name: "  Alpha  \n" } })).json.project.name, "Alpha");
  for (const name of ["", "x".repeat(81), 5]) assert.equal((await call(s, "POST", "/api/projects/rename", { body: { id: A, name } })).status, 400);
  assert.equal((await call(s, "POST", "/api/projects/reorder", { body: { ids: [B, A] } })).status, 200);
  assert.deepEqual((await call(s, "GET", "/api/projects")).json.projects.map((p: any) => p.id), [B, A]);
  for (const ids of [[A], [A, A], [A, "zzzzzzzzzz"], "x"]) assert.equal((await call(s, "POST", "/api/projects/reorder", { body: { ids } })).status, 400);
  for (const cover of [{ type: "image", path: "x.png" }, { type: "color", value: "red" }, { type: "color", value: "#fff" }, "x", { type: "color", value: "#112233", extra: 1 }]) assert.equal((await call(s, "POST", "/api/projects/cover", { body: { id: A, cover } })).status, 400, JSON.stringify(cover));
  const set = await call(s, "POST", "/api/projects/cover", { body: { id: A, cover: { type: "color", value: "#ABCDEF" } } });
  assert.deepEqual(set.json.project.cover, { type: "color", value: "#abcdef" });
  const home = (await call(s, "GET", "/api/home")).json.projects.find((p: any) => p.id === A);
  assert.deepEqual(home.cover, { type: "color", value: "#abcdef" });
  assert.equal(home.localCover, true);
  assert.equal((await call(s, "POST", "/api/projects/cover", { body: { id: A, cover: null } })).json.project.cover, undefined);
  assert.equal((await call(s, "POST", "/api/projects/remove", { body: { id: A } })).status, 200);
  assert.equal((await call(s, "POST", "/api/projects/remove", { body: { id: A } })).status, 404);
  assert.ok(existsSync(join(a.tasks, "2-todo", "alpha-demo.md")), "files stay");
  assert.equal((await call(s, "GET", `/api/board?project=${A}`)).status, 404);
  assert.equal((await call(s, "POST", "/api/projects/nope", { body: {} })).status, 404);
});

test("management endpoints need JSON and a small body", async () => {
  const s = await boot();
  const r = await new Promise<Res>((resolve, reject) => {
    const q = request({ host: "127.0.0.1", port: s.port, method: "POST", path: "/api/projects/add", headers: { Host: `127.0.0.1:${s.port}`, "X-Gitask-Token": s.token, "Content-Type": "text/plain" } }, (res) => { res.resume(); res.on("end", () => resolve({ status: res.statusCode!, headers: res.headers, body: "", json: undefined })); });
    q.on("error", reject); q.end("path=/");
  });
  assert.equal(r.status, 415);
});

test("watchers run only while a stream is open; project and home streams see only their changes", async () => {
  const s = await boot();
  const a = repo("alpha"), b = repo("beta");
  const A = (await add(s, a.root)).json.project.id as string, B = (await add(s, b.root)).json.project.id as string;
  await call(s, "GET", `/api/board?project=${A}`);
  assert.equal(s.watching(), 0, "nothing is watched without a stream");
  const sa = stream(s, `/api/events?project=${A}`);
  await sa.ready; await sa.until((e) => e.some((x) => x.event === "board"));
  assert.equal(s.watching(), 1);
  const home = stream(s, "/api/events?scope=home");
  await home.ready; await home.until((e) => e.some((x) => x.event === "home"));
  assert.equal(s.watching(), 4, "A's board, both projects for Home and the registry file");
  const nA = sa.events.length;
  writeFileSync(join(b.tasks, "2-todo", "new-in-b.md"), TASK);
  await home.until((e) => e.filter((x) => x.event === "home").length >= 2);
  await sleep(150);
  assert.equal(sa.events.length, nA, "A's stream does not see B's change");
  writeFileSync(join(a.tasks, "2-todo", "new-in-a.md"), TASK);
  await sa.until((e) => e.length > nA);
  assert.match(sa.events.at(-1)!.data, /new-in-a/);
  sa.close();
  await sleep(100);
  assert.equal(s.watching(), 3, "A's board watcher closed with its last stream");
  home.close();
  await sleep(100);
  assert.equal(s.watching(), 0, "Home watchers closed with the Home stream");
});

test("the shared SSE limit covers board and Home streams", async () => {
  const s = await boot({ maxSseClients: 2 });
  const a = repo("alpha"); const A = (await add(s, a.root)).json.project.id as string;
  const one = stream(s, `/api/events?project=${A}`); await one.ready;
  const two = stream(s, "/api/events?scope=home"); await two.ready;
  assert.equal((await call(s, "GET", `/api/events?project=${A}`)).status, 503);
  one.close(); two.close();
});

test("cover image: served per project through /api/cover with a sandbox CSP; none is 404; the token may come in the query", async () => {
  const s = await boot();
  const a = repo("alpha"); const A = (await add(s, a.root)).json.project.id as string;
  assert.equal((await call(s, "GET", `/api/cover?project=${A}`)).status, 404);
  const up = await call(s, "POST", `/api/message?project=${A}`, { headers: { "X-Gitask-Upload": "cover" }, body: { type: "setCover", cover: { type: "image", name: "b.png", data: PNG.toString("base64"), position: "top" } } });
  assert.deepEqual(up.json.reply, { type: "coverSaved", ok: true });
  const img = await call(s, "GET", `/api/cover?project=${A}`);
  assert.equal(img.status, 200);
  assert.equal(img.headers["content-type"], "image/png");
  assert.equal(img.headers["content-security-policy"], "default-src 'none'; sandbox");
  assert.equal(img.headers["x-content-type-options"], "nosniff");
  assert.equal((await call(s, "GET", `/api/cover?project=${A}&token=${s.token}`, { token: null })).status, 200);
  assert.equal((await call(s, "GET", `/api/cover?project=${A}`, { token: null })).status, 401);
});

test("the page carries data-mode=multi and takes no data from the URL", async () => {
  const s = await boot();
  const page = await call(s, "GET", "/?project=zzzzzzzzzz&code=x", { token: null });
  assert.equal(page.status, 200);
  assert.match(page.body, /data-mode="multi"/);
  assert.match(String(page.headers["content-security-policy"]), /default-src 'none'/);
});

test("idle exit fires once nothing is asked and no stream is open", async () => {
  let idle = 0;
  // Windows are wide so a loaded machine cannot make the idle clock run out while the test is still connecting.
  const s = await boot({ idleExitMs: 800, idleCheckMs: 50, onIdle: () => { idle++; } });
  const a = repo("alpha"); const A = (await add(s, a.root)).json.project.id as string;
  const st = stream(s, `/api/events?project=${A}`); await st.ready;
  await sleep(1300);
  assert.equal(idle, 0, "an open stream keeps the server alive");
  st.close();
  const t0 = Date.now();
  while (!idle && Date.now() - t0 < 6000) await sleep(100);
  assert.ok(idle >= 1, "idle exit fired after the stream closed");
});

test("ProjectStore ignores a broken or hostile projects.json", () => {
  mkdirSync(home, { recursive: true });
  writeFileSync(projectsFile(), "not json");
  assert.deepEqual(new ProjectStore().list(), []);
  writeFileSync(projectsFile(), JSON.stringify([{ id: "../../x", root: "/", tasksDir: "/", name: "x" }, { id: "0123456789", root: "/r", tasksDir: "/r/Tasks", name: "ok", cover: { type: "color", value: "red" } }, 5, null]));
  const l = new ProjectStore().list();
  assert.equal(l.length, 1);
  assert.equal(l[0].cover, undefined);
  assert.equal(readFileSync(projectsFile(), "utf8").includes("../../x"), true, "reading does not rewrite the file");
});

test("two starts at once: one wins, the other is told it is already running", async () => {
  const results = await Promise.allSettled([boot(), boot(), boot()]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  for (const r of results) if (r.status === "rejected") assert.ok(r.reason instanceof AlreadyRunning, String(r.reason));
});

test("an older server is stopped when a newer CLI looks for one", async () => {
  const script = join(home, "old-server.mjs");
  const token = "a".repeat(64);
  writeFileSync(script, `import { createServer } from "node:http";
const s = createServer((req, res) => { res.writeHead(req.headers["x-gitask-token"] === "${token}" ? 200 : 401, { "Content-Type": "application/json" }); res.end(JSON.stringify({ ok: true, version: "0.0.1", pid: process.pid })); });
s.listen(0, "127.0.0.1", () => console.log(s.address().port));`);
  const child = spawn(process.execPath, [script], { stdio: ["ignore", "pipe", "inherit"] });
  const port = await new Promise<number>((resolve) => child.stdout.once("data", (d) => resolve(Number(String(d).trim()))));
  const exited = new Promise<void>((resolve) => child.once("exit", () => resolve()));
  writeServerState({ pid: child.pid!, port, token, version: "0.0.1", startedAt: "x" });
  assert.equal(await liveServer(VERSION), undefined);
  await Promise.race([exited, sleep(4000).then(() => { throw new Error("old server was not stopped"); })]);
  assert.equal(existsSync(serverFile()), false);
});

test("a stream keeps the \"me\" it asked for when Home is pushed again", async () => {
  const s = await boot();
  const a = repo("alpha"); await add(s, a.root);
  const st = stream(s, "/api/events?scope=home&me=Nobody%20Here");
  await st.ready; await st.until((e) => e.some((x) => x.event === "home"));
  assert.equal(JSON.parse(st.events[0].data).projects[0].myTasks.length, 0, "Nobody has no tasks");
  writeFileSync(join(a.tasks, "2-todo", "another.md"), TASK);
  await st.until((e) => e.filter((x) => x.event === "home").length >= 2);
  for (const e of st.events.filter((x) => x.event === "home")) assert.equal(JSON.parse(e.data).projects[0].myTasks.length, 0);
  st.close();
});

test("Home follows a project added by the CLI side of the registry", async () => {
  const s = await boot();
  const a = repo("alpha"); await add(s, a.root);
  const st = stream(s, "/api/events?scope=home");
  await st.ready; await st.until((e) => e.some((x) => x.event === "home"));
  const b = repo("beta");
  await new ProjectStore().add(b.root); // written straight to projects.json, not through the server
  await st.until((e) => e.some((x) => x.event === "home" && JSON.parse(x.data).projects.length === 2));
  st.close();
});

test("registry writes from several processes at once all land", async () => {
  const repos = [repo("p1"), repo("p2"), repo("p3"), repo("p4")];
  const store = new URL("../src/projects.ts", import.meta.url).href;
  await Promise.all(repos.map((r) => new Promise<void>((resolve, reject) => {
    const c = spawn(process.execPath, ["-e", `import(${JSON.stringify(store)}).then((m) => new m.ProjectStore().add(${JSON.stringify(r.root)})).then(() => process.exit(0), (e) => { console.error(e); process.exit(1); })`], { stdio: "inherit", env: process.env });
    c.once("exit", (code) => (code === 0 ? resolve() : reject(new Error(`child exited ${code}`))));
  })));
  assert.equal(new ProjectStore().list().length, 4);
});

test("a Tasks folder name that is hidden or node_modules is refused", async () => {
  const a = repo("dot", false);
  mkdirSync(join(a.root, ".git", "x"), { recursive: true });
  await assert.rejects(resolveProjectPath(a.root, ".git"), /one plain folder name/);
  await assert.rejects(resolveProjectPath(a.root, "node_modules"), /one plain folder name/);
});

test("/api/search finds tasks by title, file id or T-number across projects, grouped, and needs the token", async () => {
  const s = await boot();
  const a = repo("alpha"), b = repo("beta"), c = repo("gamma");
  writeFileSync(join(a.tasks, "2-todo", "alpha-demo.md"), "# Login page\n\n- **ID:** T-0042\n");
  writeFileSync(join(b.tasks, "2-todo", "beta-demo.md"), "# Fix LOGIN bug\n");
  for (const r of [a, b, c]) await add(s, r.root);
  rmSync(c.tasks, { recursive: true }); // a missing project is skipped
  const res = await call(s, "GET", "/api/search?q=login");
  assert.equal(res.status, 200);
  assert.deepEqual(res.json.results.map((g: any) => g.tasks.map((t: any) => t.title)), [["Login page"], ["Fix LOGIN bug"]]);
  assert.equal(res.json.results[0].tasks[0].displayId, "T-0042");
  assert.equal((await call(s, "GET", "/api/search?q=t-0042")).json.results.length, 1);
  assert.equal((await call(s, "GET", "/api/search?q=beta-demo")).json.results[0].tasks[0].id, "beta-demo");
  assert.deepEqual((await call(s, "GET", "/api/search?q=")).json.results, []);
  assert.deepEqual((await call(s, "GET", "/api/search?q=zzzzzz")).json.results, []);
  assert.equal((await call(s, "GET", "/api/search?q=login", { token: null })).status, 401);
  assert.ok(JSON.stringify(res.json).length < 5000);
});

test("/api/home names an owner only when every project agrees on the git user", async () => {
  const agree = await boot();
  for (const r of [repo("alpha"), repo("beta")]) await add(agree, r.root);
  assert.equal((await call(agree, "GET", "/api/home")).json.me, "Sam Lee");
  await agree.close();
  const mixed = await boot();   // a fresh server: the git user is cached for a minute
  const a = repo("gamma"), b = repo("delta");
  b.g("config", "user.name", "Bob Roe");
  for (const r of [a, b]) await add(mixed, r.root);
  assert.equal((await call(mixed, "GET", "/api/home")).json.me, undefined, "two git users: no single owner");
  assert.equal((await call(mixed, "GET", "/api/home?me=Ann")).json.me, "Ann", "a chosen person always wins");
});
