import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, symlinkSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { saveCover, saveProject, readProject, readCoverBytes, setProject, validateMessage, MAX_COVER_BYTES } from "../src/index.ts";

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("png-body")]);
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("jpg-body")]);
const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.from([1, 2, 3, 4]), Buffer.from("WEBPVP8 "), Buffer.from("webp-body")]);
const up = (name: string, bytes: Buffer | string) => ({ type: "image" as const, name, data: Buffer.from(bytes).toString("base64") });
const covers = (tasks: string) => readdirSync(tasks).filter((f) => f.startsWith("cover-"));

function setup(config = '{"other":1}\n', track = true) {
  const root = mkdtempSync(join(tmpdir(), "gitask-cover-"));
  const tasks = join(root, "Tasks");
  mkdirSync(join(tasks, "1-backlog"), { recursive: true });
  const g = (...a: string[]) => execFileSync("git", a, { cwd: root, stdio: "pipe" }).toString();
  g("init", "-q", "-b", "main"); g("config", "user.email", "t@t.t"); g("config", "user.name", "T");
  writeFileSync(join(tasks, "gitask.json"), config);
  writeFileSync(join(root, "unrelated.txt"), "x");
  if (track) { g("add", "-A"); g("commit", "-q", "-m", "init"); }
  return { root, tasks, g };
}
const hashName = (b: Buffer, ext: string) => `cover-${createHash("sha256").update(b).digest("hex").slice(0, 16)}.${ext}`;

test("colour cover: stored lower-case, commit is gitask.json only, other keys kept", async () => {
  const { tasks, g } = setup();
  assert.deepEqual(await saveCover(tasks, { type: "color", value: "#F59E0B" }), { committed: true });
  assert.deepEqual((await readProject(tasks))?.cover, { type: "color", value: "#f59e0b" });
  assert.deepEqual(g("show", "--name-only", "--format=", "HEAD").trim().split("\n"), ["Tasks/gitask.json"]);
  assert.equal(JSON.parse(readFileSync(join(tasks, "gitask.json"), "utf8")).other, 1);
});

test("bad colours are refused with nothing written", async () => {
  const { tasks } = setup();
  const before = readFileSync(join(tasks, "gitask.json"), "utf8");
  for (const value of ["red", "#fff", "#12345g", "#1234567", "rgb(0,0,0)", "#ff0000; x", "", "url(x)"]) {
    await assert.rejects(saveCover(tasks, { type: "color", value }), /colour/, value);
    assert.equal(validateMessage({ type: "setCover", cover: { type: "color", value } }, ctx).ok, false, value);
  }
  assert.equal(readFileSync(join(tasks, "gitask.json"), "utf8"), before);
});

const ctx = { tasksDir: "/x/Tasks", columns: ["1-backlog"], views: ["board"] };

test("image upload: png, jpg, jpeg and webp are stored under a generated sha256 name and committed by pathspec", async () => {
  for (const [name, bytes, ext] of [["Banner.PNG", PNG, "png"], ["a.jpg", JPG, "jpg"], ["a.jpeg", JPG, "jpg"], ["a.webp", WEBP, "webp"]] as const) {
    const { root, tasks, g } = setup();
    writeFileSync(join(root, "dirty.txt"), "d");
    g("add", "dirty.txt");
    assert.deepEqual(await saveCover(tasks, { ...up(name, bytes), position: "top" }), { committed: true });
    assert.deepEqual(covers(tasks), [hashName(bytes, ext)]);
    assert.deepEqual(readFileSync(join(tasks, hashName(bytes, ext))), bytes);
    const c = (await readProject(tasks))?.cover;
    assert.ok(c?.type === "image");
    assert.equal(c.position, "top");
    assert.equal(c.path, hashName(bytes, ext));
    assert.deepEqual(g("show", "--name-only", "--format=", "HEAD").trim().split("\n").sort(), [`Tasks/${hashName(bytes, ext)}`, "Tasks/gitask.json"].sort());
    assert.match(g("status", "--porcelain"), /dirty\.txt/, "someone else's staged file stays out");
  }
});

