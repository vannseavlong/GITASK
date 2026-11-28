// `gitask sprint ...`, `gitask estimate` and `board --sprint`. Every write is core's; this only parses and prints.
import { applySprintClose, createSprint, parseAmount, planSprintClose, readSprints, setEstimate, setTaskSprint, startSprint } from "gitask-core";
import type { Board, CloseAction, SprintClosePlan, SprintData, Task } from "gitask-core";
import type { Parsed } from "./commands.ts";

type Find = (b: Board, id: string) => Task;

const USAGE = "usage: gitask sprint list|new|start|add|remove|complete ...";

function sprintsOf(board: Board): SprintData {
  if (!board.sprints) throw new Error('Sprints are off: add {"sprint": {}} to Tasks/gitask.json');
  return board.sprints;
}

/** A mistyped switch must never be ignored here: `--dry-ran --yes` would otherwise apply the close. */
function onlyFlags(p: Parsed, ...allowed: string[]): void {
  const bad = p.flags.find((f) => !["dir", "no-commit", ...allowed].includes(f));
  if (bad) throw new Error(`Unknown option --${bad}`);
  const twice = allowed.find((f) => f !== "field" && p.all(f).length > 1);
  if (twice) throw new Error(`Give --${twice} once`);
}

/** Task files can come from anyone: no control characters reach the terminal, so a title cannot rewrite the plan. */
const safe = (text: string) => text.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, " ");

function exactly(p: Parsed, count: number, usage: string): void {
  if (p.positional.length > count) throw new Error(`${usage}\nUnexpected: ${p.positional.slice(count).join(" ")}`);
}

function amount(name: string, text: string): number {
  const n = parseAmount(text);
  if (n === undefined) throw new Error(`Invalid ${name} "${text}": use a number from 0 with at most 2 decimals`);
  return n;
}

/** The tasks of one sprint, the backlog (no sprint, not done), or the active sprint. */
export function boardForSprint(board: Board, p: Parsed): Board {
  onlyFlags(p, "field", "sprint"); // `--sprint=S1` or a typo would otherwise print the whole board
  if (p.all("sprint").length > 1) throw new Error("Give --sprint once");
  const want = p.value("sprint");
  if (want === undefined) return board;
  const data = sprintsOf(board);
  const id = want === "active" ? data.active : want;
  if (want === "active" && !id) throw new Error("No sprint is active");
  if (want !== "backlog" && !data.list.some((s) => s.id === id)) throw new Error(`No sprint ${want}`);
  const done = data.config.doneColumns;
  const keep = (t: Task) => (want === "backlog" ? !t.sprint && !done.includes(t.column) : t.sprint === id);
  return { ...board, columns: board.columns.map((c) => ({ ...c, tasks: c.tasks.filter(keep) })) };
}

function list(board: Board, json: boolean): void {
  const data = sprintsOf(board);
  const unit = { points: "pts", hours: "h", none: "" }[data.config.estimate];
  const tasks = board.columns.flatMap((c) => c.tasks);
  const sum = (l: Task[]) => Math.round(l.reduce((n, t) => n + (t.estimate ?? 0), 0) * 100) / 100;
  const rows = data.list.map((s) => {
    const all = tasks.filter((t) => t.sprint === s.id);
    const done = all.filter((t) => data.config.doneColumns.includes(t.column));
    const { path: _path, ...sprint } = s;
    return { ...sprint, tasks: all.length, done: done.length, ...(unit ? { estimate: sum(all), doneEstimate: sum(done) } : {}) };
  });
  if (json) return console.log(JSON.stringify(rows, null, 2));
  if (!rows.length) return console.log("No sprints yet. Create one with: gitask sprint new");
  for (const r of rows) {
    const dates = r.start || r.end ? `  ${r.start ?? "?"} → ${r.end ?? "?"}` : "";
    const points = unit ? ` · ${r.doneEstimate}/${r.estimate} ${unit}` : "";
    console.log(`${r.id}  ${r.state.padEnd(7)}  ${r.name}${dates}  ${r.done}/${r.tasks} tasks${points}`);
  }
}

function printPlan(plan: SprintClosePlan): void {
  console.log(`Complete ${plan.sprint}: ${plan.done.length} done, ${plan.items.length} unfinished`);
  for (const i of plan.items) {
    const to = i.action === "next" ? plan.next!.id : "backlog";
    console.log(`  ${safe(i.id)}  ${safe(i.title)}\n      to ${to}  (${i.column}${i.to === i.column ? ", stays" : ` → ${i.to}`})`);
  }
  for (const w of plan.warnings) console.log(`warning: ${safe(w)}`);
  for (const x of plan.problems) console.log(`problem: ${safe(x)}`);
}

