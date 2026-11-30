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
