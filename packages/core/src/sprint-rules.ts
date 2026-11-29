// Pure sprint constants and checks, shared by the reader, the writer, the message validator and the UI (no I/O).
import type { SprintConfig } from "./types.ts";

export const MAX_SPRINT_NAME = 80;
export const MAX_SPRINT_GOAL = 200;
export const MAX_AMOUNT = 999999.99;
export const SPRINT_DEFAULTS: Readonly<SprintConfig> = {
  lengthDays: 14,
  estimate: "points",
  doneColumns: ["5-done", "6-deploy"],
  unfinished: "backlog",
  resetStatus: "2-todo",
};

/** A number >= 0, below a million, with at most 2 decimals (estimate, capacity). */
export const isAmount = (v: unknown): v is number => typeof v === "number" && /^\d{1,6}(\.\d{1,2})?$/.test(String(v));
