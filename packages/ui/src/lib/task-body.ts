// Turns a task file body into what the detail panel shows: the bullet list the header already shows is dropped, the rest is
// kept as Details, and the sections become cards. No React here, so it is tested on its own.
//
// Sub-task checkboxes bind to the line they have in the FILE, so every kept line remembers its file line (`src`); a line made
// here (a gate that was written inline after another one) has `src: 0` and is shown read-only.

export interface BodyLine { text: string; /** 1-based line in the file, 0 = made up here. */ src: number }
export type SectionKind = "goal" | "gates" | "done" | "other";
export interface BodySection { title: string; kind: SectionKind; lines: BodyLine[]; done: number; total: number }
export interface TidyBody { /** Bullet lines the header does not show (Repo, Worktree, Docs, Touches, Tier signals ...). */ details: BodyLine[]; sections: BodySection[] }

/** Default for the bullets the detail header shows. The panel passes the keys it really rendered (see `tidyBody`). */
export const HEADER_KEYS: readonly string[] = ["id", "owner", "claimed by", "started / updated", "due", "depends on", "sprint", "estimate"];
const META = /^\s*[-*]\s+\*\*(.+?):\*\*\s*(.*)$/;
const H1 = /^#\s+\S/;
const H2 = /^##\s+(.*?)(?:\s+#+)?\s*$/; // a closing run of # needs a space before it, so "C#" stays
const FENCE = /^\s*(`{3,}|~{3,})/;
const CONTINUES = /^(\s{2,}|\t)\S/; // an indented line continues the bullet above it
const CHECK_ITEM = /^(\s*)[-*]\s+\[[ xX]\]\s/;
const CHECK_SPLIT = /\s+(?=[-*]\s+\[[ xX]\]\s)/;

const kindOf = (title: string): SectionKind => (/^gates\b/i.test(title) ? "gates" : /^done when\b/i.test(title) ? "done" : /^goal\b/i.test(title) ? "goal" : "other");
/** "Gates (copy the rows your tier needs; ...)" is template guidance: only the name is shown. */
const cleanTitle = (t: string): string => t.replace(/\s*\(.*$/, "").trim() || t;

/** `- [ ] G1 scope  - [ ] G2 static` on one line becomes one item per check; the first keeps the file line. */
export function splitInlineChecks(line: BodyLine): BodyLine[] {
  const m = CHECK_ITEM.exec(line.text);
  if (!m) return [line];
  const parts = line.text.slice(m[1].length).split(CHECK_SPLIT).map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2) return [line];
  return parts.map((p, i) => ({ text: `${m[1]}${p}`, src: i === 0 ? line.src : 0 }));
}

const isBlank = (l: BodyLine): boolean => l.text.trim() === "";
function trimBlank(lines: BodyLine[]): BodyLine[] {
  let a = 0, b = lines.length;
  while (a < b && isBlank(lines[a])) a++;
  while (b > a && isBlank(lines[b - 1])) b--;
  return lines.slice(a, b);
}

/**
 * `shown` is the set of lower-case bullet keys the header displays with a value. A bullet is dropped only when the header
 * shows it, so a value the header leaves out (no sprints on, no estimate unit, an empty field) stays readable in Details.
 */
export function tidyBody(text: string, shown: readonly string[] = HEADER_KEYS): TidyBody {
  const hidden = new Set(shown);
  let last: "details" | "dropped" | null = null; // where the last preamble bullet went, for its indented lines
  const details: BodyLine[] = [];
  const raw: { title: string; lines: BodyLine[] }[] = [];
  let cur: { title: string; lines: BodyLine[] } | null = null; // null = before the first "##"
  let fence = "";
  text.split(/\r?\n/).forEach((t, i) => {
    const line: BodyLine = { text: t, src: i + 1 };
    const fm = FENCE.exec(t);
    if (fence) { if (fm && fm[1][0] === fence[0] && fm[1].length >= fence.length) fence = ""; (cur ?? (cur = { title: "", lines: [] })).lines.push(line); if (!raw.includes(cur)) raw.push(cur); return; }
    if (fm) { fence = fm[1]; (cur ?? (cur = { title: "", lines: [] })).lines.push(line); if (!raw.includes(cur)) raw.push(cur); return; }
    const h = H2.exec(t);
    if (h) { cur = { title: h[1], lines: [] }; raw.push(cur); return; }
    if (!cur) { // preamble: the "# Title" line and the "- **Key:** value" bullets
      if (H1.test(t) || t.trim() === "") { if (t.trim() === "") last = null; return; }
      const m = META.exec(t);
      if (m) { if (hidden.has(m[1].trim().toLowerCase())) last = "dropped"; else { details.push(line); last = "details"; } return; }
      if (last && CONTINUES.test(t)) { if (last === "details") details.push(line); return; }
      last = null;
      cur = { title: "", lines: [line] }; raw.push(cur); return;
    }
    cur.lines.push(line);
  });
  const sections: BodySection[] = [];
  for (const r of raw) {
    const kind = kindOf(r.title);
    let lines = trimBlank(r.lines);
    if (kind === "gates" || kind === "done") lines = lines.flatMap(splitInlineChecks);
    if (lines.length === 0) continue;
    const checks = lines.filter((l) => CHECK_ITEM.test(l.text));
    sections.push({ title: cleanTitle(r.title), kind, lines, total: checks.length, done: checks.filter((l) => /\[[xX]\]/.test(l.text.slice(0, l.text.indexOf("]") + 1))).length });
  }
  return { details: trimBlank(details), sections };
}
