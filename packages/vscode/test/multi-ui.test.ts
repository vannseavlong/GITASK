import { test } from "node:test";
import assert from "node:assert/strict";
import { checkName, keepQuery, moveId, parseRoute, routeUrl, scoped } from "../../ui/src/lib/multi.ts";
import { ID_COLORS, contrast, idColor, readableOn } from "../../ui/src/lib/cover.ts";

const ID = "6e54006e4d";

test("parseRoute: a project id is a board, anything else (or ?view=home) is Home", () => {
  assert.deepEqual(parseRoute(`?project=${ID}`), { view: "board", project: ID });
  assert.deepEqual(parseRoute(`?code=abc&project=${ID}`), { view: "board", project: ID });
  assert.deepEqual(parseRoute("?view=home"), { view: "home", project: null });
  assert.deepEqual(parseRoute(`?view=home&project=${ID}`), { view: "home", project: null });
  assert.deepEqual(parseRoute(""), { view: "home", project: null });
  for (const bad of ["../../etc", "6E54006E4D", "6e54006e4", "6e54006e4d0", "x".repeat(10), "6e54006e4d&x=1", ""]) assert.deepEqual(parseRoute(`?project=${encodeURIComponent(bad)}`), { view: "home", project: null }, bad);
});

test("keepQuery: only project and view survive; code and token never do", () => {
  assert.equal(keepQuery(`?code=abc&project=${ID}`), `?project=${ID}`);
  assert.equal(keepQuery(`?token=${"a".repeat(64)}&view=home`), "?view=home");
  assert.equal(keepQuery("?code=abc"), "");
  assert.equal(keepQuery(`?project=nope&evil=1`), "");
  assert.equal(keepQuery(`?view=home&project=${ID}`), "?view=home");
  assert.ok(!keepQuery(`?code=abc&token=zzz&project=${ID}`).includes("abc"));
});

test("scoped adds project to every request, and leaves a path alone without one (plain serve)", () => {
  assert.equal(scoped("/api/board", null), "/api/board");
  assert.equal(scoped("/api/board", ID), `/api/board?project=${ID}`);
  assert.equal(scoped("/api/events?token=t", ID), `/api/events?token=t&project=${ID}`);
  assert.equal(scoped("/api/logo?token=a%20b", ID), `/api/logo?token=a%20b&project=${ID}`);
  assert.equal(scoped("/api/message", ""), "/api/message");
});

test("routeUrl", () => {
  assert.equal(routeUrl({ home: true }), "/?view=home");
  assert.equal(routeUrl({ project: ID }), `/?project=${ID}`);
});

test("moveId moves one place and stops at the ends", () => {
  assert.deepEqual(moveId(["a", "b", "c"], "b", -1), ["b", "a", "c"]);
  assert.deepEqual(moveId(["a", "b", "c"], "b", 1), ["a", "c", "b"]);
  assert.deepEqual(moveId(["a", "b", "c"], "a", -1), ["a", "b", "c"]);
  assert.deepEqual(moveId(["a", "b", "c"], "c", 1), ["a", "b", "c"]);
  assert.deepEqual(moveId(["a", "b"], "zz", 1), ["a", "b"]);
});

test("checkName trims, collapses spaces, refuses empty and long names", () => {
  assert.deepEqual(checkName("  My   App \n"), { ok: true, name: "My App" });
  assert.equal(checkName("   ").ok, false);
  assert.equal(checkName("x".repeat(81)).ok, false);
  assert.equal(checkName("x".repeat(80)).ok, true);
});

