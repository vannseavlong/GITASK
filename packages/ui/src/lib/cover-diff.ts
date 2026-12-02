// What the cover section of "Customize header" sends. Pure (no DOM), tested in packages/vscode/test.
import type { CoverInput, CoverPosition } from "../../../core/src/project-rules.ts";
import { COVER_POSITIONS, COVER_TYPES, MAX_COVER_BYTES } from "../../../core/src/project-rules.ts";
import type { ProjectCover } from "../../../core/src/types.ts";

export { COVER_POSITIONS };
export type { CoverPosition };

export const HEX6 = /^#[0-9a-fA-F]{6}$/;

/** The cover as the user is editing it. An image without `upload` is the saved image (only its position can change). */
export type CoverDraft =
  | { kind: "none" }
  | { kind: "color"; value: string }
  | { kind: "image"; upload?: { name: string; data: string }; position: CoverPosition };

export interface CoverPlan {
  /** A change to `Tasks/gitask.json` (`cover: null` removes the cover). Absent: nothing to send. */
  repo?: { cover: CoverInput | null };
  /** A change to the colour kept on this machine only (multi-project mode). */
  local?: { set: string } | { clear: true };
}

/**
 * What to save so that the cover ends up as `draft`. `saved` is the repo's cover, `localCur` the colour kept on this machine.
 * A colour with `useLocal` only touches the local colour. Anything else clears a local colour (it would hide the new cover)
 * and changes the repo's cover only when it differs from what is saved.
 */
export function planCover(saved: ProjectCover | undefined, localCur: string | undefined, draft: CoverDraft, useLocal: boolean): CoverPlan {
  if (draft.kind === "color" && useLocal && HEX6.test(draft.value)) {
    const v = draft.value.toLowerCase();
    return localCur?.toLowerCase() === v ? {} : { local: { set: v } };
  }
  const plan: CoverPlan = {};
  if (localCur) plan.local = { clear: true };
  if (draft.kind === "none") {
    if (saved) plan.repo = { cover: null };
  } else if (draft.kind === "color") {
    const v = draft.value.toLowerCase();
    if (HEX6.test(v) && !(saved?.type === "color" && saved.value === v)) plan.repo = { cover: { type: "color", value: v } };
  } else if (draft.upload) {
    plan.repo = { cover: { type: "image", name: draft.upload.name, data: draft.upload.data, position: draft.position } };
  } else if (saved?.type === "image" && saved.position !== draft.position) {
    plan.repo = { cover: { type: "image", position: draft.position } };
  }
  return plan;
}

export const hasCoverPlan = (p: CoverPlan): boolean => !!p.repo || !!p.local;

/** Why a picked file cannot be a cover, or `undefined`. The host checks the content again. */
export function coverFileProblem(name: string, size: number): string | undefined {
  const dot = name.lastIndexOf(".");
  if (dot <= 0 || !Object.hasOwn(COVER_TYPES, name.slice(dot + 1).toLowerCase())) return "Choose a png, jpg or webp image (SVG and GIF are not allowed).";
  if (size === 0) return "That file is empty.";
  if (size > MAX_COVER_BYTES) return `The cover must be at most ${MAX_COVER_BYTES / 1024 / 1024} MiB.`;
  return undefined;
}

/** `#rrggbb` typed by the user, with or without the `#`, lower-cased; `undefined` when it is not a colour. */
export function normalizeHex(text: string): string | undefined {
  const t = text.trim().replace(/^#?/, "#");
  return HEX6.test(t) ? t.toLowerCase() : undefined;
}

/** The host's answer to `setCover`, checked before the dialog trusts it (anything else is ignored). */
export function coverSavedReply(m: unknown): { ok: true } | { ok: false; error: string } | undefined {
  if (!m || typeof m !== "object") return undefined;
  const r = m as { type?: unknown; ok?: unknown; error?: unknown };
  if (r.type !== "coverSaved" || typeof r.ok !== "boolean") return undefined;
  if (r.ok) return { ok: true };
  return { ok: false, error: typeof r.error === "string" && r.error ? r.error.slice(0, 300) : "Could not save the cover." };
}
