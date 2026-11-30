import { join, resolve } from "node:path";
import { hostWarning, startServer } from "./serve.ts";
import { AlreadyRunning, startMultiServer } from "./multi-server.ts";
import { VERSION } from "./version.ts";
import { openCmd, parseOpenArgs, projectsCmd } from "./open-cmd.ts";
import { openBrowser } from "./open.ts";
import { appendChangelog, createTask, initTasks, loadBoard, moveTask, repoRoot } from "gitask-core";
import type { Board, Task } from "gitask-core";
import { boardForSprint, estimateCmd, sprintCmd } from "./sprint-cmd.ts";
import { findTasksDir, noTasksMessage } from "./find-tasks.ts";
import { assignCmd, boardForFields, fieldCmd, fieldsCmd, githubCmd, parseArgs, peopleCmd, reportCmd, subtaskCmd } from "./commands.ts";

const USAGE = `gitask: Kanban over a Tasks/ folder (folder = status)

  gitask init                       create a Tasks/ folder (six status folders + template) in the current folder
  gitask board [--field key=id[,id]] [--sprint <id|active|backlog>]
                                    print the board; --field keeps tasks with that value (repeatable)
  gitask sprint list [--json]       sprints with progress (needs "sprint" in Tasks/gitask.json)
  gitask sprint new [--name <text>] [--goal <text>] [--start YYYY-MM-DD] [--end YYYY-MM-DD] [--capacity <n>]
  gitask sprint start <id>          make a planned sprint the active one
  gitask sprint add <task> [sprint]   default sprint: the active one, else the newest planned
  gitask sprint remove <task>
  gitask sprint complete <id> [--unfinished backlog|next] [--keep-status] [--dry-run] --yes
                                    close the sprint; prints the plan and applies it only with --yes
  gitask estimate <task> <n|none>   set or clear a task's estimate
  gitask fields                     list the fields defined in Tasks/gitask.json (for example Platform) and their values
  gitask field set <task> <key> <id[,id]|none>   set a field in the task header
  gitask move <task> <column>       move a task (git mv + commit); column = 2-todo or todo
  gitask new <id> [column]          create a task from _TEMPLATE.md (default column: backlog)
  gitask changelog <task>           add a CHANGELOG.md entry for a task (idempotent)
  gitask people [--json]            list contributors (id, name, GitHub login)
  gitask assign <task> <person|none>   set or clear the task Owner (person = id, name or GitHub login)
  gitask subtask add <task> "<text>" [--assign <person>] [--lane <lane>] [--field key=id]
  gitask subtask field <task> <index> <key> <id[,id]|none>   set a field on a sub-task (#key:id)
  gitask subtask assign <task> <index> <person|none>   index from "subtask list" (0-based)
  gitask subtask list <task>        list a task's checkboxes with their index
  gitask report --format html|md|csv [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--people a,b]
                [--date done|due|updated] [--no-subtasks] [--field key=id] [--out file]   done report by person (stdout without --out)
  gitask github plan [task...]      dry run: what a GitHub sync would create/update and who is notified
  gitask github sync --yes [--allow-repo owner/name] [task...]   apply it (token from GITHUB_TOKEN; needs "github" in
                                    Tasks/gitask.json; --allow-repo is required when that repo is not your origin remote)
  gitask open [dir] [--home] [--no-app] [--browser <path>] [--port <n>] [--dir <Tasks folder>]
                                    open the board in its own window (one shared server for all your projects); dir defaults to .
  gitask projects [remove <name|path>]   list the projects GITASK knows (open and late counts), or forget one (files are never touched)
  gitask serve [--port 4173] [--host 127.0.0.1] [--no-open] [--idle-exit <minutes>]   the board in your browser (local, token-protected)
  gitask serve --multi [--port <n>] [--idle-exit <minutes>]   one shared server for many projects (the one "gitask open" uses)

Options: --dir <path>  tasks folder (default: nearest Tasks/ in this or a parent folder)   --no-commit  move without committing`;

function resolveColumn(board: Board, name: string): string {
  const hit = board.columns.find((c) => c.id === name || c.label === name || c.id.startsWith(`${name}-`));
  if (!hit) throw new Error(`Unknown column "${name}". Columns: ${board.columns.map((c) => c.label).join(", ")}`);
  return hit.id;
}

function findTask(board: Board, id: string): Task {
  const name = id.replace(/\.md$/, "");
  const hits = board.columns.flatMap((c) => c.tasks).filter((t) => t.id === name);
  if (hits.length !== 1) throw new Error(hits.length ? `Ambiguous task: ${name}` : `Task not found: ${name}`);
  return hits[0];
}

/** `--idle-exit <minutes>` in milliseconds, or undefined when not given. */
function idleMs(argv: string[]): number | undefined {
  const i = argv.indexOf("--idle-exit");
  if (i < 0) return undefined;
  const n = Number(argv[i + 1]);
  if (!Number.isFinite(n) || n <= 0 || n > 24 * 60) throw new Error("--idle-exit must be a number of minutes between 0 and 1440");
  return n * 60_000;
}

