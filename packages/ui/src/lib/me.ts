// Which person "me" is on Home and in the sidebar: a stored choice, else each repo's git user (empty here).
const ME_KEY = "gitask.me";
/** The Select component cannot hold an empty value, so "Auto" travels as this. */
export const AUTO = "__auto";

export const readMe = (): string => { try { return localStorage.getItem(ME_KEY) ?? ""; } catch { return ""; } };
export function writeMe(v: string): void { try { if (v) localStorage.setItem(ME_KEY, v); else localStorage.removeItem(ME_KEY); } catch { /* storage blocked */ } }

const SIDE_KEY = "gitask.sidebar";
/** Saved sidebar state; with none saved a narrow window starts collapsed. */
export function readCollapsed(narrow: boolean): boolean { try { const v = localStorage.getItem(SIDE_KEY); return v === null ? narrow : v === "collapsed"; } catch { return narrow; } }
export function writeCollapsed(c: boolean): void { try { localStorage.setItem(SIDE_KEY, c ? "collapsed" : "expanded"); } catch { /* storage blocked */ } }
