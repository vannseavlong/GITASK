// Pure rules for the `project` block (no node imports, so the browser bundle can use them too).
import type { ProjectLayout } from "./types.ts";

export const PROJECT_LAYOUT_DEFAULTS: ProjectLayout = { align: "left", size: "md", logoPosition: "left" };
export const PROJECT_ENUMS = {
  align: ["left", "center", "right"],
  size: ["sm", "md", "lg"],
  logoPosition: ["left", "top", "right", "hidden"],
} as const;
export const MAX_TITLE = 80;
export const MAX_SUBTITLE = 160;
/** Logos are shown small; a larger file is refused rather than shipped to every client. */
export const MAX_LOGO_BYTES = 1024 * 1024;
/** Extension allow-list. SVG is allowed because hosts must render it only through `<img>` (scripts do not run there). */
export const LOGO_TYPES: Readonly<Record<string, string>> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", svg: "image/svg+xml" };
/** Longest base64 text of a logo upload (4 characters per 3 bytes, with padding). */
export const MAX_LOGO_BASE64 = Math.ceil(MAX_LOGO_BYTES / 3) * 4;
/** Hex characters of the content hash in a generated logo name (`logo-<hash>.<ext>`). Files from before the change carry 12. */
export const LOGO_HASH_HEX = 16;
/** A name this code generates (current or earlier length). Only such a name may ever be deleted as an orphan. */
export const GENERATED_LOGO_RE = /^logo-([0-9a-f]{12}|[0-9a-f]{16})\.(?:png|jpg|webp|gif|svg)$/;
/** Largest request body that may carry a logo upload (base64 plus the JSON around it). */
export const LOGO_BODY_BYTES = MAX_LOGO_BASE64 + 16 * 1024;

// ---- Project cover ----------------------------------------------------------------------------------------------
/** Covers are raster images only: no SVG (it can carry markup) and no GIF (animated, large). */
export const COVER_TYPES: Readonly<Record<string, string>> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };
export const MAX_COVER_BYTES = MAX_LOGO_BYTES;
export const MAX_COVER_BASE64 = MAX_LOGO_BASE64;
/** Largest request body that may carry a cover upload. */
export const COVER_BODY_BYTES = LOGO_BODY_BYTES;
/** Hex characters of the content hash in a generated cover name; `GENERATED_COVER_RE` below must say the same number. */
export const COVER_HASH_HEX = 16;
export const COVER_POSITIONS = ["top", "center", "bottom"] as const;
export type CoverPosition = (typeof COVER_POSITIONS)[number];
/** A name this code generates (`cover-<16 hex of sha256>.<ext>`). Only such a name may ever be deleted as an orphan. */
export const GENERATED_COVER_RE = /^cover-([0-9a-f]{16})\.(?:png|jpg|webp)$/;

/** A cover as stored in `gitask.json` (`image.path` is relative to `Tasks/`). */
export type StoredCover = { type: "color"; value: string } | { type: "image"; path: string; position: CoverPosition };

/**
 * A cover in a `setCover` message. `image` with `name` and `data` uploads a file; `image` with only `position`
 * moves the cover that is already set. `color.value` is `#rrggbb`.
 */
export type CoverInput =
  | { type: "color"; value: string }
  | { type: "image"; name: string; data: string; position?: CoverPosition }
  | { type: "image"; position: CoverPosition };

const HEX6 = /^#[0-9a-fA-F]{6}$/;
const B64 = /^[A-Za-z0-9+/]+={0,2}$/;

/** Strict check of a `setCover` message body; `cover: null` removes the cover. Returns a clean copy or the reason. */
export function validateCoverMessage(raw: Record<string, unknown>): { ok: true; cover: CoverInput | null } | { ok: false; reason: string } {
  for (const k of Object.keys(raw)) if (k !== "type" && k !== "cover") return { ok: false, reason: `unknown field: ${k}` };
  const c = raw.cover;
  if (c === null) return { ok: true, cover: null };
  if (typeof c !== "object" || Array.isArray(c)) return { ok: false, reason: "cover must be null or an object" };
  const o = c as Record<string, unknown>;
  const allowed = (keys: string[]) => Object.keys(o).every((k) => keys.includes(k));
  if (o.type === "color") {
    if (!allowed(["type", "value"])) return { ok: false, reason: "unknown cover field" };
    if (typeof o.value !== "string" || !HEX6.test(o.value)) return { ok: false, reason: "cover colour must be #rrggbb" };
    return { ok: true, cover: { type: "color", value: o.value.toLowerCase() } };
  }
  if (o.type !== "image") return { ok: false, reason: "cover type must be color or image" };
  if (!allowed(["type", "name", "data", "position"])) return { ok: false, reason: "unknown cover field" };
  let position: CoverPosition | undefined;
  if (o.position !== undefined) {
    if (typeof o.position !== "string" || !(COVER_POSITIONS as readonly string[]).includes(o.position)) return { ok: false, reason: `cover position must be one of ${COVER_POSITIONS.join(", ")}` };
    position = o.position as CoverPosition;
  }
  if (o.name === undefined && o.data === undefined) {
    return position ? { ok: true, cover: { type: "image", position } } : { ok: false, reason: "cover image needs a file or a position" };
  }
  if (o.name === undefined || o.data === undefined) return { ok: false, reason: "cover image needs both a name and data" };
  if (typeof o.name !== "string" || o.name.length > 120 || UNSAFE_TEXT.test(o.name) || /[/\\:]/.test(o.name) || !Object.hasOwn(COVER_TYPES, extOf(o.name))) return { ok: false, reason: "cover must be a png, jpg or webp file" };
  if (typeof o.data !== "string" || o.data.length === 0 || o.data.length > MAX_COVER_BASE64 || o.data.length % 4 !== 0 || !B64.test(o.data)) return { ok: false, reason: `cover must be at most ${MAX_COVER_BYTES / 1024} KiB` };
  return { ok: true, cover: { type: "image", name: o.name, data: o.data, ...(position ? { position } : {}) } };
}

