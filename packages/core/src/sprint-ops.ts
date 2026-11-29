// Every sprint write: create, edit, start, task membership, estimates and the close. Commits are by pathspec only.
import { createHash } from "node:crypto";
import { lstat, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join, relative } from "node:path";
import { loadBoard } from "./board.ts";
import { localDate } from "./date.ts";
import { gitAdd, gitCommitPaths, gitMv, hasStagedChanges, headSha, indexEntry, inHead, inMergeState, isIgnored, isTracked, repoRoot, stagedDeletions } from "./git.ts";
import { bumpUpdated } from "./move.ts";
import { parseAmount, parseFrontmatter, parseHeader, parseSprintNumber } from "./parse.ts";
import { cleanText } from "./project-rules.ts";
import { MAX_SPRINT_GOAL, MAX_SPRINT_NAME, parseSprint, readSprints, SPRINTS_DIR } from "./sprints.ts";
import { assertRegularFile, assertTaskFile } from "./taskfile.ts";
import { editHeaderField, editTaskText, isRealDay } from "./taskedit.ts";
import { fillTemplate } from "./template.ts";
import { CONFIG_FILE } from "./config.ts";
import type { Board, Sprint, SprintData, Task } from "./types.ts";

export const SPRINT_MESSAGE = "sprint({id}): {action}";
export const SPRINT_TASK_MESSAGE = "task({id}): {action}";

export interface SprintOpOptions {
  /** Commit the change (default true). */
  commit?: boolean;
  /** `YYYY-MM-DD`; defaults to today. */
  today?: string;
}

export interface SprintResult {
  sprint: Sprint;
  committed: boolean;
}

export interface SprintInput {
  name?: string;
  goal?: string;
  start?: string;
  end?: string;
  capacity?: number;
}

/** `undefined` leaves a value alone, `null` clears it. */
export interface SprintPatch {
  name?: string;
  goal?: string | null;
  start?: string | null;
  end?: string | null;
  capacity?: number | null;
}

const exists = (path: string) => lstat(path).then(() => true, () => false);

/** The board with sprints on; throws otherwise. */
async function sprintBoard(dir: string): Promise<Board & { sprints: SprintData }> {
  const board = await loadBoard(dir);
  if (!board.sprints) throw new Error(`Sprints are off: add a "sprint" block to ${CONFIG_FILE}`);
  return board as Board & { sprints: SprintData };
}

/** Refuses a `_sprints` that is not a real folder or holds a sprint that cannot be read: its id must not be reused. */
async function assertSprintsReadable(dir: string): Promise<void> {
  const { skipped } = await readSprints(dir);
  if (skipped.length) throw new Error(`Fix these first, they cannot be read: ${skipped.join(", ")}`);
}

function findSprint(data: SprintData, id: string): Sprint {
  const sprint = data.list.find((s) => s.id === id);
  if (!sprint) throw new Error(`No sprint ${id}`);
  return sprint;
}

/** A new id is one above every `S<n>.md` name on disk, readable or not. */
async function nextSprintId(dir: string): Promise<string> {
  const names = await readdir(join(dir, SPRINTS_DIR)).catch(() => [] as string[]);
  const used = names.map((f) => (f.endsWith(".md") ? (parseSprintNumber(f.slice(0, -3)) ?? 0) : 0));
  return `S${Math.max(0, ...used) + 1}`;
}

function checkDay(v: string, label: string): string {
  if (!isRealDay(v)) throw new Error(`${label} must be a real date, YYYY-MM-DD`);
  return v;
}

function checkOrder(start: string | undefined, end: string | undefined): void {
  if (start && end && end < start) throw new Error("End must not be before Start");
}

function checkAmount(v: number, label: string): string {
  if (typeof v !== "number" || parseAmount(String(v)) === undefined) throw new Error(`${label} must be a number from 0 to 999999 with at most 2 decimals`);
  return String(v);
}

const checkName = (v: unknown) => {
  const name = cleanText(v, MAX_SPRINT_NAME, "name", true);
  if (!name) throw new Error("name must not be empty");
  return name;
};
const checkGoal = (v: unknown) => cleanText(v, MAX_SPRINT_GOAL, "goal", true) ?? "";

