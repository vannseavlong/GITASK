import { test, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync, symlinkSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { request, type IncomingMessage } from "node:http";
import { connect } from "node:net";
import { startServer, MAX_BODY_BYTES, type RunningServer } from "../src/serve.ts";

const TASK = "# Core-demo\n\n- **Repo:** GITASK\n- **Owner:** Sam\n- **Tier:** T2 · x\n- **Claimed by:** none\n- **Started / updated:** 2026-01-01 / 2026-01-01\n\n## Goal\nDemo.\n";

function workspace() {
  const root = mkdtempSync(join(tmpdir(), "gitask-serve-"));
  const tasks = join(root, "Tasks");
  for (const d of ["1-backlog", "2-todo", "3-in-progress"]) mkdirSync(join(tasks, d), { recursive: true });
  writeFileSync(join(tasks, "2-todo", "Core-demo.md"), TASK);
  const g = (...a: string[]) => execFileSync("git", a, { cwd: root, stdio: "pipe" }).toString();
  g("init", "-q", "-b", "main"); g("config", "user.email", "t@t.t"); g("config", "user.name", "T");
  g("add", "-A"); g("commit", "-q", "-m", "init");
  return { root, tasks, g };
}

const servers: RunningServer[] = [];
after(async () => { for (const s of servers) await s.close(); });
async function boot(tasks: string, extra: Record<string, unknown> = {}) {
  const s = await startServer({ dir: tasks, port: 0, assets: { js: "console.log(1)", css: "a{}" }, debounceMs: 20, ...extra });
  servers.push(s);
  return s;
}

interface Res { status: number; headers: IncomingMessage["headers"]; body: string }
function call(s: RunningServer, method: string, path: string, o: { token?: string | null; headers?: Record<string, string>; body?: string } = {}): Promise<Res> {
  return new Promise((resolve, reject) => {
    const headers: Record<string, string> = { Host: `127.0.0.1:${s.port}`, ...o.headers };
    if (o.token !== null) headers["X-Gitask-Token"] = o.token ?? s.token;
    const r = request({ host: "127.0.0.1", port: s.port, method, path, headers }, (res) => {
      let body = ""; res.on("data", (c) => (body += c)); res.on("end", () => resolve({ status: res.statusCode!, headers: res.headers, body }));
    });
    r.on("error", reject);
    r.end(o.body);
  });
}
const post = (s: RunningServer, msg: unknown, h: Record<string, string> = {}) =>
  call(s, "POST", "/api/message", { headers: { "Content-Type": "application/json", ...h }, body: JSON.stringify(msg) });

test("token is 64 hex chars and the url carries it", async () => {
  const { tasks } = workspace();
  const s = await boot(tasks);
  assert.match(s.token, /^[0-9a-f]{64}$/);
  assert.equal(s.url, `http://127.0.0.1:${s.port}/?token=${s.token}`);
});

test("missing or wrong token is 401", async () => {
  const s = await boot(workspace().tasks);
  assert.equal((await call(s, "GET", "/api/board", { token: null })).status, 401);
  assert.equal((await call(s, "GET", "/api/board", { token: "nope" })).status, 401);
  const flipped = s.token.slice(0, -1) + (s.token.endsWith("0") ? "1" : "0");
  assert.equal((await call(s, "GET", "/api/board", { token: flipped })).status, 401);
  const noTok = await call(s, "POST", "/api/message", { token: null, headers: { "Content-Type": "application/json" }, body: '{"type":"ready"}' });
  assert.equal(noTok.status, 401);
  assert.equal((await call(s, "GET", `/api/events?token=bad`, { token: null })).status, 401);
  assert.equal((await call(s, "GET", "/api/board")).status, 200);
});

test("bad Host (DNS rebinding) and bad Origin are 403", async () => {
  const s = await boot(workspace().tasks);
  assert.equal((await call(s, "GET", "/api/board", { headers: { Host: "evil.example:80" } })).status, 403);
  assert.equal((await call(s, "GET", "/", { headers: { Host: "evil.example" } })).status, 403);
  assert.equal((await call(s, "GET", "/api/board", { headers: { Origin: "https://evil.example" } })).status, 403);
  assert.equal((await post(s, { type: "ready" }, { Origin: "http://evil.example" })).status, 403);
  assert.equal((await call(s, "GET", "/api/board", { headers: { Origin: `http://127.0.0.1:${s.port}` } })).status, 200);
  assert.equal((await call(s, "GET", "/api/board", { headers: { Host: `localhost:${s.port}` } })).status, 200);
});

test("static: index has a strict CSP, assets are fixed, traversal is 404", async () => {
  const s = await boot(workspace().tasks);
  const i = await call(s, "GET", "/", { token: null });
  assert.equal(i.status, 200);
  const csp = String(i.headers["content-security-policy"]);
  assert.match(csp, /default-src 'none'/);
  assert.doesNotMatch(csp, /unsafe-eval|script-src[^;]*unsafe-inline|\*/);
  assert.match(i.body, /nonce="/);
  assert.equal((await call(s, "GET", "/ui.js", { token: null })).headers["content-type"], "text/javascript; charset=utf-8");
  for (const p of ["/../../etc/passwd", "/%2e%2e/%2e%2e/etc/passwd", "/ui.js/../../package.json", "/api", "/package.json"]) {
    const r = await call(s, "GET", p, { token: null });
    assert.ok(r.status === 404 || r.status === 401, `${p} -> ${r.status}`);
    assert.doesNotMatch(r.body, /root:|"name"/);
  }
});

test("paths outside Tasks are rejected (message and taskBody)", async () => {
  const { tasks, root } = workspace();
  const s = await boot(tasks);
  for (const path of [join(root, "CHANGELOG.md"), join(tasks, "2-todo", "..", "..", "x.md"), "/etc/passwd", "../x.md", join(tasks, "9-nope", "a.md")]) {
    assert.equal((await post(s, { type: "move", path, to: "3-in-progress" })).status, 400, path);
    assert.equal((await post(s, { type: "deleteTask", path })).status, 400, path);
    assert.equal((await call(s, "GET", `/api/taskBody?path=${encodeURIComponent(path)}`)).status, 400, path);
  }
  assert.ok(existsSync(join(tasks, "2-todo", "Core-demo.md")));
});

test("malformed JSON, wrong content-type, unknown type", async () => {
  const s = await boot(workspace().tasks);
  const h = { "Content-Type": "application/json" };
  assert.equal((await call(s, "POST", "/api/message", { headers: h, body: "{nope" })).status, 400);
  assert.equal((await call(s, "POST", "/api/message", { headers: { "Content-Type": "text/plain" }, body: "{}" })).status, 415);
  assert.equal((await post(s, { type: "exec", cmd: "rm" })).status, 400);
  assert.equal((await post(s, [1, 2])).status, 400);
});

test("oversized body is capped with 413", async () => {
  const s = await boot(workspace().tasks);
  const r = await call(s, "POST", "/api/message", { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "ready", pad: "x".repeat(MAX_BODY_BYTES + 10) }) }).catch((e) => ({ status: 413, err: e }));
  assert.equal(r.status, 413);
});

