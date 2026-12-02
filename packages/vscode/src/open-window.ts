// "GITASK: Open in New Window": build the command that runs `gitask open <folder>`. No vscode import and no process
// spawning here (every lookup goes through `Probe`), so it is tested with fakes. The result is a program and an argument
// array, never a shell string: a folder named `a & b` or `$(x)` is just text.
import { posix, win32 } from "node:path";

export interface Probe {
  platform: NodeJS.Platform;
  exists(path: string): boolean;
  /** Absolute path of a program on PATH, or undefined. */
  which(cmd: string): Promise<string | undefined>;
}

export type OpenCommand = { ok: true; cmd: string; args: string[]; cwd: string; via: "bundled" | "npx" } | { ok: false; error: string };

const REGISTRY = "https://registry.npmjs.org/";
const NO_NODE = "GITASK could not find Node.js. Install Node 20 or newer (https://nodejs.org). If it is installed (nvm, volta, ...), start VS Code from a terminal with `code .` so it sees your PATH.";

/** The Tasks folder name to pass as `--dir`: only a plain name other than `Tasks` (the CLI takes a name, not a path). */
export function tasksArg(setting: string | undefined): string[] {
  const t = (setting ?? "").trim();
  return t && t !== "Tasks" && !/[\\/]/.test(t) ? ["--dir", t] : [];
}

/**
 * Prefer a CLI shipped with the extension (`<extension>/dist/gitask.js`, run with Node), else `npx gitask-cli`.
 * Node must exist either way. On Windows `npx` is a `.cmd` file that cannot be started without a shell, so npm's own
 * `npx-cli.js` next to `node.exe` is run with Node instead.
 */
export async function buildOpenCommand(folder: string, o: { extensionPath: string; /** Neutral working directory (never the workspace): npm reads .npmrc and local binaries from it. */ cwd: string; tasksSetting?: string; probe: Probe }): Promise<OpenCommand> {
  if (/[\\/]/.test((o.tasksSetting ?? "").trim())) return { ok: false, error: `GITASK: "Open in New Window" needs gitask.tasksDir to be a folder name in the repository root (for example Tasks), not the path "${o.tasksSetting}".` };
  const { join, dirname } = o.probe.platform === "win32" ? win32 : posix; // the paths are the target's, not the machine running the tests
  const node = await o.probe.which("node");
  if (!node) return { ok: false, error: NO_NODE };
  if (o.cwd === folder) return { ok: false, error: "GITASK: internal error, the working directory must not be the workspace." };
  const npmArgs = ["--yes", "--no-workspaces", `--registry=${REGISTRY}`, "gitask-cli"];
  const tail = ["open", folder, ...tasksArg(o.tasksSetting)];
  const bundled = join(o.extensionPath, "dist", "gitask.js");
  if (o.probe.exists(bundled)) return { ok: true, cmd: node, args: [bundled, ...tail], cwd: o.cwd, via: "bundled" };
  if (o.probe.platform === "win32") {
    const npxCli = join(dirname(node), "node_modules", "npm", "bin", "npx-cli.js");
    if (!o.probe.exists(npxCli)) return { ok: false, error: "GITASK could not find npx next to Node.js. Install npm, or run `npm install -g gitask-cli` and `gitask open` in a terminal." };
    return { ok: true, cmd: node, args: [npxCli, ...npmArgs, ...tail], cwd: o.cwd, via: "npx" };
  }
  const npx = await o.probe.which("npx");
  if (!npx) return { ok: false, error: "GITASK could not find npx. Install npm, or run `npm install -g gitask-cli` and `gitask open` in a terminal." };
  return { ok: true, cmd: npx, args: npmArgs.concat(tail), cwd: o.cwd, via: "npx" };
}

/** Which workspace folder to open: the only one, or `undefined` when there are none or the user must choose. */
export function onlyFolder(folders: readonly string[]): string | undefined {
  return folders.length === 1 ? folders[0] : undefined;
}