test("SVG, GIF, HTML or text disguised as an image, wrong signatures, empty and oversized files are refused; nothing is left behind", async () => {
  const { tasks } = setup();
  const svg = '<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>';
  const cases: [string, ReturnType<typeof up>, RegExp][] = [
    ["svg by name", up("x.svg", svg), /png, jpg or webp/],
    ["gif by name", up("x.gif", "GIF89a....."), /png, jpg or webp/],
    ["svg named png", up("x.png", svg), /not a valid png/],
    ["html named png", up("x.png", "<html><script>alert(1)</script></html>"), /not a valid png/],
    ["png bytes named webp", up("x.webp", PNG), /not a valid webp/],
    ["jpg bytes named png", up("x.png", JPG), /not a valid png/],
    ["no extension", up("png", PNG), /png, jpg or webp/],
    ["empty", up("x.png", ""), /./],
    ["oversized", up("x.png", Buffer.concat([PNG, Buffer.alloc(MAX_COVER_BYTES)])), /KiB/],
    ["exe", up("x.exe", PNG), /png, jpg or webp/],
  ];
  for (const [why, upload, re] of cases) {
    await assert.rejects(saveCover(tasks, upload), re, why);
  }
  assert.deepEqual(covers(tasks), []);
  assert.equal(JSON.parse(readFileSync(join(tasks, "gitask.json"), "utf8")).project, undefined);
});

test("the setCover message refuses unknown fields, bad positions and names that are paths", () => {
  const bad = [
    { cover: { type: "image", name: "a.png", data: "AAAA", position: "left" } },
    { cover: { type: "image", name: "../a.png", data: "AAAA" } },
    { cover: { type: "image", name: "a/b.png", data: "AAAA" } },
    { cover: { type: "image", name: "a.png", data: "not base64!" } },
    { cover: { type: "image", name: "a.png", data: "AAAA", path: "x" } },
    { cover: { type: "image" } },
    { cover: { type: "video", value: "x" } },
    { cover: "red" },
    { cover: undefined },
    { cover: null, extra: 1 },
  ];
  for (const b of bad) assert.equal(validateMessage({ type: "setCover", ...b }, ctx).ok, false, JSON.stringify(b));
  assert.equal(validateMessage({ type: "setCover", cover: null }, ctx).ok, true);
  assert.equal(validateMessage({ type: "setCover", cover: { type: "image", position: "bottom" } }, ctx).ok, true);
  assert.equal(validateMessage({ type: "setCover", cover: { type: "color", value: "#ABCDEF" } }, ctx).ok, true);
});

test("replacing a cover deletes only our own old file, in the same commit", async () => {
  const { tasks, g } = setup();
  await saveCover(tasks, up("a.png", PNG));
  const old = hashName(PNG, "png");
  assert.ok(existsSync(join(tasks, old)));
  await saveCover(tasks, up("b.jpg", JPG));
  assert.ok(!existsSync(join(tasks, old)), "old generated cover is gone");
  assert.deepEqual(covers(tasks), [hashName(JPG, "jpg")]);
  const names = g("show", "--name-status", "--format=", "HEAD").trim().split("\n").map((l) => l.replace(/\s+/g, " ")).sort();
  assert.deepEqual(names, [`A Tasks/${hashName(JPG, "jpg")}`, `D Tasks/${old}`, "M Tasks/gitask.json"].sort());
});

test("switching to a colour or removing the cover deletes the generated image; position change keeps it", async () => {
  const { tasks } = setup();
  await saveCover(tasks, up("a.png", PNG));
  await saveCover(tasks, { type: "image", position: "bottom" });
  assert.deepEqual(covers(tasks), [hashName(PNG, "png")]);
  const c = (await readProject(tasks))?.cover;
  assert.ok(c?.type === "image" && c.position === "bottom");
  await saveCover(tasks, { type: "color", value: "#336699" });
  assert.deepEqual(covers(tasks), []);
  await saveCover(tasks, up("a.png", PNG));
  await saveCover(tasks, null);
  assert.deepEqual(covers(tasks), []);
  assert.equal((await readProject(tasks))?.cover, undefined);
});