test("port in use gives a clear error", async () => {
  const s = await boot(workspace().tasks);
  await assert.rejects(startServer({ dir: workspace().tasks, port: s.port, assets: { js: "", css: "" } }), /already in use/);
});

test("a real move over HTTP commits in the temp repo and pushes to two SSE clients", async () => {
  const { tasks, g } = workspace();
  const s = await boot(tasks);
  const frames: string[][] = [[], []];
  const reqs = [0, 1].map((n) => {
    const r = request({ host: "127.0.0.1", port: s.port, path: `/api/events?token=${s.token}`, headers: { Host: `127.0.0.1:${s.port}` } }, (res) => {
      assert.equal(res.headers["content-type"], "text/event-stream; charset=utf-8");
      res.setEncoding("utf8"); res.on("data", (c: string) => frames[n].push(c));
    });
    r.end();
    return r;
  });
  const until = async (f: () => boolean) => { for (let i = 0; i < 100 && !f(); i++) await new Promise((r) => setTimeout(r, 50)); assert.ok(f(), "timed out"); };
  await until(() => frames.every((f) => f.join("").includes("event: board")));
  const board = JSON.parse((await call(s, "GET", "/api/board")).body);
  const path = board.columns.find((c: { id: string }) => c.id === "2-todo").tasks[0].path;
  const r = await post(s, { type: "move", path, to: "3-in-progress" });
  assert.equal(r.status, 200);
  assert.ok(existsSync(join(tasks, "3-in-progress", "Core-demo.md")));
  assert.match(g("log", "-1", "--format=%s"), /\S/);
  assert.notEqual(g("log", "--format=%H").trim().split("\n").length, 1);
  await until(() => frames.every((f) => f.join("").includes('"id":"3-in-progress"') && /3-in-progress[^]*Core-demo/.test(f.join("").split("event: board").pop()!)));
  for (const q of reqs) q.destroy();
  assert.equal(g("status", "--porcelain", "Tasks").trim(), "");
});

