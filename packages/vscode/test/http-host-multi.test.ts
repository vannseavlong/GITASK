import { test } from "node:test";
import assert from "node:assert/strict";
import { createHttpHost } from "../../ui/src/host/http-host.ts";

const ID = "6e54006e4d";
const TOKEN = "t".repeat(64);

/** A browser stand-in: location, history, storage and a recording fetch. EventSource is left undefined (no stream in these tests). */
function browser(search: string) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const replaced: string[] = [];
  const assigned: string[] = [];
  const store = new Map<string, string>();
  const g = globalThis as Record<string, unknown>;
  const saved = { location: g.location, history: g.history, fetch: g.fetch, sessionStorage: g.sessionStorage, localStorage: g.localStorage };
  g.location = { search, pathname: "/", assign: (u: string) => assigned.push(u) };
  g.history = { replaceState: (_a: unknown, _b: string, url: string) => replaced.push(url) };
  g.sessionStorage = g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  g.fetch = async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    const json = url.includes("/api/auth") ? { token: TOKEN } : url.includes("/api/projects") && !url.includes("add") ? { projects: [{ id: ID, name: "A", path: "/a", order: 0, missing: false }] } : url.includes("/api/board") ? { dir: "/t", columns: [] } : {};
    return { ok: true, status: 200, json: async () => json, headers: new Headers() };
  };
  return { calls, replaced, assigned, restore: () => Object.assign(g, saved) };
}

test("plain serve: no project is ever added, the address bar is cleaned exactly as before", async () => {
  const b = browser(`?token=${TOKEN}&project=${ID}&view=home`);
  try {
    const host = createHttpHost("", { multi: false });
    assert.equal(host.multi, undefined);
    await host.getBoard();
    host.send({ type: "ready" });
    await new Promise((r) => setTimeout(r, 10));
    assert.deepEqual(b.replaced, ["/"], "everything is stripped, as in the single-project page");
    for (const c of b.calls) assert.ok(!c.url.includes("project="), c.url);
    assert.equal(b.calls[0].url, "/api/board");
    assert.ok(b.calls.some((c) => c.url === "/api/message"));
    assert.equal(await host.logoSrc({ path: "logo.png", version: "1" }), `/api/logo?token=${TOKEN}&v=logo.png%7C1`);
  } finally { b.restore(); }
});

test("multi mode: a code is exchanged, project stays in the address, every request carries the project", async () => {
  const b = browser(`?code=c0de&project=${ID}`);
  try {
    const host = createHttpHost("", { multi: true });
    assert.ok(host.multi);
    assert.equal(host.multi.view, "board");
    assert.equal(host.multi.projectId, ID);
    await host.getBoard();
    host.send({ type: "ready" });
    await new Promise((r) => setTimeout(r, 10));
    assert.deepEqual(b.replaced, [`/?project=${ID}`], "code removed, project kept");
    assert.equal(b.calls[0].url, "/api/auth");
    assert.equal(b.calls[1].url, `/api/board?project=${ID}`);
    assert.ok(b.calls.some((c) => c.url === `/api/message?project=${ID}`));
    assert.equal(await host.logoSrc({ path: "logo.png" }), `/api/logo?token=${TOKEN}&project=${ID}&v=logo.png%7C`);
    const headers = (b.calls[1].init?.headers ?? {}) as Record<string, string>;
    assert.equal(headers["X-Gitask-Token"], TOKEN);
    assert.ok(!b.replaced.join().includes("c0de"));
  } finally { b.restore(); }
});

test("multi mode: Home needs no project; management calls go to the shared endpoints; navigate loads the new page", async () => {
  const b = browser("?view=home&code=c0de");
  try {
    const host = createHttpHost("", { multi: true });
    const m = host.multi!;
    assert.equal(m.view, "home");
    assert.equal(m.projectId, null);
    assert.equal((await m.listProjects())[0].id, ID);
    assert.deepEqual(b.replaced, ["/?view=home"]);
    await m.addProject("/some/path");
    await m.renameProject(ID, "New");
    await m.reorderProjects([ID]);
    await m.removeProject(ID);
    const posts = b.calls.filter((c) => c.init?.method === "POST" && !c.url.includes("auth")).map((c) => [c.url, c.init!.body]);
    assert.deepEqual(posts, [
      ["/api/projects/add", JSON.stringify({ path: "/some/path" })],
      ["/api/projects/rename", JSON.stringify({ id: ID, name: "New" })],
      ["/api/projects/reorder", JSON.stringify({ ids: [ID] })],
      ["/api/projects/remove", JSON.stringify({ id: ID })],
    ]);
    m.navigate({ project: ID });
    m.navigate({ home: true });
    assert.deepEqual(b.assigned, [`/?project=${ID}`, "/?view=home"]);
  } finally { b.restore(); }
});

test("a failed management call returns the server's reason, never throws", async () => {
  const b = browser(`?view=home&token=${TOKEN}`);
  try {
    (globalThis as Record<string, unknown>).fetch = async () => ({ ok: false, status: 400, json: async () => ({ error: "/x is not inside a git repository" }) });
    const r = await createHttpHost("", { multi: true }).multi!.addProject("/x");
    assert.deepEqual(r, { ok: false, error: "/x is not inside a git repository" });
    (globalThis as Record<string, unknown>).fetch = async () => { throw new Error("connection refused"); };
    const r2 = await createHttpHost("", { multi: true }).multi!.removeProject(ID);
    assert.equal(r2.ok, false);
  } finally { b.restore(); }
});