/** `gitask serve --multi`: the shared server for every registered project. Loopback only; announces itself in ~/.gitask/server.json. */
async function serveMulti(argv: string[]): Promise<void> {
  const val = (n: string) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : undefined; };
  if (val("host") && val("host") !== "127.0.0.1") throw new Error("--multi serves on 127.0.0.1 only");
  const port = val("port") === undefined ? undefined : Number(val("port"));
  if (port !== undefined && (!Number.isInteger(port) || port < 0 || port > 65535)) throw new Error("--port must be 0-65535");
  const { assets } = await import("./ui-assets.ts");
  const idle = idleMs(argv);
  let srv: Awaited<ReturnType<typeof startMultiServer>>;
  const stop = () => void srv.close().then(() => process.exit(0));
  try {
    srv = await startMultiServer({ assets, version: VERSION, port, commit: !argv.includes("--no-commit"), owner: process.env.GIT_AUTHOR_NAME, ...(idle ? { idleExitMs: idle, onIdle: stop } : {}) });
  } catch (e) {
    if (e instanceof AlreadyRunning) { console.log(`${e.message} Nothing to do.`); return; }
    throw e;
  }
  console.log(`GITASK server on http://127.0.0.1:${srv.port}/ (Ctrl+C to stop)`);
  process.on("SIGINT", stop); process.on("SIGTERM", stop);
  return new Promise<void>(() => undefined);
}

const cmd0 = (argv: string[]) => argv.find((a) => !a.startsWith("--"));

async function main(argv: string[]) {
  const args = argv.filter((a) => !a.startsWith("--"));
  const flag = (n: string) => argv.includes(`--${n}`);
  const di = argv.indexOf("--dir");
  const dirArg = di >= 0 ? argv[di + 1] : undefined;
  const dir = dirArg ? resolve(dirArg) : (cmd0(argv) === "init" ? resolve("Tasks") : findTasksDir(process.cwd()));
  const positional = args.filter((a) => a !== dirArg);
  const [cmd, a, b] = positional;

  if (!cmd || cmd === "help") return console.log(USAGE);
  if (cmd === "open" || cmd === "projects") {
    const words = argv.slice(argv.indexOf(cmd) + 1);
    return cmd === "open" ? openCmd(parseOpenArgs(words), { version: VERSION }) : projectsCmd(words, { version: VERSION });
  }
  if (cmd === "init") {
    const r = await initTasks(dir!);
    console.log(r.created.length ? `Created ${dir}\n${r.created.length} item(s). Next: gitask serve` : `${dir} already set up. Nothing changed.`);
    return;
  }
  if (cmd === "serve" && flag("multi")) return serveMulti(argv);
  if (!dir) throw new Error(noTasksMessage(process.cwd()));
  const board = await loadBoard(dir);

  switch (cmd) {
    case "board":
      for (const c of boardForSprint(boardForFields(board, parseArgs(argv)), parseArgs(argv)).columns) {
        console.log(`\n${c.label} (${c.tasks.length})`);
        for (const t of c.tasks) console.log(`  ${t.tier ?? "--"}  ${t.id}${t.claimedBy ? `  [claimed: ${t.claimedBy}]` : ""}`);
      }
      return;
    case "move": {
      if (!a || !b) throw new Error("usage: gitask move <task> <column>");
      const t = findTask(board, a);
      const r = await moveTask(dir, t.path, resolveColumn(board, b), { commit: !flag("no-commit") });
      console.log(`${t.id}: ${t.column} → ${resolveColumn(board, b)}${r.committed ? " (committed)" : ""}`);
      return;
    }
    case "new": {
      if (!a) throw new Error("usage: gitask new <id> [column]");
      const p = await createTask(dir, resolveColumn(board, b ?? "backlog"), a, { owner: process.env.GIT_AUTHOR_NAME });
      console.log(`created ${p}`);
      return;
    }
    case "changelog": {
      if (!a) throw new Error("usage: gitask changelog <task>");
      const t = findTask(board, a);
      const root = (await repoRoot(join(dir))) ?? resolve(dir, "..");
      const added = await appendChangelog(join(root, "CHANGELOG.md"), t.path, root);
      console.log(added ? `changelog entry added for ${t.id}` : `${t.id} already in changelog`);
      return;
    }
    case "sprint":
      return sprintCmd(dir, board, parseArgs(argv), findTask);
    case "estimate":
      return estimateCmd(board, parseArgs(argv), findTask);
    case "fields":
      return fieldsCmd(board);
    case "field":
      return fieldCmd(board, parseArgs(argv), findTask);
    case "people":
      return peopleCmd(dir, parseArgs(argv));
    case "assign":
      return assignCmd(dir, board, parseArgs(argv), findTask);
    case "subtask":
      return subtaskCmd(dir, board, parseArgs(argv), findTask);
    case "report":
      return reportCmd(dir, board, parseArgs(argv));
    case "github":
      return githubCmd(dir, board, parseArgs(argv));
    case "serve": {
      const val = (n: string) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : undefined; };
      const port = val("port") === undefined ? 4173 : Number(val("port"));
      if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error("--port must be 0-65535");
      const { assets } = await import("./ui-assets.ts"); // lazy: only serve needs the bundled UI
      const idle = idleMs(argv);
      const srv = await startServer({ dir, port, host: val("host") ?? "127.0.0.1", commit: !flag("no-commit"), owner: process.env.GIT_AUTHOR_NAME, assets, ...(idle ? { idleExitMs: idle, onIdle: () => void srv.close().then(() => process.exit(0)) } : {}) });
      const warn = hostWarning(srv.host);
      if (warn) console.error(`\n!!! ${warn}\n`);
      console.log(`GITASK board: ${srv.url}\nServing ${dir}. Ctrl+C to stop.`);
      if (!flag("no-open")) openBrowser(srv.openUrl()); // one-time code, not the token: argv shows up in `ps`
      const stop = () => void srv.close().then(() => process.exit(0));
      process.on("SIGINT", stop); process.on("SIGTERM", stop);
      return new Promise<void>(() => undefined); // run until signalled
    }
    default:
      throw new Error(`Unknown command: ${cmd}\n\n${USAGE}`);
  }
}

main(process.argv.slice(2)).catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