test("readTask returns the body over GET /api/taskBody", async () => {
  const { tasks } = workspace();
  const s = await boot(tasks);
  const r = await call(s, "GET", `/api/taskBody?path=${encodeURIComponent(join(tasks, "2-todo", "Core-demo.md"))}`);
  assert.equal(r.status, 200);
  assert.match(JSON.parse(r.body).text, /# Core-demo/);
});

test("report download: needs the token, validates the request, never leaks an email", async () => {
  const { tasks } = workspace();
  const s = await boot(tasks);
  const body = JSON.stringify({ type: "exportReport", format: "csv", options: { from: "2020-01-01", to: "2030-12-31", dateField: "updated", includeSubtasks: true, people: [] } });
  const h = { "Content-Type": "application/json" };
  assert.equal((await call(s, "POST", "/api/report", { token: null, headers: h, body })).status, 401);
  const ok = await call(s, "POST", "/api/report", { headers: h, body });
  assert.equal(ok.status, 200);
  assert.match(String(ok.headers["content-disposition"]), /^attachment; filename="gitask-report-[\w.-]+\.csv"$/);
  assert.doesNotMatch(ok.body, /@/);
  const bad = await call(s, "POST", "/api/report", { headers: h, body: JSON.stringify({ type: "exportReport", format: "pdf", options: {} }) });
  assert.equal(bad.status, 400);
  const wrongType = await call(s, "POST", "/api/report", { headers: h, body: '{"type":"ready"}' });
  assert.equal(wrongType.status, 400);
});

test("favicon: public, right content types, fixed map, CSP unchanged", async () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
  const s = await boot(workspace().tasks, { assets: { js: "1", css: "a{}", icon: { svg: "<svg/>", png } } });
  const html = await call(s, "GET", "/", { token: null });
  assert.match(html.body, /rel="icon"[^>]*href="\/favicon\.svg"/);
  assert.match(String(html.headers["content-security-policy"]), /img-src 'self' data:/);
  const svg = await call(s, "GET", "/favicon.svg", { token: null });
  assert.equal(svg.status, 200);
  assert.equal(svg.headers["content-type"], "image/svg+xml; charset=utf-8");
  assert.equal(svg.body, "<svg/>");
  const p = await call(s, "GET", "/favicon.png", { token: null });
  assert.equal(p.status, 200);
  assert.equal(p.headers["content-type"], "image/png");
  assert.equal((await call(s, "GET", "/api/board", { token: null })).status, 401); // only the icon is public
  for (const q of ["/favicon.svg/../../package.json", "/%2e%2e/favicon.svg/x", "/favicon.svgx", "/favicon.png/x"]) {
    const r = await call(s, "GET", q, { token: null });
    assert.ok(r.status === 404 || r.status === 401, `${q} -> ${r.status}`);
  }
});