test("a hand-named file, a look-alike name with the wrong hash and a symlink are never deleted", async () => {
  const { tasks, root } = setup();
  const lookalike = "cover-0123456789abcdef.png";
  writeFileSync(join(tasks, lookalike), PNG); // right shape, content does not hash to that name
  writeFileSync(join(tasks, "banner.png"), PNG);
  writeFileSync(join(root, "secret.png"), PNG);
  symlinkSync(join(root, "secret.png"), join(tasks, "cover-aaaaaaaaaaaaaaaa.png"));
  for (const path of [lookalike, "banner.png", "cover-aaaaaaaaaaaaaaaa.png"]) {
    await setProject(tasks, { cover: { type: "image", path, position: "center" } }).catch(() => undefined); // the symlink one is refused here already
    writeFileSync(join(tasks, "gitask.json"), JSON.stringify({ project: { cover: { type: "image", path, position: "center" } } }));
    await saveCover(tasks, { type: "color", value: "#112233" });
    assert.ok(existsSync(join(tasks, path)), `${path} kept`);
  }
  assert.ok(existsSync(join(root, "secret.png")));
});

test("a cover the logo still names is not deleted", async () => {
  const { tasks } = setup();
  const name = hashName(PNG, "png");
  writeFileSync(join(tasks, name), PNG);
  writeFileSync(join(tasks, "gitask.json"), JSON.stringify({ project: { logo: name, cover: { type: "image", path: name, position: "center" } } }));
  await saveCover(tasks, { type: "color", value: "#112233" });
  assert.ok(existsSync(join(tasks, name)));
  assert.equal((await readProject(tasks))?.logo?.path, name);
});

test("a symlink at the generated name is refused (O_EXCL | O_NOFOLLOW) and nothing is written through it", async () => {
  const { tasks, root } = setup();
  writeFileSync(join(root, "victim.txt"), "keep");
  symlinkSync(join(root, "victim.txt"), join(tasks, hashName(PNG, "png")));
  await assert.rejects(saveCover(tasks, up("a.png", PNG)), /not a file/);
  assert.equal(readFileSync(join(root, "victim.txt"), "utf8"), "keep");
  assert.equal(JSON.parse(readFileSync(join(tasks, "gitask.json"), "utf8")).project, undefined);
});

test("a hand-edited config with a bad cover drops only the cover", async () => {
  const bads: unknown[] = [
    { type: "color", value: "red" }, { type: "color" }, { type: "image", path: "../x.png" }, { type: "image", path: "/etc/passwd.png" },
    { type: "image", path: "x.svg" }, { type: "image", path: "x.gif" }, { type: "image", path: "missing.png" }, { type: "video" }, "x", 5, [],
  ];
  for (const cover of bads) {
    const { tasks } = setup(JSON.stringify({ project: { title: "Acme", cover } }));
    const p = await readProject(tasks);
    assert.equal(p?.title, "Acme");
    assert.equal(p?.cover, undefined, JSON.stringify(cover));
  }
});

test("a symlinked cover file or folder is dropped on read and not served", async () => {
  const { tasks, root } = setup();
  writeFileSync(join(root, "real.png"), PNG);
  symlinkSync(join(root, "real.png"), join(tasks, "link.png"));
  mkdirSync(join(root, "outside"));
  writeFileSync(join(root, "outside", "c.png"), PNG);
  symlinkSync(join(root, "outside"), join(tasks, "dir"));
  for (const path of ["link.png", "dir/c.png"]) {
    writeFileSync(join(tasks, "gitask.json"), JSON.stringify({ project: { title: "T", cover: { type: "image", path, position: "center" } } }));
    assert.equal((await readProject(tasks))?.cover, undefined, path);
    assert.equal(await readCoverBytes(tasks), undefined, path);
  }
});