test("idColor is stable and always one of the palette; readableOn reaches 4.5:1 on every palette colour", () => {
  assert.equal(idColor(ID), idColor(ID));
  for (const id of [ID, "a1b2c3d4e5", "0f9e8d7c6b", "", "x"]) assert.ok((ID_COLORS as readonly string[]).includes(idColor(id)));
  assert.ok(new Set(["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "a", "b", "c", "d", "e", "f"].map((c) => idColor(c.repeat(10)))).size > 4, "ids spread over the palette");
  for (const bg of ID_COLORS) assert.ok(contrast(bg, readableOn(bg)) >= 4.5, `${bg} with ${readableOn(bg)}: ${contrast(bg, readableOn(bg)).toFixed(2)}`);
  assert.equal(readableOn("#ffffff"), "#000000");
  assert.equal(readableOn("#000000"), "#ffffff");
  assert.ok(Math.abs(contrast("#000000", "#ffffff") - 21) < 0.01);
});

import { daysUntil, greeting, isDueSoon, isOverdue, myRows, peopleIds, statusLabel, statusSegments, timeAgo } from "../../ui/src/lib/home.ts";
import type { HomeData } from "../../ui/src/host/types.ts";

test("parseRoute keeps one-shot hints only for a board, and routeUrl round-trips them", () => {
  assert.deepEqual(parseRoute(`?project=${ID}&task=${encodeURIComponent("/r/Tasks/2-todo/A b.md")}&customize=1`), { view: "board", project: ID, task: "/r/Tasks/2-todo/A b.md", customize: true });
  assert.deepEqual(parseRoute(`?view=home&task=x`), { view: "home", project: null });
  assert.deepEqual(parseRoute(`?project=${ID}&task=${"x".repeat(1025)}`), { view: "board", project: ID });
  assert.deepEqual(parseRoute(`?project=${ID}&task=a%0Ab`), { view: "board", project: ID }, "control characters are dropped");
  const url = routeUrl({ project: ID, task: "/r/Tasks/2-todo/A b.md", customize: true });
  assert.equal(url, `/?project=${ID}&task=%2Fr%2FTasks%2F2-todo%2FA%20b.md&customize=1`);
  assert.deepEqual(parseRoute(url.slice(1)), { view: "board", project: ID, task: "/r/Tasks/2-todo/A b.md", customize: true });
  assert.equal(keepQuery(url.slice(1)), `?project=${ID}`, "the hints do not stay in the address bar");
});

test("statusSegments: widths add up to 100, empty columns are left out, missing colours fall back", () => {
  const cols = [{ id: "1", label: "backlog", count: 3 }, { id: "2", label: "todo", count: 0, color: "#111111" }, { id: "3", label: "done", count: 1, color: "#222222" }];
  const segs = statusSegments(cols);
  assert.deepEqual(segs.map((s) => s.id), ["1", "3"]);
  assert.ok(Math.abs(segs.reduce((n, s) => n + s.pct, 0) - 100) < 1e-9);
  assert.equal(segs[0].pct, 75);
  assert.match(segs[0].color, /^#[0-9a-f]{6}$/);
  assert.equal(segs[1].color, "#222222");
  assert.deepEqual(statusSegments([{ id: "1", label: "a", count: 0 }]), []);
  assert.equal(statusLabel(cols), "backlog 3, done 1");
  assert.equal(statusLabel([]), "No tasks");
});

test("timeAgo and greeting", () => {
  const now = Date.parse("2026-11-30T12:00:00Z");
  assert.equal(timeAgo("2026-11-30T11:59:40Z", now), "just now");
  assert.equal(timeAgo("2026-11-30T11:59:00Z", now), "1 minute ago");
  assert.equal(timeAgo("2026-11-30T09:00:00Z", now), "3 hours ago");
  assert.equal(timeAgo("2026-11-27T12:00:00Z", now), "3 days ago");
  assert.equal(timeAgo("2026-08-30T12:00:00Z", now), "3 months ago");
  assert.equal(timeAgo("2024-11-30T12:00:00Z", now), "2 years ago");
  assert.equal(timeAgo("2027-01-01T00:00:00Z", now), "just now", "a clock in the future is not negative");
  assert.equal(timeAgo(undefined, now), "");
  assert.equal(timeAgo("garbage", now), "");
  assert.deepEqual([5, 12, 17, 18, 23].map(greeting), ["Good morning", "Good afternoon", "Good afternoon", "Good evening", "Good evening"]);
});

test("due soon and overdue: today, 7 days out, 8 days out, yesterday, no date", () => {
  const today = "2026-11-25";
  assert.equal(daysUntil("2026-11-26", today), 1);
  assert.equal(isOverdue("2026-11-24", today), true);
  assert.equal(isOverdue(today, today), false);
  assert.equal(isOverdue(undefined, today), false);
  assert.equal(isDueSoon("2026-11-24", today), true, "overdue counts as due soon");
  assert.equal(isDueSoon(today, today), true);
  assert.equal(isDueSoon("2026-12-02", today), true);
  assert.equal(isDueSoon("2026-12-03", today), false);
  assert.equal(isDueSoon(undefined, today), false);
  assert.equal(isDueSoon("2026-12-02", "2026-11-25"), true);
});

const live = (id: string, name: string, extra: object) => ({ id, name, path: `/${name}`, order: 0, columns: [{ id: "2-todo", label: "todo", count: 1, done: false }], open: 1, late: 0, dueThisWeek: 0, doneThisWeek: 0, people: [], myTasks: [], ...extra });

test("myRows merges projects, sorts by due (no date last), uses the column label; peopleIds is unique and sorted; missing projects are skipped", () => {
  const data = { totals: { projects: 3, open: 0, late: 0, dueThisWeek: 0, doneThisWeek: 0 }, projects: [
    live("a", "Alpha", { people: [{ id: "zed", initials: "Z" }, { id: "ann", initials: "A" }], myTasks: [{ id: "A2", title: "no date", path: "/a/2.md", column: "2-todo" }, { id: "A1", title: "late", path: "/a/1.md", column: "2-todo", due: "2026-11-01" }] }),
    live("b", "Beta", { people: [{ id: "ann", initials: "A" }], myTasks: [{ id: "B1", displayId: "T-0007", title: "sub", path: "/b/1.md", column: "9-gone", due: "2026-11-10", subtask: { text: "part", line: 5 } }] }),
    { id: "c", name: "Gone", path: "/c", order: 2, missing: true },
  ] } as unknown as HomeData;
  const rows = myRows(data);
  assert.deepEqual(rows.map((r) => [r.id, r.projectName, r.column, r.subtask]), [["A1", "Alpha", "todo", undefined], ["B1", "Beta", "9-gone", "part"], ["A2", "Alpha", "todo", undefined]]);
  assert.equal(rows[1].displayId, "T-0007");
  assert.deepEqual(peopleIds(data), ["ann", "zed"]);
  assert.deepEqual(myRows(undefined), []);
});