/** `start` plus `lengthDays`, both days included. */
export function sprintEnd(start: string, lengthDays: number): string {
  const d = new Date(`${start}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + lengthDays - 1);
  return d.toISOString().slice(0, 10);
}

function newSprintText(id: string, name: string, v: { goal?: string; start?: string; end?: string; capacity?: string }): string {
  const line = (key: string, value: string | undefined) => (value ? `- **${key}:** ${value}\n` : "");
  return (
    `# ${name}\n\n- **ID:** ${id}\n- **State:** planned\n` +
    line("Start", v.start) + line("End", v.end) + line("Goal", v.goal) + line("Capacity", v.capacity) +
    `\n## Review\n\n## Retro\n\n## Summary\n`
  );
}

/** Sprint files are committed when this file is tracked, or the team tracks `gitask.json`; never when ignored. */
async function sprintCommitRoot(dir: string, file: string, opts: SprintOpOptions): Promise<string | undefined> {
  if (opts.commit === false) return undefined;
  const root = await repoRoot(dir);
  if (!root) return undefined;
  if ((await exists(file)) && (await isTracked(dir, file))) return root;
  return (await isTracked(dir, join(dir, CONFIG_FILE))) && !(await isIgnored(root, file)) ? root : undefined;
}

interface Commit {
  message: string;
  paths: string[];
}

/**
 * Run writes so that they all happen or none do. `change` calls `keep(path)` before it touches a path; on any failure
 * every kept path gets its old bytes (or absence) and its old index entry back, so earlier staging survives.
 * `change` returns what to commit; `committed` is false when there was nothing to commit.
 */
async function atomically(dir: string, commits: boolean, change: (keep: (path: string) => Promise<void>) => Promise<Commit | undefined>): Promise<boolean> {
  const root = await repoRoot(dir);
  if (root && commits && (await inMergeState(root))) throw new Error("Finish the merge, cherry-pick or revert first");
  const undo: (() => Promise<unknown>)[] = [];
  const keep = async (path: string) => {
    const before = (await exists(path)) ? await readFile(path) : undefined;
    if (root) undo.push(await indexEntry(root, path));
    undo.push(() => (before === undefined ? rm(path, { force: true }) : writeFile(path, before)));
  };
  try {
    const commit = await change(keep);
    if (!root || !commit?.paths.length) return false;
    for (const p of commit.paths) if (await exists(p)) await gitAdd(root, p);
    if (!(await hasStagedChanges(root, ...commit.paths))) return false;
    const head = await headSha(root);
    try {
      await gitCommitPaths(root, commit.message, ...commit.paths);
    } catch (e) {
      if ((await headSha(root)) === head) throw e; // the commit exists: undoing the files would contradict it
    }
    return true;
  } catch (e) {
    const failed: string[] = [];
    for (const step of undo.reverse()) await step().catch((u: Error) => failed.push(u.message));
    if (failed.length) throw new Error(`${(e as Error).message}. Some files could not be put back, check git status: ${failed.join("; ")}`);
    throw e;
  }
}

/** Write one sprint file and commit it. */
async function saveSprint(dir: string, path: string, text: string, action: string, opts: SprintOpOptions): Promise<SprintResult> {
  const created = !(await exists(path));
  if (!created) await assertRegularFile(path, dir);
  const root = await sprintCommitRoot(dir, path, opts);
  const committed = await atomically(dir, !!root, async (keep) => {
    await mkdir(dirname(path), { recursive: true });
    await keep(path);
    await writeFile(path, text, created ? { flag: "wx" } : {});
    return root ? { message: fillTemplate(SPRINT_MESSAGE, { id: basename(path, ".md"), action }), paths: [path] } : undefined;
  });
  return { sprint: parseSprint(path, text), committed };
}

export async function createSprint(dir: string, input: SprintInput = {}, opts: SprintOpOptions = {}): Promise<SprintResult> {
  const { config } = (await sprintBoard(dir)).sprints;
  await assertSprintsReadable(dir);
  const id = await nextSprintId(dir);
  const name = input.name === undefined ? `Sprint ${id.slice(1)}` : checkName(input.name);
  const goal = input.goal === undefined ? undefined : checkGoal(input.goal);
  const start = input.start === undefined ? undefined : checkDay(input.start, "Start");
  const end = input.end !== undefined ? checkDay(input.end, "End") : start && sprintEnd(start, config.lengthDays);
  checkOrder(start, end);
  const capacity = input.capacity === undefined ? undefined : checkAmount(input.capacity, "Capacity");
  return saveSprint(dir, join(dir, SPRINTS_DIR, `${id}.md`), newSprintText(id, name, { goal, start, end, capacity }), "create", opts);
}