test("GET /api/logo serves only the configured logo, with the token, and re-checks it", async () => {
  const { tasks, root } = workspace();
  const s = await boot(tasks);
  assert.equal((await call(s, "GET", "/api/logo")).status, 404, "no logo configured");
  writeFileSync(join(tasks, "logo.svg"), '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
  writeFileSync(join(tasks, "gitask.json"), JSON.stringify({ project: { title: "A", logo: "logo.svg" } }));
  assert.equal((await call(s, "GET", "/api/logo", { token: null })).status, 401);
  const r = await call(s, "GET", `/api/logo?token=${s.token}&path=../../x`, { token: null });
  assert.equal(r.status, 200);
  assert.equal(r.headers["content-type"], "image/svg+xml");
  assert.match(String(r.headers["content-security-policy"]), /sandbox/);
  assert.equal(r.headers["x-content-type-options"], "nosniff");
  assert.match(r.body, /<svg/);
  // swapped for a symlink to a file outside Tasks after startup: refused
  writeFileSync(join(root, "secret.svg"), "<svg/>");
  rmSync(join(tasks, "logo.svg"));
  symlinkSync(join(root, "secret.svg"), join(tasks, "logo.svg"));
  assert.equal((await call(s, "GET", "/api/logo")).status, 404);
  // the page CSP lets images come from this server only
  const page = await call(s, "GET", "/", { token: null });
  assert.match(String(page.headers["content-security-policy"]), /img-src 'self' data:/);
});

test("setProject: a logo upload needs the token and the upload header; hostile ones are refused; ordinary messages keep the 64 KiB cap", async () => {
  const { tasks, g } = workspace();
  writeFileSync(join(tasks, "gitask.json"), "{}\n");
  g("add", "-A"); g("commit", "-q", "-m", "cfg");
  const s = await boot(tasks);
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200 * 1024, 7)]);
  const msg = { type: "setProject", title: "Acme", logo: { name: "l.png", data: png.toString("base64") } };
  const json = { "Content-Type": "application/json" };
  assert.equal((await call(s, "POST", "/api/message", { token: null, headers: { ...json, "X-Gitask-Upload": "logo" }, body: JSON.stringify(msg) })).status, 401);
  // The server hangs up on an oversize body, so the client may see 413 or a reset.
  const tooBig = async (m: unknown, h: Record<string, string> = {}) => { try { return (await post(s, m, h)).status === 413; } catch (e) { return (e as NodeJS.ErrnoException).code === "ECONNRESET" || (e as NodeJS.ErrnoException).code === "EPIPE"; } };
  assert.ok(await tooBig(msg), "no upload header: the normal cap applies");
  const ok = await post(s, msg, { "X-Gitask-Upload": "logo" });
  assert.equal(ok.status, 200);
  assert.deepEqual(JSON.parse(ok.body).reply, { type: "projectSaved", ok: true });
  const logo = await call(s, "GET", "/api/logo");
  assert.equal(logo.status, 200);
  assert.equal(logo.headers["content-type"], "image/png");
  assert.match(g("show", "--name-only", "--format=", "HEAD"), /Tasks\/gitask\.json\nTasks\/logo-[0-9a-f]{16}\.png/);
  for (const bad of [
    { type: "setProject", logo: { name: "x.exe", data: "AAAA" } },
    { type: "setProject", logo: { name: "../x.png", data: "AAAA" } },
    { type: "setProject", layout: { align: "up" } },
  ]) assert.equal((await post(s, bad, { "X-Gitask-Upload": "logo" })).status, 400);
  const huge = { type: "setProject", logo: { name: "l.png", data: "A".repeat(3 * 1024 * 1024) } };
  assert.ok(await tooBig(huge, { "X-Gitask-Upload": "logo" }));
  const before = readdirSync(tasks).length;
  const fake = await post(s, { type: "setProject", logo: { name: "f.png", data: Buffer.from("<html>pad").toString("base64") } }, { "X-Gitask-Upload": "logo" });
  assert.match(JSON.stringify(JSON.parse(fake.body).reply), /not a valid png/);
  assert.equal(JSON.parse(fake.body).reply.type, "projectSaved");
  assert.equal(JSON.parse(fake.body).reply.ok, false);
  assert.equal(readdirSync(tasks).length, before);
});