test("readCoverBytes serves the stored bytes and refuses a file swapped for a symlink", async () => {
  const { tasks, root } = setup();
  await saveCover(tasks, { ...up("a.webp", WEBP), position: "bottom" });
  const r = await readCoverBytes(tasks);
  assert.deepEqual(r?.bytes, WEBP);
  assert.equal(r?.mime, "image/webp");
  assert.equal(r?.position, "bottom");
  const file = join(tasks, hashName(WEBP, "webp"));
  writeFileSync(join(root, "other.webp"), WEBP);
  rmSync(file);
  symlinkSync(join(root, "other.webp"), file);
  assert.equal(await readCoverBytes(tasks), undefined);
  await saveCover(tasks, { type: "color", value: "#112233" }).catch(() => undefined);
  assert.equal(await readCoverBytes(tasks), undefined, "a colour cover has no bytes");
});

test("no tracked gitask.json: the cover is saved but nothing is committed or deleted by git", async () => {
  const { tasks, root, g } = setup('{"other":1}\n', false);
  assert.deepEqual(await saveCover(tasks, up("a.png", PNG)), { committed: false });
  assert.throws(() => g("log", "--oneline"), /no commits|does not have any commits/, "nothing was committed");
  assert.ok(existsSync(join(root, "Tasks", hashName(PNG, "png"))));
});

test("repositioning without an image fails; a failed save leaves config and files as they were", async () => {
  const { tasks, root } = setup();
  await assert.rejects(saveCover(tasks, { type: "image", position: "top" }), /no cover image/);
  await saveCover(tasks, up("a.png", PNG));
  const before = readFileSync(join(tasks, "gitask.json"), "utf8");
  // Make the commit fail: an open merge state refuses commits.
  writeFileSync(join(root, ".git", "MERGE_HEAD"), execFileSync("git", ["rev-parse", "HEAD"], { cwd: root }).toString());
  await assert.rejects(saveCover(tasks, up("b.jpg", JPG)));
  rmSync(join(root, ".git", "MERGE_HEAD"));
  assert.equal(readFileSync(join(tasks, "gitask.json"), "utf8"), before);
  assert.deepEqual(covers(tasks), [hashName(PNG, "png")], "new file removed, old file put back");
});

test("logo and cover are independent: saving one keeps the other", async () => {
  const { tasks } = setup();
  await saveProject(tasks, { title: "Acme", logo: { name: "l.png", data: PNG.toString("base64") } });
  await saveCover(tasks, up("c.jpg", JPG));
  await saveProject(tasks, { subtitle: "s" });
  const p = await readProject(tasks);
  assert.ok(p?.logo && p.cover?.type === "image");
  await saveCover(tasks, null);
  assert.ok((await readProject(tasks))?.logo, "removing the cover keeps the logo file");
});

test("saveProject does not delete a logo file the cover still names", async () => {
  const { tasks } = setup();
  const name = `logo-${createHash("sha256").update(PNG).digest("hex").slice(0, 16)}.png`;
  writeFileSync(join(tasks, name), PNG);
  writeFileSync(join(tasks, "gitask.json"), JSON.stringify({ project: { logo: name, cover: { type: "image", path: name, position: "center" } } }));
  // (a cover name must match cover-*, so the shared-file case only arises from a hand-edited config: the logo path is a valid cover path too)
  await saveProject(tasks, { logo: null });
  assert.ok(existsSync(join(tasks, name)));
});

test("a half-specified image upload says what is missing", () => {
  const r = validateMessage({ type: "setCover", cover: { type: "image", name: "a.png" } }, ctx);
  assert.equal(r.ok, false);
  assert.match(JSON.stringify(r), /both a name and data/);
});