export async function updateSprint(dir: string, id: string, patch: SprintPatch, opts: SprintOpOptions = {}): Promise<SprintResult> {
  const sprint = findSprint((await sprintBoard(dir)).sprints, id);
  if (sprint.state === "closed") throw new Error(`${id} is closed`);
  await assertRegularFile(sprint.path, dir);
  const raw = await readFile(sprint.path, "utf8");
  const bom = raw.startsWith("\uFEFF") ? "\uFEFF" : "";
  let text = patch.name === undefined ? raw : bom + editTaskText(raw.slice(bom.length), { title: checkName(patch.name) });
  const set = (field: string, value: string) => (text = editHeaderField(text, field, value));
  if (patch.goal !== undefined) set("Goal", patch.goal === null ? "" : checkGoal(patch.goal));
  if (patch.start !== undefined) set("Start", patch.start === null ? "" : checkDay(patch.start, "Start"));
  if (patch.end !== undefined) set("End", patch.end === null ? "" : checkDay(patch.end, "End"));
  if (patch.capacity !== undefined) set("Capacity", patch.capacity === null ? "" : checkAmount(patch.capacity, "Capacity"));
  const next = parseSprint(sprint.path, text);
  checkOrder(next.start, next.end);
  if (text === raw) return { sprint: next, committed: false };
  return saveSprint(dir, sprint.path, text, "edit", opts);
}

/** `planned` → `active`. Only one sprint is active at a time; empty dates are filled from today. */
export async function startSprint(dir: string, id: string, opts: SprintOpOptions = {}): Promise<SprintResult> {
  const { sprints } = await sprintBoard(dir);
  await assertSprintsReadable(dir); // a skipped file could be the active one
  const sprint = findSprint(sprints, id);
  if (sprint.state !== "planned") throw new Error(`${id} is ${sprint.state}`);
  if (sprints.active) throw new Error(`${sprints.active} is still active; complete it first`);
  const start = sprint.start ?? opts.today ?? localDate();
  const end = sprint.end ?? sprintEnd(start, sprints.config.lengthDays);
  checkOrder(start, end);
  await assertRegularFile(sprint.path, dir);
  let text = await readFile(sprint.path, "utf8");
  for (const [field, value] of [["State", "active"], ["Start", start], ["End", end]]) text = editHeaderField(text, field, value);
  return saveSprint(dir, sprint.path, text, "start", opts);
}

/**
 * Set or remove (`""`) the `Sprint` / `Estimate` header. Removing deletes every bullet line and frontmatter key of
 * that name, so no older value shows through.
 */