test("the upload header only widens the cap for setProject; a declared length over the cap is refused before the body", async () => {
  const { tasks } = workspace();
  writeFileSync(join(tasks, "gitask.json"), "{}\n");
  const s = await boot(tasks);
  const up = { "X-Gitask-Upload": "logo" };
  const pad = "x".repeat(MAX_BODY_BYTES + 1024);
  // another message type with the upload header is still capped at 64 KiB (refused, never handled)
  assert.equal((await post(s, { type: "createTask", title: pad }, up)).status, 413);
  assert.equal((await post(s, { pad }, up)).status, 413, "no type at all");
  assert.equal((await post(s, [pad], up)).status, 413, "not an object");
  // (without the header the server hangs up mid-body, so the client may see a reset instead of the 413)
  const bare = await post(s, { type: "createTask", title: pad }).then((r) => r.status, (e: NodeJS.ErrnoException) => (["ECONNRESET", "EPIPE"].includes(String(e.code)) ? 413 : -1));
  assert.equal(bare, 413, "and without the header");
  // small messages with the header are untouched
  assert.equal((await post(s, { type: "setProject", title: "ok" }, up)).status, 200);
  // a declared Content-Length over the cap is refused with no body sent
  const status = (head: string) => new Promise<number>((resolve, reject) => {
    const sock = connect(s.port, "127.0.0.1", () => sock.write(head));
    let buf = "";
    sock.on("data", (c) => { buf += c; const m = /^HTTP\/1\.1 (\d+)/.exec(buf); if (m) { sock.destroy(); resolve(Number(m[1])); } });
    sock.on("error", reject);
    setTimeout(() => { sock.destroy(); reject(new Error("no early answer")); }, 3000).unref();
  });
  const base = (len: number, extra = "") => `POST /api/message HTTP/1.1\r\nHost: 127.0.0.1:${s.port}\r\nX-Gitask-Token: ${s.token}\r\nContent-Type: application/json\r\nContent-Length: ${len}\r\n${extra}\r\n`;
  assert.equal(await status(base(MAX_BODY_BYTES + 1)), 413, "over 64 KiB without the header");
  assert.equal(await status(base(5 * 1024 * 1024, "X-Gitask-Upload: logo\r\n")), 413, "over the upload cap");
});

test("index page opens on the team defaultView; missing or unknown means overview", async () => {
  const { tasks } = workspace();
  const s = await boot(tasks);
  const view = async () => /data-initial-view="([^"]*)"/.exec((await call(s, "GET", "/", { token: null })).body)?.[1];
  assert.equal(await view(), "overview");
  writeFileSync(join(tasks, "gitask.json"), '{"defaultView":"timeline"}');
  assert.equal(await view(), "timeline");
  writeFileSync(join(tasks, "gitask.json"), '{"defaultView":"<script>"}');
  assert.equal(await view(), "overview");
});

test("setCover: a cover upload needs its own header and message type; other pairings keep the 64 KiB cap", async () => {
  const { tasks, g } = workspace();
  writeFileSync(join(tasks, "gitask.json"), "{}\n");
  g("add", "-A"); g("commit", "-q", "-m", "cfg");
  const s = await boot(tasks);
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200 * 1024, 7)]);
  const cover = { type: "setCover", cover: { type: "image", name: "b.png", data: png.toString("base64"), position: "top" } };
  const tooBig = async (m: unknown, h: Record<string, string> = {}) => { try { return (await post(s, m, h)).status === 413; } catch (e) { return ["ECONNRESET", "EPIPE"].includes(String((e as NodeJS.ErrnoException).code)); } };
  assert.ok(await tooBig(cover), "no header: normal cap");
  assert.ok(await tooBig(cover, { "X-Gitask-Upload": "logo" }), "logo header does not cover setCover");
  assert.ok(await tooBig({ type: "setProject", logo: { name: "l.png", data: png.toString("base64") } }, { "X-Gitask-Upload": "cover" }), "cover header does not cover setProject");
  const ok = await post(s, cover, { "X-Gitask-Upload": "cover" });
  assert.equal(ok.status, 200);
  assert.deepEqual(JSON.parse(ok.body).reply, { type: "coverSaved", ok: true });
  assert.match(g("show", "--name-only", "--format=", "HEAD"), /Tasks\/cover-[0-9a-f]{16}\.png/);
  const svg = await post(s, { type: "setCover", cover: { type: "image", name: "x.svg", data: "AAAA" } }, { "X-Gitask-Upload": "cover" });
  assert.equal(svg.status, 400);
  const fake = await post(s, { type: "setCover", cover: { type: "image", name: "f.png", data: Buffer.from("<html>pad").toString("base64") } }, { "X-Gitask-Upload": "cover" });
  assert.equal(JSON.parse(fake.body).reply.ok, false);
  assert.match(JSON.stringify(JSON.parse(fake.body).reply), /not a valid png/);
});
