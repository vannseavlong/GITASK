// Reading sprints: the `sprint` block of gitask.json and the `_sprints/S<n>.md` files. Nothing here writes.
import { lstat, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { CONFIG_FILE } from "./config.ts";
import { parseAmount, parseDue, parseHeader, SPRINT_ID } from "./parse.ts";
import { cleanText } from "./project-rules.ts";
import { assertRegularFile, MAX_TASK_BYTES } from "./taskfile.ts";
import type { Sprint, SprintConfig, SprintData, SprintState } from "./types.ts";

/** Folder inside Tasks/ that holds the sprint files; the `_` keeps it from being a column. */
export const SPRINTS_DIR = "_sprints";
export const MAX_SPRINT_NAME = 80;
export const MAX_SPRINT_GOAL = 200;
export const SPRINT_DEFAULTS: Readonly<SprintConfig> = {
  lengthDays: 14,
  estimate: "points",
  doneColumns: ["5-done", "6-deploy"],
  unfinished: "backlog",
  resetStatus: "2-todo",
};

const ESTIMATES: readonly string[] = ["points", "hours", "none"];
const STATES: readonly string[] = ["planned", "active", "closed"];

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * Parse the `sprint` block. `undefined` (sprints off) without a block that is an object. Each key is checked alone and
 * falls back to its default. `columns` are the existing column folders: unknown names are never returned. Never throws.
 */
export function parseSprintConfig(text: string, columns: readonly string[]): SprintConfig | undefined {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return undefined;
  }
  const raw = isRecord(json) ? json.sprint : undefined;
  if (!isRecord(raw)) return undefined;
  const exists = (v: unknown): v is string => typeof v === "string" && columns.includes(v);

  const { lengthDays: days, estimate, doneColumns: done, unfinished, resetStatus: reset } = raw;
  const listed = Array.isArray(done) ? [...new Set(done.filter(exists))] : [];
  const doneColumns = listed.length ? listed : SPRINT_DEFAULTS.doneColumns.filter(exists);
  // Unfinished work must never be carried into a done column.
  const open = (v: unknown): v is string => exists(v) && !doneColumns.includes(v);
  const fallbackReset = open(SPRINT_DEFAULTS.resetStatus) ? SPRINT_DEFAULTS.resetStatus : null;
  return {
    lengthDays: typeof days === "number" && Number.isInteger(days) && days >= 1 && days <= 60 ? days : SPRINT_DEFAULTS.lengthDays,
    estimate: typeof estimate === "string" && ESTIMATES.includes(estimate) ? (estimate as SprintConfig["estimate"]) : SPRINT_DEFAULTS.estimate,
    doneColumns,
    unfinished: unfinished === "next" ? "next" : SPRINT_DEFAULTS.unfinished,
    resetStatus: reset === null ? null : open(reset) ? reset : fallbackReset,
  };
}

/** `parseSprintConfig` of `<dir>/gitask.json`; `undefined` when the file is missing, a symlink or malformed. */
export async function readSprintConfig(dir: string, columns: readonly string[]): Promise<SprintConfig | undefined> {
  try {
    const file = join(dir, CONFIG_FILE);
    await assertRegularFile(file, dir);
    return parseSprintConfig(await readFile(file, "utf8"), columns);
  } catch {
    return undefined;
  }
}

/** Parse one sprint file. A bad value is dropped (name and state have defaults); never throws. */
export function parseSprint(path: string, content: string): Sprint {
  const id = path.replace(/^.*[\\/]/, "").replace(/\.md$/, "");
  const { title, fields } = parseHeader(content);
  const state = fields["state"]?.toLowerCase() ?? "";
  const start = parseDue(fields["start"]);
  const end = parseDue(fields["end"]);
  const goal = cleanText(fields["goal"], MAX_SPRINT_GOAL, "goal", false);
  const capacity = parseAmount(fields["capacity"]);
  return {
    id,
    name: cleanText(title, MAX_SPRINT_NAME, "name", false) ?? `Sprint ${id.slice(1)}`,
    path,
    state: STATES.includes(state) ? (state as SprintState) : "planned",
    ...(start ? { start } : {}),
    ...(end ? { end } : {}),
    ...(goal ? { goal } : {}),
    ...(capacity !== undefined ? { capacity } : {}),
  };
}

/**
 * Sprints of `<dir>/_sprints/S<n>.md`, by number. Same guard as tasks: regular files inside Tasks/ only, and a
 * symlinked `_sprints` folder is not followed. What looks like a sprint but is not read is named in `skipped`
 * (relative to `dir`), so a writer never treats its id as free. Never throws.
 */
export async function readSprints(dir: string): Promise<{ list: Sprint[]; skipped: string[] }> {
  const folder = join(dir, SPRINTS_DIR);
  let names: string[];
  try {
    if (!(await lstat(folder)).isDirectory()) return { list: [], skipped: [SPRINTS_DIR] };
    names = (await readdir(folder)).filter((f) => f.endsWith(".md") && SPRINT_ID.test(f.slice(0, -3)));
  } catch (e) {
    return { list: [], skipped: (e as NodeJS.ErrnoException).code === "ENOENT" ? [] : [SPRINTS_DIR] };
  }
  names.sort((a, b) => Number(a.slice(1, -3)) - Number(b.slice(1, -3)));
  const read = await Promise.all(
    names.map(async (f) => {
      const path = join(folder, f);
      try {
        const st = await assertRegularFile(path, dir);
        if (!st || st.size > MAX_TASK_BYTES) return `${SPRINTS_DIR}/${f}`;
        return parseSprint(path, await readFile(path, "utf8"));
      } catch {
        return `${SPRINTS_DIR}/${f}`;
      }
    }),
  );
  return { list: read.filter((s) => typeof s !== "string"), skipped: read.filter((s) => typeof s === "string") };
}

/** `Board.sprints`: `undefined` when sprints are off, and then `_sprints` is not read at all. */
export async function readSprintData(dir: string, columns: readonly string[]): Promise<SprintData | undefined> {
  const config = await readSprintConfig(dir, columns);
  if (!config) return undefined;
  const { list, skipped } = await readSprints(dir);
  const [active, ...extra] = list.filter((s) => s.state === "active");
  const warnings: string[] = [];
  if (extra.length) warnings.push(`More than one sprint is active (${[active, ...extra].map((s) => s.id).join(", ")}); using ${active.id}.`);
  if (skipped.length) warnings.push(`Not read (not a regular file, or too large): ${skipped.join(", ")}.`);
  if (!config.doneColumns.length) warnings.push("No done status exists; set sprint.doneColumns in gitask.json.");
  return { config, list, ...(active ? { active: active.id } : {}), ...(warnings.length ? { warnings } : {}) };
}