function setTaskHeader(content: string, name: "Sprint" | "Estimate", value: string): string {
  if (value) return editHeaderField(content, name, value);
  const lines = content.split("\n");
  const fm = parseFrontmatter(content)?.end ?? -1;
  const bullet = new RegExp(`^\\s*[-*]\\s+\\*\\*${name}:\\*\\*`, "i");
  const key = new RegExp(`^\\uFEFF?${name}\\s*:`, "i");
  const section = lines.findIndex((l, i) => i > fm && /^##\s/.test(l));
  const stop = section < 0 ? lines.length : section;
  const out: string[] = [];
  let dropping = false; // list items under a removed frontmatter key
  lines.forEach((line, i) => {
    if (i > 0 && i < fm) {
      if (dropping && /^\s*-\s/.test(line)) return;
      if (dropping && (!line.trim() || /^\s*#/.test(line))) return void out.push(line);
      dropping = key.test(line);
      if (dropping) return;
    } else if (i > fm && i < stop && bullet.test(line)) return;
    out.push(line);
  });
  const result = out.join("\n");
  if (parseHeader(result).fields[name.toLowerCase()]) throw new Error(`Cannot remove ${name} from the header; edit the file`);
  return result;
}

/** The board of a task, refusing any path that is not one of its tasks (a sprint file, a note, a made-up path). */
async function boardOfTask(task: Task): Promise<Board & { sprints: SprintData }> {
  const board = await sprintBoard(dirname(dirname(task.path)));
  if (!board.columns.some((c) => c.tasks.some((t) => t.path === task.path))) throw new Error(`Not a task on the board: ${task.path}`);
  return board;
}

async function writeTaskHeader(task: Task, name: "Sprint" | "Estimate", value: string, action: string, opts: SprintOpOptions) {
  await assertTaskFile(task.path);
  const raw = await readFile(task.path, "utf8");
  const text = setTaskHeader(raw, name, value);
  if (text === raw) return { path: task.path, changed: false, committed: false };
  const cwd = dirname(task.path);
  const commits = opts.commit !== false && !!(await repoRoot(cwd)) && (await isTracked(cwd, task.path));
  const committed = await atomically(cwd, commits, async (keep) => {
    await keep(task.path);
    await writeFile(task.path, text);
    return commits ? { message: fillTemplate(SPRINT_TASK_MESSAGE, { id: basename(task.path, ".md"), action }), paths: [task.path] } : undefined;
  });
  return { path: task.path, changed: true, committed };
}

/** Put a task into a sprint that is not closed, or with `null` back to the backlog. The file does not move. */
export async function setTaskSprint(task: Task, id: string | null, opts: SprintOpOptions = {}) {
  const { sprints } = await boardOfTask(task);
  if (id !== null && findSprint(sprints, id).state === "closed") throw new Error(`${id} is closed`);
  return writeTaskHeader(task, "Sprint", id ?? "", id ? `add to ${id}` : "remove from sprint", opts);
}

export async function setEstimate(task: Task, value: number | null, opts: SprintOpOptions = {}) {
  await boardOfTask(task);
  const text = value === null ? "" : checkAmount(value, "Estimate");
  return writeTaskHeader(task, "Estimate", text, text ? `estimate ${text}` : "clear estimate", opts);
}

// ---- Close ------------------------------------------------------------------------------------------------------

export type CloseAction = "backlog" | "next";

export interface CloseTask {
  /** Absolute path now. */
  path: string;
  /** Visible id (`T-0001`), else the file name. */
  id: string;
  title: string;
  column: string;
  estimate?: number;
}

export interface CloseItem extends CloseTask {
  action: CloseAction;
  /** Column folder after the close (may equal `column`). */
  to: string;
  claimedBy?: string;
}

export interface SprintClosePlan {
  sprint: string;
  /** Done tasks: never moved or edited. */
  done: CloseTask[];
  /** Unfinished tasks and what happens to each. */
  items: CloseItem[];
  resetStatus: string | null;
  /** Present when at least one task is carried over. `create` means the sprint file does not exist yet. */
  next?: { id: string; create: boolean };
  /** Reasons the close would be refused. */
  problems: string[];
  /** Things to show before confirming. */
  warnings: string[];
  /** Changes when anything above would change. */
  planHash: string;
}

/**
 * What closing the active sprint would do. Reads nothing and writes nothing. `actions` is keyed by task path
 * (default: `sprint.unfinished`); `resetStatus` overrides the config for carried-over tasks (`null` keeps statuses).
 * `nextId` is the id to create when no later sprint is planned (default: one above the highest in the list).
 */
export function planSprintClose(
  board: Board,
  id: string,
  actions: Record<string, CloseAction> = {},
  resetStatus?: string | null,
  nextId?: string,
): SprintClosePlan {
  const data = board.sprints;
  if (!data) throw new Error("Sprints are off");
  const sprint = findSprint(data, id);
  if (sprint.state !== "active" || data.active !== id) throw new Error(`Only the active sprint can be completed; ${id} is ${sprint.state}`);
  const { config } = data;
  if (!config.doneColumns.length) throw new Error("No done status exists; set sprint.doneColumns in gitask.json");

  const columns = board.columns.map((c) => c.id);
  const reset = resetStatus === undefined ? config.resetStatus : resetStatus;
  if (reset !== null && (!columns.includes(reset) || config.doneColumns.includes(reset))) throw new Error(`Not a status to reset to: ${reset}`);
  const backlog = board.columns.find((c) => c.label === "backlog")?.id;

  const members = board.columns.flatMap((c) => c.tasks).filter((t) => t.sprint === id);
  const brief = (t: Task): CloseTask => ({
    path: t.path,
    id: t.displayId ?? t.id,
    title: t.title,
    column: t.column,
    ...(t.estimate !== undefined ? { estimate: t.estimate } : {}),
  });
  const isDone = (t: Task) => config.doneColumns.includes(t.column);
  const unfinished = members.filter((t) => !isDone(t));
  for (const [path, action] of Object.entries(actions)) {
    if (action !== "backlog" && action !== "next") throw new Error(`Unknown action: ${String(action)}`);
    if (!unfinished.some((t) => t.path === path)) throw new Error(`Not an unfinished task of ${id}: ${path}`);
  }

  const problems: string[] = [];
  const items = unfinished.map((t): CloseItem => {
    const action = Object.hasOwn(actions, t.path) ? actions[t.path] : config.unfinished;
    let to = action === "next" ? (reset ?? t.column) : backlog;
    if (to === undefined) {
      problems.push("There is no backlog status folder");
      to = t.column;
    }
    return { ...brief(t), action, to, ...(t.claimedBy ? { claimedBy: t.claimedBy } : {}) };
  });

  const fold = (name: string) => name.normalize("NFC").toLowerCase(); // macOS and Windows disks treat these as one file
  const taken = new Set(board.columns.flatMap((c) => c.tasks.map((t) => fold(`${c.id}/${basename(t.path)}`))));
  for (const item of items) {
    if (item.to === item.column) continue;
    const target = `${item.to}/${basename(item.path)}`;
    if (taken.has(fold(target))) problems.push(`${target} already exists`);
    taken.add(fold(target));
  }

  let next: SprintClosePlan["next"];
  if (items.some((i) => i.action === "next")) {
    const number = (s: string) => Number(s.slice(1));
    const planned = data.list.find((s) => s.state === "planned" && number(s.id) > number(id));
    next = planned
      ? { id: planned.id, create: false }
      : { id: nextId ?? `S${Math.max(...data.list.map((s) => number(s.id))) + 1}`, create: true };
  }

  const warnings = items.filter((i) => i.claimedBy).map((i) => `${i.id} is claimed by ${i.claimedBy}`);
  if (next?.create) warnings.push(`${next.id} will be created`);

  const plan = { sprint: id, done: members.filter(isDone).map(brief), items, resetStatus: reset, ...(next ? { next } : {}), problems: [...new Set(problems)], warnings };
  const planHash = createHash("sha256").update(JSON.stringify([plan, config])).digest("hex").slice(0, 16);
  return { ...plan, planHash };
}

function summaryText(plan: SprintClosePlan, unit: string): string {
  const points = (list: CloseTask[]) => (unit ? ` · ${Math.round(list.reduce((n, t) => n + (t.estimate ?? 0), 0) * 100) / 100} ${unit}` : "");
  const all = [...plan.done, ...plan.items];
  const ids = (action: CloseAction) => plan.items.filter((i) => i.action === action).map((i) => i.id).join(", ") || "none";
  return (
    `- Committed: ${all.length} tasks${points(all)} · Done: ${plan.done.length}${points(plan.done)}\n` +
    `- To backlog: ${ids("backlog")}` + (plan.next ? ` · To ${plan.next.id}: ${ids("next")}` : "") + "\n"
  );
}

/** Replace the body of `## Summary`, or add the section at the end. Headings inside code fences do not count. */
function writeSummary(content: string, body: string): string {
  const eol = content.includes("\r\n") ? "\r\n" : "\n";
  const lines = content.split(/\r?\n/);
  let fence = "";
  const headings = lines.map((l) => {
    const f = /^\s*(```|~~~)/.exec(l)?.[1];
    if (f) fence = !fence ? f : f === fence ? "" : fence;
    return !fence && /^##\s/.test(l);
  });
  const at = lines.findIndex((l, i) => headings[i] && /^##\s+Summary\s*$/i.test(l));
  const added = body.trimEnd().split("\n");
  if (at < 0) return [content.replace(/(\r?\n)*$/, ""), "", "## Summary", ...added, ""].join(eol);
  const after = lines.findIndex((_l, i) => i > at && headings[i]);
  const rest = after < 0 ? [""] : ["", ...lines.slice(after)];
  return [...lines.slice(0, at + 1), ...added, ...rest].join(eol);
}

/** What a host sends to apply a close. A `SprintClosePlan` fits; so does just the chosen actions. */
export interface SprintCloseRequest {
  sprint: string;
  resetStatus?: string | null;
  items: { path: string; action: CloseAction }[];
}

export interface SprintCloseResult {
  sprint: string;
  done: number;
  toBacklog: number;
  toNext: number;
  next?: string;
  committed: boolean;
}

/**
 * Apply a plan from `planSprintClose`. Only the actions and the reset status are taken from `plan`: everything is
 * planned again from disk and refused when it no longer matches `planHash`. All checks run before the first write;
 * a later failure puts every file back. One commit, by pathspec.
 */
export async function applySprintClose(dir: string, plan: SprintCloseRequest, planHash: string, opts: SprintOpOptions = {}): Promise<SprintCloseResult> {
  const board = await sprintBoard(dir);
  await assertSprintsReadable(dir);
  const stale = "The board changed since the plan was made; plan again";
  let fresh: SprintClosePlan;
  try {
    const actions = Object.fromEntries(plan.items.map((i) => [i.path, i.action]));
    fresh = planSprintClose(board, plan.sprint, actions, plan.resetStatus, await nextSprintId(dir));
  } catch (e) {
    throw new Error(`${stale} (${(e as Error).message})`);
  }
  if (fresh.planHash !== planHash) throw new Error(stale);
  if (fresh.problems.length) throw new Error(fresh.problems.join("; "));

  const today = opts.today ?? localDate();
  const sprint = findSprint(board.sprints, fresh.sprint);
  const root = await repoRoot(dir);

  // Read and check everything first.
  const moves: { from: string; to: string; text: string; tracked: boolean }[] = [];
  for (const item of fresh.items) {
    await assertRegularFile(item.path, dir);
    const to = join(dir, item.to, basename(item.path));
    if (to !== item.path && (await exists(to))) throw new Error(`${relative(dir, to)} already exists`);
    let text = setTaskHeader(await readFile(item.path, "utf8"), "Sprint", item.action === "next" ? fresh.next!.id : "");
    if (to !== item.path) text = bumpUpdated(text, today);
    moves.push({ from: item.path, to, text, tracked: !!root && (await isTracked(dir, item.path)) });
  }
  await assertRegularFile(sprint.path, dir);
  const unit = { points: "pts", hours: "h", none: "" }[board.sprints.config.estimate];
  const sprintText = writeSummary(editHeaderField(await readFile(sprint.path, "utf8"), "State", "closed"), summaryText(fresh, unit));
  const nextPath = fresh.next?.create ? join(dir, SPRINTS_DIR, `${fresh.next.id}.md`) : undefined;
  const sprintRoot = await sprintCommitRoot(dir, sprint.path, opts);
  const commits = opts.commit !== false && !!root && (!!sprintRoot || moves.some((m) => m.tracked));
  // A move that was never committed: its old path must go into this commit too, or HEAD keeps the task twice.
  const gone = commits ? await stagedDeletions(root!, dir) : [];

  const toBacklog = fresh.items.filter((i) => i.action === "backlog").length;
  const toNext = fresh.items.length - toBacklog;
  const committed = await atomically(dir, commits, async (keep) => {
    const paths: string[] = [];
    for (const m of moves) {
      const moved = m.to !== m.from;
      await keep(m.from);
      if (moved) {
        if (await exists(m.to)) throw new Error(`${relative(dir, m.to)} already exists`); // checked again: never overwrite
        await keep(m.to);
        if (m.tracked) await gitMv(root!, m.from, m.to);
        else await rename(m.from, m.to);
      }
      await writeFile(m.to, m.text);
      if (!m.tracked) continue;
      if (moved && (await inHead(root!, m.from))) paths.push(m.from);
      paths.push(m.to, ...gone.filter((p) => basename(p) === basename(m.from)).map((p) => join(root!, p)));
    }
    if (nextPath) {
      await keep(nextPath);
      await writeFile(nextPath, newSprintText(fresh.next!.id, `Sprint ${fresh.next!.id.slice(1)}`, {}), { flag: "wx" });
      if (sprintRoot) paths.push(nextPath);
    }
    await keep(sprint.path);
    await writeFile(sprint.path, sprintText);
    if (sprintRoot) paths.push(sprint.path);

    if (!commits) return undefined;
    const parts = [`complete, ${fresh.done.length} done`];
    if (toBacklog) parts.push(`${toBacklog} to backlog`);
    if (toNext) parts.push(`${toNext} to ${fresh.next!.id}`);
    return { message: fillTemplate(SPRINT_MESSAGE, { id: fresh.sprint, action: parts.join(", ") }), paths: [...new Set(paths)] };
  });
  return { sprint: fresh.sprint, done: fresh.done.length, toBacklog, toNext, ...(fresh.next ? { next: fresh.next.id } : {}), committed };
}