// Control characters, line breaks and bidi controls never belong in a one-line heading (ZWJ stays: emoji need it).
export const UNSAFE_TEXT = /[\p{Cc}\p{Zl}\p{Zp}؜​‎‏‪-‮⁠⁦-⁩﻿\u{e0000}-\u{e007f}]/u;
export const UNSAFE_TEXT_ALL = /[\p{Cc}\p{Zl}\p{Zp}؜​‎‏‪-‮⁠⁦-⁩﻿\u{e0000}-\u{e007f}]/gu;

/** Trimmed one-line text, or `undefined` when empty. `strict` throws instead of truncating or dropping. */
export function cleanText(v: unknown, max: number, label: string, strict: boolean): string | undefined {
  if (typeof v !== "string") {
    if (strict) throw new Error(`${label} must be text`);
    return undefined;
  }
  let t = v;
  if (UNSAFE_TEXT.test(t)) {
    if (strict) throw new Error(`${label} contains control characters`);
    t = t.replace(UNSAFE_TEXT_ALL, " ");
  }
  t = t.trim();
  if (!t) return undefined;
  const chars = [...t];
  if (chars.length > max) {
    if (strict) throw new Error(`${label} is longer than ${max} characters`);
    t = chars.slice(0, max).join("");
  }
  return t;
}

/** A logo upload: the name is only checked for its extension; the stored name is generated by the host. */
export interface LogoUpload {
  name: string;
  /** Standard base64 of the file bytes. */
  data: string;
}

/** The fields of a `setProject` message. `undefined` leaves a field, `null` clears it. `logo: null` removes the logo. */
export interface ProjectFields {
  title?: string | null;
  subtitle?: string | null;
  layout?: Partial<ProjectLayout>;
  logo?: LogoUpload | null;
}

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

/** Extension of a file name in lower case, or "". */
export const extOf = (name: string): string => (name.lastIndexOf(".") > 0 ? name.slice(name.lastIndexOf(".") + 1).toLowerCase() : "");

/** Strict check of a `setProject` message body; returns a clean copy (unknown fields refused) or the reason. */
export function validateProjectFields(raw: Record<string, unknown>): { ok: true; fields: ProjectFields } | { ok: false; reason: string } {
  for (const k of Object.keys(raw)) if (!["type", "title", "subtitle", "layout", "logo"].includes(k)) return { ok: false, reason: `unknown field: ${k}` };
  const fields: ProjectFields = {};
  try {
    for (const [k, max] of [["title", MAX_TITLE], ["subtitle", MAX_SUBTITLE]] as const) {
      const v = raw[k];
      if (v === undefined) continue;
      fields[k] = v === null ? null : (cleanText(v, max, k, true) ?? null);
    }
  } catch (e) {
    return { ok: false, reason: (e as Error).message };
  }
  if (raw.layout !== undefined) {
    const l = raw.layout;
    if (typeof l !== "object" || l === null || Array.isArray(l)) return { ok: false, reason: "layout must be an object" };
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(l)) {
      if (v === undefined) continue;
      if (Object.hasOwn(PROJECT_ENUMS, k)) {
        const allowed = PROJECT_ENUMS[k as keyof typeof PROJECT_ENUMS] as readonly string[];
        if (typeof v !== "string" || !allowed.includes(v)) return { ok: false, reason: `layout.${k} must be one of ${allowed.join(", ")}` };
      } else return { ok: false, reason: `unknown layout field: ${k}` };
      out[k] = v;
    }
    fields.layout = out as Partial<ProjectLayout>;
  }
  if (raw.logo !== undefined) {
    const g = raw.logo;
    if (g === null) fields.logo = null;
    else {
      if (typeof g !== "object" || Array.isArray(g)) return { ok: false, reason: "logo must be null or an upload" };
      const u = g as Record<string, unknown>;
      if (Object.keys(u).some((k) => k !== "name" && k !== "data")) return { ok: false, reason: "unknown logo field" };
      if (typeof u.name !== "string" || u.name.length > 120 || UNSAFE_TEXT.test(u.name) || /[/\\:]/.test(u.name) || !Object.hasOwn(LOGO_TYPES, extOf(u.name))) return { ok: false, reason: "logo must be a png, jpg, webp, gif or svg file" };
      if (typeof u.data !== "string" || u.data.length === 0 || u.data.length > MAX_LOGO_BASE64 || u.data.length % 4 !== 0 || !BASE64.test(u.data)) return { ok: false, reason: `logo must be at most ${MAX_LOGO_BYTES / 1024} KiB` };
      fields.logo = { name: u.name, data: u.data };
    }
  }
  if (!Object.keys(fields).length) return { ok: false, reason: "nothing to change" };
  return { ok: true, fields };
}
