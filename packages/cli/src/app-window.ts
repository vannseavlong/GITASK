// Finding a Chromium-family browser and launching it as an app-style window (`--app=<url>`, own profile).
// Pure where it can be: every lookup goes through an injected `Probe`, so tests never touch the real machine.
import { execFile, spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

export interface Probe {
  platform: NodeJS.Platform;
  env: Record<string, string | undefined>;
  home: string;
  /** Is there a file at this path? */
  exists(path: string): boolean;
  /** Absolute path of a command on PATH (Linux), or undefined. */
  which(cmd: string): Promise<string | undefined>;
  /** Default value of a Windows registry key (`App Paths`), or undefined. */
  registry(key: string): Promise<string | undefined>;
}

export const realProbe = (): Probe => ({
  platform: process.platform,
  env: process.env,
  home: homedir(),
  exists: (p) => existsSync(p),
  which: async (cmd) => {
    try { return (await run("which", [cmd], { timeout: 3000 })).stdout.trim().split("\n")[0] || undefined; } catch { return undefined; }
  },
  registry: async (key) => {
    try {
      const out = (await run("reg", ["query", key, "/ve"], { timeout: 3000, windowsHide: true })).stdout;
      return /REG_SZ\s+(.+)$/m.exec(out)?.[1]?.trim() || undefined;
    } catch { return undefined; }
  },
});

const MAC_APPS = [
  "Google Chrome.app/Contents/MacOS/Google Chrome",
  "Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "Chromium.app/Contents/MacOS/Chromium",
  "Brave Browser.app/Contents/MacOS/Brave Browser",
];
const WIN_FILES = [
  "Google\\Chrome\\Application\\chrome.exe",
  "Microsoft\\Edge\\Application\\msedge.exe",
  "BraveSoftware\\Brave-Browser\\Application\\brave.exe",
  "Chromium\\Application\\chrome.exe",
];
const WIN_REG = ["chrome.exe", "msedge.exe", "brave.exe"];
const LINUX_CMDS = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge", "microsoft-edge-stable", "brave-browser"];

/** The first installed Chromium-family browser (Chrome, Edge, Chromium, Brave) in that order, or undefined. */
export async function findBrowser(p: Probe): Promise<string | undefined> {
  if (p.platform === "darwin") {
    for (const app of MAC_APPS) for (const root of ["/Applications", join(p.home, "Applications")]) {
      const f = `${root}/${app}`;
      if (p.exists(f)) return f;
    }
    return undefined;
  }
  if (p.platform === "win32") {
    const roots = [p.env["ProgramFiles"], p.env["ProgramFiles(x86)"], p.env["LOCALAPPDATA"]].filter((r): r is string => !!r);
    for (const file of WIN_FILES) for (const root of roots) {
      const f = `${root}\\${file}`;
      if (p.exists(f)) return f;
    }
    for (const exe of WIN_REG) {
      for (const hive of ["HKLM", "HKCU"]) {
        const v = await p.registry(`${hive}\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\${exe}`);
        if (v && p.exists(v)) return v;
      }
    }
    return undefined;
  }
  for (const cmd of LINUX_CMDS) {
    const f = await p.which(cmd);
    if (f && p.exists(f)) return f;
  }
  return undefined;
}

/** Arguments that open `url` as an app window in a profile of its own (so it is a separate window and keeps its own sign-in state). */
export function appArgs(url: string, profileDir: string): string[] {
  return [`--app=${url}`, `--user-data-dir=${profileDir}`, "--no-first-run", "--no-default-browser-check"];
}

/** Starts a program; resolves once it has really started, rejects when it cannot (missing, not executable, a folder). */
export type Spawner = (cmd: string, args: string[]) => Promise<void>;

/** Start a program detached, no shell, no inherited streams. Throws when it cannot start (the caller falls back). */
export const detachedSpawn: Spawner = (cmd, args) =>
  new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { detached: true, stdio: "ignore", windowsHide: false });
    child.once("error", reject); // ENOENT, EACCES and friends arrive here, not as a throw
    child.once("spawn", () => { child.unref(); resolve(); });
  });

export interface LaunchOptions {
  url: string;
  /** Folder for the app window's browser profile (`~/.gitask/browser`). */
  profileDir: string;
  /** `--browser <path>`: used as given. */
  browser?: string;
  /** `--no-app`: a normal tab in the default browser. */
  noApp?: boolean;
  probe?: Probe;
  spawn?: Spawner;
  /** Default-browser opener (`open.ts`). */
  openDefault: (url: string) => void;
}

/** What happened: the browser used for an app window, or `default` for the system browser. */
export async function launchWindow(o: LaunchOptions): Promise<{ mode: "app"; browser: string } | { mode: "default" }> {
  if (o.noApp) { o.openDefault(o.url); return { mode: "default" }; }
  const probe = o.probe ?? realProbe();
  const browser = o.browser ?? (await findBrowser(probe));
  if (browser) {
    if (o.browser && !probe.exists(o.browser)) throw new Error(`--browser: ${o.browser} does not exist`);
    try {
      mkdirSync(o.profileDir, { recursive: true, mode: 0o700 });
      await (o.spawn ?? detachedSpawn)(browser, appArgs(o.url, o.profileDir));
      return { mode: "app", browser };
    } catch { /* fall back to the default browser below */ }
  }
  o.openDefault(o.url);
  return { mode: "default" };
}
