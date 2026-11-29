import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

async function git(cwd: string, args: string[]): Promise<string> {
  // Literal pathspecs: a file named `a[12].md` or `Fix *.md` must match only itself.
  // A chatty commit hook must not turn a successful commit into an error.
  const { stdout } = await run("git", args, { cwd, maxBuffer: 64 * 1024 * 1024, env: { ...process.env, GIT_LITERAL_PATHSPECS: "1" } });
  return stdout.trim();
}

/** URL of the `origin` remote (read-only), or undefined when there is none or `cwd` is not in a repo. */
export async function originUrl(cwd: string): Promise<string | undefined> {
  try {
    return (await git(cwd, ["remote", "get-url", "origin"])) || undefined;
  } catch {
    return undefined;
  }
}

/** Repo root containing `cwd`, or undefined when not inside a git repo. */
export async function repoRoot(cwd: string): Promise<string | undefined> {
  try {
    return await git(cwd, ["rev-parse", "--show-toplevel"]);
  } catch {
    return undefined;
  }
}

export async function isTracked(cwd: string, file: string): Promise<boolean> {
  try {
    await git(cwd, ["ls-files", "--error-unmatch", "--", file]);
    return true;
  } catch {
    return false;
  }
}

/** True when `file` is in the last commit (a file only staged is tracked but not in HEAD). */
export async function inHead(cwd: string, file: string): Promise<boolean> {
  try {
    return (await git(cwd, ["ls-tree", "--name-only", "HEAD", "--", file])).length > 0;
  } catch {
    return false;
  }
}

export const gitMv = (cwd: string, from: string, to: string) => git(cwd, ["mv", "--", from, to]);
export const gitAdd = (cwd: string, ...paths: string[]) => git(cwd, ["add", "--", ...paths]);

/** Commit only the given paths. Never `git add -A`, so other staged or dirty files stay untouched. */
export const gitCommitPaths = (cwd: string, message: string, ...paths: string[]) =>
  git(cwd, ["commit", "-m", message, "--", ...paths]);

/** Take paths back out of the index (the working tree is not touched). */
export const gitUnstage = (cwd: string, ...paths: string[]) => git(cwd, ["reset", "-q", "--", ...paths]);
/** Remove a file from the index and the working tree, even with local edits (the caller has confirmed). */
export const gitRm = (cwd: string, file: string) => git(cwd, ["rm", "-q", "-f", "--", file]);

/** True when the file has uncommitted changes (modified, staged or untracked). */
export async function hasLocalChanges(cwd: string, file: string): Promise<boolean> {
  try {
    return (await git(cwd, ["status", "--porcelain", "--", file])).length > 0;
  } catch {
    return false;
  }
}

// ---- For writes that must be able to put everything back ----------------------------------------------------------

const ok = (cwd: string, args: string[]) => git(cwd, args).then(() => true, () => false);

/** A merge, cherry-pick or revert is open, or a path is unmerged: git refuses a partial commit then. */
export async function inMergeState(cwd: string): Promise<boolean> {
  for (const ref of ["MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD"]) if (await ok(cwd, ["rev-parse", "-q", "--verify", ref])) return true;
  return (await git(cwd, ["ls-files", "-u"])).length > 0;
}

/** check-ignore takes plain path names and rejects the literal-pathspec setting the other calls use. */
export const isIgnored = (cwd: string, file: string) =>
  run("git", ["check-ignore", "-q", "--no-index", "--", file], { cwd, env: { ...process.env, GIT_LITERAL_PATHSPECS: "0" } }).then(() => true, () => false);
export const headSha = (cwd: string) => git(cwd, ["rev-parse", "-q", "--verify", "HEAD"]).catch(() => "");
export const hasStagedChanges = async (cwd: string, ...paths: string[]) => (await git(cwd, ["diff", "--cached", "--name-only", "--", ...paths])).length > 0;

/** Paths (relative to the repo root) under `dir` whose removal is staged but not committed. */
export async function stagedDeletions(root: string, dir: string): Promise<string[]> {
  const out = await git(root, ["diff", "--cached", "--no-renames", "--diff-filter=D", "--name-only", "-z", "--", dir]).catch(() => "");
  return out.split("\0").filter(Boolean);
}

/** The exact index entry of one file, and a way to put it back. */
export async function indexEntry(root: string, file: string): Promise<() => Promise<unknown>> {
  const found = /^(\d+) ([0-9a-f]+) 0\t([^\0]+)/.exec(await git(root, ["ls-files", "-s", "-z", "--full-name", "--", file]));
  if (!found) return () => git(root, ["rm", "--cached", "-q", "-f", "--ignore-unmatch", "--", file]);
  return () => git(root, ["update-index", "--add", "--cacheinfo", `${found[1]},${found[2]},${found[3]}`]);
}

/** One commit that touched a file, as seen by `git log --follow`. */
export interface FileChange {
  hash: string;
  /** Committer date, `YYYY-MM-DD`. */
  date: string;
  /** `A`, `M`, `R`, ... (first letter of git's name-status). */
  status: string;
  /** Path before the commit (renames only). */
  from?: string;
  /** Path after the commit. */
  to: string;
}

/**
 * History of one file across renames, newest first (read-only). Paths are relative to the repo root.
 * An untracked file, a path outside a repo or any git error yields `[]`, never throws.
 */
export async function fileHistory(cwd: string, file: string): Promise<FileChange[]> {
  let out: string;
  try {
    out = await git(cwd, ["-c", "core.quotepath=false", "log", "--follow", "-M", "--name-status", "--format=%x01%H%x09%cs", "--", file]);
  } catch {
    return [];
  }
  const changes: FileChange[] = [];
  for (const chunk of out.split("\x01")) {
    const [head, ...rest] = chunk.split(/\r?\n/).filter((l) => l.trim());
    if (!head) continue;
    const [hash, date] = head.split("\t");
    const cols = rest[0]?.split("\t");
    if (!hash || !date || !cols || cols.length < 2) continue;
    const status = cols[0][0];
    changes.push(status === "R" || status === "C" ? { hash, date, status, from: cols[1], to: cols[2] ?? cols[1] } : { hash, date, status, to: cols[1] });
  }
  return changes;
}

/** Committer time (ISO 8601) of the newest commit touching `path`, or undefined (no commits, untracked, not a repo). Read-only. */
export async function lastCommitTime(cwd: string, path: string): Promise<string | undefined> {
  try {
    return (await git(cwd, ["log", "-1", "--format=%cI", "--", path])) || undefined;
  } catch {
    return undefined;
  }
}
