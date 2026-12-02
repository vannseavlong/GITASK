import { test } from "node:test";
import assert from "node:assert/strict";
import { checkName, keepQuery, moveId, parseRoute, routeUrl, scoped } from "../../ui/src/lib/multi.ts";
import { ID_COLORS, contrast, idColor, readableOn } from "../../ui/src/lib/cover.ts";
import { daysUntil, greeting, isDueSoon, isOverdue, myRows, peopleIds, statusLabel, statusSegments, timeAgo } from "../../ui/src/lib/home.ts";
import type { HomeData } from "../../ui/src/host/types.ts";
import { coverFileProblem, coverSavedReply, hasCoverPlan, normalizeHex, planCover } from "../../ui/src/lib/cover-diff.ts";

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


const savedColor = { type: "color", value: "#336699" } as const;
const savedImage = { type: "image", path: "cover-0123456789abcdef.png", position: "center", mime: "image/png" } as const;
const up = { name: "b.png", data: "AAAA" };

test("planCover: nothing changed means nothing to save", () => {
  assert.deepEqual(planCover(undefined, undefined, { kind: "none" }, false), {});
  assert.deepEqual(planCover(savedColor, undefined, { kind: "color", value: "#336699" }, false), {});
  assert.deepEqual(planCover(savedColor, undefined, { kind: "color", value: "#336699".toUpperCase() }, false), {}, "case does not matter");
  assert.deepEqual(planCover(savedImage, undefined, { kind: "image", position: "center" }, false), {});
  assert.equal(hasCoverPlan({}), false);
});

test("planCover: repo changes", () => {
  assert.deepEqual(planCover(undefined, undefined, { kind: "color", value: "#ABCDEF" }, false), { repo: { cover: { type: "color", value: "#abcdef" } } });
  assert.deepEqual(planCover(savedColor, undefined, { kind: "none" }, false), { repo: { cover: null } });
  assert.deepEqual(planCover(undefined, undefined, { kind: "image", upload: up, position: "top" }, false), { repo: { cover: { type: "image", name: "b.png", data: "AAAA", position: "top" } } });
  assert.deepEqual(planCover(savedImage, undefined, { kind: "image", position: "bottom" }, false), { repo: { cover: { type: "image", position: "bottom" } } });
  assert.deepEqual(planCover(undefined, undefined, { kind: "image", position: "top" }, false), {}, "an image position with no image is not a cover");
  assert.deepEqual(planCover(savedColor, undefined, { kind: "color", value: "red" }, false), {}, "an invalid colour is never sent");
});

test("planCover: the colour kept on this machine", () => {
  assert.deepEqual(planCover(savedColor, undefined, { kind: "color", value: "#112233" }, true), { local: { set: "#112233" } });
  assert.deepEqual(planCover(savedColor, "#112233", { kind: "color", value: "#112233" }, true), {}, "already set");
  assert.deepEqual(planCover(savedColor, "#112233", { kind: "color", value: "#445566" }, true), { local: { set: "#445566" } });
  assert.deepEqual(planCover(savedColor, "#112233", { kind: "color", value: "#336699" }, false), { local: { clear: true } }, "back to the repo's cover");
  assert.deepEqual(planCover(savedColor, "#112233", { kind: "none" }, false), { local: { clear: true }, repo: { cover: null } });
  assert.deepEqual(planCover(undefined, "#112233", { kind: "image", upload: up, position: "center" }, true), { local: { clear: true }, repo: { cover: { type: "image", name: "b.png", data: "AAAA", position: "center" } } }, "an image must not stay hidden behind a local colour");
  assert.equal(hasCoverPlan({ local: { clear: true } }), true);
});

test("coverFileProblem and normalizeHex and coverSavedReply", () => {
  assert.equal(coverFileProblem("a.png", 10), undefined);
  assert.equal(coverFileProblem("a.JPEG", 10), undefined);
  assert.equal(coverFileProblem("a.webp", 10), undefined);
  assert.match(coverFileProblem("a.svg", 10)!, /SVG and GIF/);
  assert.match(coverFileProblem("a.gif", 10)!, /png, jpg or webp/);
  assert.match(coverFileProblem("a", 10)!, /png, jpg or webp/);
  assert.match(coverFileProblem("a.png", 0)!, /empty/);
  assert.match(coverFileProblem("a.png", 1024 * 1024 + 1)!, /1 MiB/);
  assert.equal(normalizeHex(" ABCDEF "), "#abcdef");
  assert.equal(normalizeHex("#12AB34"), "#12ab34");
  for (const bad of ["", "#fff", "12345g", "#1234567", "rgb(1,2,3)", "##112233"]) assert.equal(normalizeHex(bad), undefined, bad);
  assert.deepEqual(coverSavedReply({ type: "coverSaved", ok: true }), { ok: true });
  assert.deepEqual(coverSavedReply({ type: "coverSaved", ok: false, error: "nope" }), { ok: false, error: "nope" });
  assert.equal((coverSavedReply({ type: "coverSaved", ok: false }) as { error: string }).error, "Could not save the cover.");
  assert.equal(coverSavedReply({ type: "projectSaved", ok: true }), undefined);
  assert.equal(coverSavedReply(null), undefined);
});