async function complete(dir: string, board: Board, p: Parsed): Promise<void> {
  onlyFlags(p, "unfinished", "keep-status", "dry-run", "yes");
  const usage = "usage: gitask sprint complete <id> [--unfinished backlog|next] [--keep-status] [--dry-run] --yes";
  const id = p.positional[2];
  if (!id) throw new Error(usage);
  exactly(p, 3, usage);
  const all = p.value("unfinished");
  if (all !== undefined && all !== "backlog" && all !== "next") throw new Error(`Invalid --unfinished "${all}": use backlog or next`);
  const reset = p.has("keep-status") ? null : undefined;
  let plan = planSprintClose(board, id, {}, reset);
  if (all) plan = planSprintClose(board, id, Object.fromEntries(plan.items.map((i) => [i.path, all as CloseAction])), reset);
  // The apply refuses these too: say so now, so a dry run never promises a close that cannot happen.
  const { skipped } = await readSprints(dir);
  if (skipped.length) plan = { ...plan, problems: [...plan.problems, `cannot read ${skipped.join(", ")}`] };
  printPlan(plan);
  if (plan.problems.length) throw new Error("Fix the problems above first. Nothing was changed.");
  if (p.has("dry-run")) return console.log("\nDry run: nothing was changed.");
  if (!p.has("yes")) throw new Error("Refusing to complete without --yes. Review the plan above, then add --yes.");
  const r = await applySprintClose(dir, plan, plan.planHash, { commit: !p.has("no-commit") });
  console.log(`\n${r.sprint} closed: ${r.done} done, ${r.toBacklog} to backlog, ${r.toNext} to ${r.next ?? "the next sprint"}${r.committed ? " (committed)" : ""}`);
}

export async function sprintCmd(dir: string, board: Board, p: Parsed, find: Find): Promise<void> {
  const [, sub, a, b] = p.positional;
  const data = sprintsOf(board);
  const commit = !p.has("no-commit");
  const done = (committed: boolean) => (committed ? " (committed)" : "");
  for (const w of data.warnings ?? []) console.error(`warning: ${w}`);

  switch (sub) {
    case "list":
      onlyFlags(p, "json");
      exactly(p, 2, "usage: gitask sprint list [--json]");
      return list(board, p.has("json"));
    case "new": {
      onlyFlags(p, "name", "goal", "start", "end", "capacity");
      exactly(p, 2, "usage: gitask sprint new [--name <text>] [--goal <text>] [--start <date>] [--end <date>] [--capacity <n>]");
      const capacity = p.value("capacity");
      const r = await createSprint(dir, {
        name: p.value("name"), goal: p.value("goal"), start: p.value("start"), end: p.value("end"),
        ...(capacity !== undefined ? { capacity: amount("--capacity", capacity) } : {}),
      }, { commit });
      return console.log(`created ${r.sprint.id}  ${r.sprint.name}${done(r.committed)}`);
    }
    case "start": {
      onlyFlags(p);
      if (!a) throw new Error("usage: gitask sprint start <id>");
      exactly(p, 3, "usage: gitask sprint start <id>");
      const r = await startSprint(dir, a, { commit });
      return console.log(`${r.sprint.id} started: ${r.sprint.start} → ${r.sprint.end}${done(r.committed)}`);
    }
    case "add": {
      onlyFlags(p);
      if (!a) throw new Error("usage: gitask sprint add <task> [sprint]");
      exactly(p, 4, "usage: gitask sprint add <task> [sprint]");
      const target = b !== undefined ? b : data.active ?? [...data.list].reverse().find((s) => s.state === "planned")?.id;
      if (target === undefined) throw new Error("No active or planned sprint. Create one with: gitask sprint new");
      const t = find(board, a);
      const r = await setTaskSprint(t, target, { commit });
      return console.log(`${t.id}: ${r.changed ? "added to" : "already in"} ${target}${done(r.committed)}`);
    }
    case "remove": {
      onlyFlags(p);
      if (!a) throw new Error("usage: gitask sprint remove <task>");
      exactly(p, 3, "usage: gitask sprint remove <task>");
      const t = find(board, a);
      const r = await setTaskSprint(t, null, { commit });
      return console.log(`${t.id}: ${r.changed ? "removed from its sprint" : "was not in a sprint"}${done(r.committed)}`);
    }
    case "complete":
      return complete(dir, board, p);
    default:
      throw new Error(USAGE);
  }
}

/** `gitask estimate <task> <n|none>`. */
export async function estimateCmd(board: Board, p: Parsed, find: Find): Promise<void> {
  onlyFlags(p);
  const [, tid, value] = p.positional;
  const usage = "usage: gitask estimate <task> <n|none>";
  if (!tid || value === undefined) throw new Error(usage);
  exactly(p, 3, usage);
  const n = value === "none" ? null : amount("estimate", value);
  const t = find(board, tid);
  const r = await setEstimate(t, n, { commit: !p.has("no-commit") });
  console.log(`${t.id}: estimate ${n ?? "(none)"}${r.committed ? " (committed)" : ""}`);
}