test("sidebar and identity state fall back when storage is unavailable", async () => {
  const { readCollapsed, readMe, writeCollapsed, writeMe } = await import("../../ui/src/lib/me.ts");
  assert.equal(readMe(), "", "no storage: Auto");
  assert.equal(readCollapsed(true), true, "a narrow window starts collapsed");
  assert.equal(readCollapsed(false), false, "a wide window starts expanded");
  assert.doesNotThrow(() => { writeMe("ann"); writeCollapsed(true); });
});

test("search shortcut: Cmd+K on a Mac, Ctrl+K elsewhere, no other combos", async () => {
  const { isMac, isSearchShortcut, shortcutLabel } = await import("../../ui/src/lib/shortcut.ts");
  const key = (o: object) => ({ key: "k", metaKey: false, ctrlKey: false, ...o });
  assert.equal(isMac("MacIntel"), true);
  assert.equal(isMac("Win32"), false);
  assert.equal(shortcutLabel(true), "⌘K");
  assert.equal(shortcutLabel(false), "Ctrl K");
  assert.equal(isSearchShortcut(key({ metaKey: true }), true), true);
  assert.equal(isSearchShortcut(key({ ctrlKey: true }), true), false, "Ctrl+K is not the Mac shortcut");
  assert.equal(isSearchShortcut(key({ ctrlKey: true, key: "K" }), false), true);
  assert.equal(isSearchShortcut(key({ metaKey: true }), false), false);
  assert.equal(isSearchShortcut(key({ ctrlKey: true, shiftKey: true }), false), false);
  assert.equal(isSearchShortcut(key({}), false), false, "plain k types a letter");
});

test("tidyBody: header bullets dropped, inline gates split, file lines kept", async () => {
  const { tidyBody, splitInlineChecks } = await import("../../ui/src/lib/task-body.ts");
  const body = [
    "# Ext-x", "", "- **ID:** T-1", "- **Owner:** ann", "- **Tier:** T2 · new screen", "- **Touches:** `a.ts`", "", "## Goal", "Do it.", "",
    "## Gates (copy the rows)", "- [ ] G1 scope  - [x] G2 static  - [ ] G3 tests", "- [ ] G4 run it", "",
    "## Done when", "- [x] one", "- [ ] two", "",
    "## Notes", "```", "## not a heading", "```",
  ].join("\n");
  const t = tidyBody(body);
  assert.deepEqual(t.details.map((d) => d.text), ["- **Tier:** T2 · new screen", "- **Touches:** `a.ts`"], "ID and Owner are in the header");
  assert.deepEqual(t.sections.map((s) => [s.title, s.kind]), [["Goal", "goal"], ["Gates", "gates"], ["Done when", "done"], ["Notes", "other"]]);
  const gates = t.sections[1];
  assert.deepEqual(gates.lines.map((l) => l.text), ["- [ ] G1 scope", "- [x] G2 static", "- [ ] G3 tests", "- [ ] G4 run it"]);
  assert.deepEqual(gates.lines.map((l) => l.src), [12, 0, 0, 13], "only the first of an inline row keeps its file line");
  assert.equal(gates.total, 4);
  assert.equal(gates.done, 1);
  assert.deepEqual([t.sections[2].done, t.sections[2].total], [1, 2]);
  assert.equal(t.sections[3].lines.length, 3, "a fenced line that looks like a heading stays in its section");
  assert.deepEqual(splitInlineChecks({ text: "plain", src: 5 }), [{ text: "plain", src: 5 }]);
  assert.deepEqual(tidyBody("").sections, []);
});

test("tidyBody: only bullets the header shows are dropped", async () => {
  const { tidyBody } = await import("../../ui/src/lib/task-body.ts");
  const body = ["# Ext-x", "", "- **Owner:** ann", "- **Sprint:** S2", "- **Estimate:** 5", "- **Due:** 2026-12-01", "", "## Goal", "Do it."].join("\n");
  assert.deepEqual(tidyBody(body, ["owner"]).details.map((d) => d.text), ["- **Sprint:** S2", "- **Estimate:** 5", "- **Due:** 2026-12-01"], "no sprints on: Sprint and Estimate stay readable");
  assert.deepEqual(tidyBody(body, ["owner", "sprint", "estimate", "due"]).details, []);
  assert.deepEqual(tidyBody(body, []).details.length, 4);
});

test("tidyBody: indented lines follow the bullet above, and a closing # needs a space", async () => {
  const { tidyBody } = await import("../../ui/src/lib/task-body.ts");
  const body = ["# T", "", "- **Touches:**", "  - `a.ts`", "  - `b.ts`", "- **Owner:** ann", "  - a note under a dropped bullet", "", "## Migrate to C#", "x", "## Notes ##", "y"].join("\n");
  const t = tidyBody(body);
  assert.deepEqual(t.details.map((d) => d.text), ["- **Touches:**", "  - `a.ts`", "  - `b.ts`"]);
  assert.deepEqual(t.sections.map((s) => s.title), ["Migrate to C#", "Notes"], "no stray untitled section, C# keeps its #");
});
