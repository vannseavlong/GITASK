import { assertSprintOpen, handleSprintMessage } from "./sprint-host.ts";
import * as vscode from "vscode";
import { basename, join } from "node:path";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { buildOpenCommand, onlyFolder, type Probe as OpenProbe } from "./open-window.ts";
import { addColumn, addSubtask, assignIds, createTaskWithFields, deleteColumn, deleteSubtask, editSubtask, updateTask, deleteImpact, deleteTask, describeDeleteImpact, guardMessagePath, initTasks, loadBoard, logoDataUrl, moveTask, readLogoBytes, readPeople, saveCover, saveProject, serialQueue, setColumnColor, setSubtaskAssignee, setSubtaskField, setSubtaskLane, setTaskField, syncPeople, toggleSubtask, unconfirmedDelete, setTaskSprint } from "gitask-core";
import { readDefaultView, readGithubConfig } from "gitask-core";
import { taskActivityCached } from "gitask-core";
import { syncFromDialog, syncGithub } from "./github.ts";
import { buildPlan, syncErrorMessage, syncResultMessage, toPlanView } from "./github-plan.ts";
import { uiHtml } from "./html.ts";
import { handleAddPerson, handleSetOwner, ownerName } from "./owner.ts";
import { taskCreatedMessage, validateMessage, type HostMessage } from "./protocol.ts";
import { readTaskBody } from "./taskfile.ts";
import { resolveTasksDir } from "./tasks-dir.ts";
import { buildReportFile } from "./report-request.ts";
import { DEFAULT_VIEW, VIEW_IDS } from "./view-ids.ts";
import { VIEW_COMMANDS } from "./view-commands.ts";

const VIEW_KEY = "gitask.lastView";
let log: vscode.OutputChannel | undefined;

let panel: vscode.WebviewPanel | undefined;
let idsAssigned = false;
let pendingView: string | undefined; // asked for by a view command while the webview was not loaded; sent on `ready`
const queue = serialQueue(); // webview messages are handled one at a time so two quick writes never race on one file

let tasksDirErrorShown = false;

function tasksDir(): string | undefined {
  const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  if (!root) return undefined;
  const r = resolveTasksDir(root, vscode.workspace.getConfiguration("gitask").get<string>("tasksDir", "Tasks"));
  if (r.ok) return r.dir;
  if (!tasksDirErrorShown) {
    tasksDirErrorShown = true;
    vscode.window.showErrorMessage(`GITASK: ${r.error}`);
  }
  return undefined;
}

function send(msg: HostMessage): void {
  void panel?.webview.postMessage(msg);
}

async function post(): Promise<void> {
  const dir = tasksDir();
  if (!panel || !dir) return;
  try {
    const board = await loadBoard(dir);
    const staleDays = vscode.workspace.getConfiguration("gitask").get<number>("staleDays", 14);
    // People: names, ids, GitHub login and role only (core never returns emails).
    const people = await readPeople(dir).catch(() => []);
    const github = await readGithubConfig(dir); // repo/project only; the Sync button shows when it exists
    const activity = await taskActivityCached(dir); // one git log per HEAD, for the Overview heatmap
    send({ type: "board", board: { ...board, settings: { staleDays }, people, github, activity } });
  } catch (e) {
    send({ type: "error", message: `Cannot read ${dir}: ${(e as Error).message}` });
  }
}

async function newTask(ctx: vscode.ExtensionContext, id?: string, column?: string, fields?: { title?: string; description?: string; start?: string | null; due?: string | null; tier?: "T0" | "T1" | "T2" | "T3" | null; owner?: string | null }, sprint?: string): Promise<void> {
  const dir = tasksDir();
  if (!dir) return;
  if (!id) {
    id = await vscode.window.showInputBox({
      prompt: "Task id, e.g. Web-login-page",
      validateInput: (v) => (/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(v) ? undefined : "Letters, digits, . _ - only"),
    });
    if (!id) return;
  }
  try {
    if (sprint) await assertSprintOpen(dir, sprint); // before the task exists
    const file = await createTaskWithFields(dir, column ?? "1-backlog", id, {
      title: fields?.title,
      description: fields?.description,
      start: fields?.start,
      due: fields?.due,
      tier: fields?.tier,
      owner: await ownerName(dir, fields?.owner),
    });
    if (sprint) {
      const task = (await loadBoard(dir)).columns.flatMap((c) => c.tasks).find((t) => t.path === file);
      if (task) await setTaskSprint(task, sprint, { commit: vscode.workspace.getConfiguration("gitask").get<boolean>("autoCommit", true) });
    }
    openBoard(ctx); // stay on (or reveal) the board; the new card shows in its column
    await post();
    const created = taskCreatedMessage(file, dir);
    if (created) send(created); // after the board, so the card exists when the UI opens its detail panel
    // Non-modal and not awaited: the board must not wait for the user to dismiss it.
    void vscode.window.showInformationMessage(`GITASK: created ${basename(file)}.`, "Open file").then((pick) => {
      if (pick === "Open file") return vscode.window.showTextDocument(vscode.Uri.file(file));
    });
  } catch (e) {
    vscode.window.showErrorMessage(`GITASK: ${(e as Error).message}`);
    await post();
  }
}

async function initTasksFolder(ctx: vscode.ExtensionContext): Promise<void> {
  const dir = tasksDir();
  if (!dir) return void vscode.window.showErrorMessage("GITASK: open a folder first.");
  try {
    const { created } = await initTasks(dir);
    if (!created.length) vscode.window.showInformationMessage("GITASK: the Tasks folder is already set up.");
    else vscode.window.showInformationMessage(`GITASK: created ${created.length} item(s) in ${basename(dir)}/. Add a task with "GITASK: New Task".`);
  } catch (e) {
    return void vscode.window.showErrorMessage(`GITASK: ${(e as Error).message}`);
  }
  openBoard(ctx);
  await post();
}

/** "GITASK: Show Board" and friends: open (or focus) the panel on `view` and remember it. */
function showView(ctx: vscode.ExtensionContext, view: string): void {
  void ctx.workspaceState.update(VIEW_KEY, view);
  if (!panel) return openBoard(ctx, view);
  pendingView = view; // a hidden panel reloads on reveal and would drop a message; `ready` sends it then
  if (panel.visible) { pendingView = undefined; send({ type: "showView", id: view }); }
  panel.reveal();
}

/** The React UI (packages/ui, built into dist/ui). */
function openBoard(ctx: vscode.ExtensionContext, view?: string): void {
  if (panel) return panel.reveal();
  const remembered = view ?? ctx.workspaceState.get<string>(VIEW_KEY); // a view command, then the user's last view, win over the team's defaultView
  panel = vscode.window.createWebviewPanel("gitask", "GITASK", vscode.ViewColumn.Active, {
    enableScripts: true,
    localResourceRoots: [vscode.Uri.joinPath(ctx.extensionUri, "dist", "ui")],
  });
  panel.iconPath = vscode.Uri.joinPath(ctx.extensionUri, "media", "icon.svg"); // coloured, with its own outline: reads on light and dark tabs
  const wv = panel.webview;
  const asset = (name: string) => wv.asWebviewUri(vscode.Uri.joinPath(ctx.extensionUri, "dist", "ui", name)).toString();
  const dir = tasksDir();
  const known = (VIEW_IDS as readonly string[]).includes(remembered ?? "");
  void (known || !dir ? Promise.resolve(remembered ?? DEFAULT_VIEW) : readDefaultView(dir)).then((initialView) => {
    if (panel?.webview === wv) wv.html = uiHtml(VIEW_IDS, { cspSource: wv.cspSource, scriptUri: asset("ui.js"), styleUri: asset("ui.css"), initialView });
  });
  idsAssigned = false;
  panel.onDidDispose(() => { panel = undefined; pendingView = undefined; }, undefined, ctx.subscriptions);

  panel.webview.onDidReceiveMessage((raw: unknown) => queue(() => onWebviewMessage(raw)), undefined, ctx.subscriptions);

  async function onWebviewMessage(raw: unknown): Promise<void> {
    const dir = tasksDir();
    if (!dir) return;
    // Validate before anything touches the filesystem or git. Columns come from the folders on disk.
    let board;
    try {
      board = await loadBoard(dir);
    } catch (e) {
      return send({ type: "error", message: `Cannot read ${dir}: ${(e as Error).message}` });
    }
    const v = validateMessage(raw, { tasksDir: dir, columns: board.columns.map((c) => c.id), views: VIEW_IDS });
    if (!v.ok) {
      log?.appendLine(`Rejected webview message: ${v.reason}`);
      return send({ type: "error", message: `Rejected: ${v.reason}` }); // visible in the UI, not a silent no-op
    }
    const m = v.message;
    const unsafe = await guardMessagePath(m, dir); // a symlink in Tasks/ must never be opened, moved or edited
    if (unsafe) {
      log?.appendLine(`Rejected webview message: ${unsafe}`);
      return;
    }
    const cfg = vscode.workspace.getConfiguration("gitask");
    const unconfirmed = unconfirmedDelete(m); // a delete runs only after the in-app dialog set `confirmed`
    if (unconfirmed) {
      log?.appendLine(`Refused: ${unconfirmed}`);
      return void vscode.window.showErrorMessage(`GITASK: ${unconfirmed}`);
    }
    switch (m.type) {
      case "ready":
        if (!idsAssigned) {
          idsAssigned = true; // backfill task IDs once per opened board
          try {
            await assignIds(dir, { commit: cfg.get<boolean>("autoCommit", true) });
          } catch (e) {
            log?.appendLine(`Could not assign task IDs: ${(e as Error).message}`);
          }
          try {
            await syncPeople(dir, { commit: cfg.get<boolean>("autoCommit", true) }); // contributors from git history
          } catch (e) {
            log?.appendLine(`Could not read contributors: ${(e as Error).message}`);
          }
        }
        await post();
        if (pendingView) { send({ type: "showView", id: pendingView }); pendingView = undefined; }
        return;
      case "view":
        return void ctx.workspaceState.update(VIEW_KEY, m.id);
      case "open":
        return void vscode.window.showTextDocument(vscode.Uri.file(m.path));
      case "new":
        return newTask(ctx, m.id, m.column, { title: m.title, description: m.description, start: m.start, due: m.due, tier: m.tier, owner: m.owner }, m.sprint);
      case "move":
        try {
          await moveTask(dir, m.path, m.to, {
            commit: cfg.get<boolean>("autoCommit", true),
            message: cfg.get<string>("commitMessage"),
          });
        } catch (e) {
          vscode.window.showErrorMessage(`GITASK: could not move ${basename(m.path)}: ${(e as Error).message}`);
        }
        return post(); // always resync so the UI reflects what is on disk
      case "deleteImpact": {
        const impact = await deleteImpact(m.path, { commit: cfg.get<boolean>("autoCommit", true) });
        return send({ type: "deleteImpact", path: m.path, impact, detail: describeDeleteImpact(impact) });
      }
      case "deleteTask": {
        // The in-app dialog sets `confirmed`; a bare message (no dialog was shown) is refused, same rule as `gitask serve`.
        const name = basename(m.path, ".md");
        try {
          await deleteTask(dir, m.path, { commit: cfg.get<boolean>("autoCommit", true) });
        } catch (e) {
          vscode.window.showErrorMessage(`GITASK: could not delete ${name}: ${(e as Error).message}`);
        }
        return post();
      }
      case "deleteColumn": {
        const col = board.columns.find((c) => c.id === m.column);
        if (col?.tasks.length) return void vscode.window.showErrorMessage(`GITASK: cannot delete status "${col.label}": it still has ${col.tasks.length} task(s). Move or delete them first.`);
        try {
          await deleteColumn(dir, m.column, { commit: cfg.get<boolean>("autoCommit", true) });
        } catch (e) {
          vscode.window.showErrorMessage(`GITASK: ${(e as Error).message}`);
        }
        return post();
      }
      case "addColumn": {
        try {
          const r = await addColumn(dir, m.name, { commit: cfg.get<boolean>("autoCommit", true), after: m.after, color: m.color });
          send({ type: "columnAdded", ok: true, column: r.id });
          if (r.colorError) void vscode.window.showWarningMessage(`GITASK: status added, but its colour was not saved: ${r.colorError}`);
        } catch (e) {
          send({ type: "columnAdded", ok: false, error: (e as Error).message });
        }
        return post();
      }
      case "readLogo": {
        try {
          const logo = await readLogoBytes(dir); // re-validated now: a file swapped after the board loaded is not followed
          return send({ type: "logo", src: logo ? logoDataUrl(logo) : undefined });
        } catch {
          return send({ type: "logo" });
        }
      }
      case "readTask": {
        const r = await readTaskBody(m.path, dir);
        return send({ type: "taskBody", path: m.path, ...r });
      }
      case "previewReport": {
        try {
          send({ type: "reportPreview", html: (await buildReportFile(dir, m.options, "html")).content });
        } catch (e) {
          send({ type: "reportPreview", html: "", error: (e as Error).message });
        }
        return;
      }
      case "exportReport": {
        try {
          const file = await buildReportFile(dir, m.options, m.format);
          const root = vscode.workspace.workspaceFolders?.[0]?.uri ?? vscode.Uri.file(dir);
          const target = await vscode.window.showSaveDialog({ defaultUri: vscode.Uri.joinPath(root, file.name), filters: { Report: [file.name.split(".").pop() ?? "html"] }, saveLabel: "Save report" });
          if (!target) return send({ type: "reportExported", ok: false });
          await vscode.workspace.fs.writeFile(target, Buffer.from(file.content, "utf8"));
          send({ type: "reportExported", ok: true, path: target.fsPath });
          const open = await vscode.window.showInformationMessage(`GITASK: report saved to ${basename(target.fsPath)}.`, "Open");
          if (open === "Open") void vscode.env.openExternal(target);
        } catch (e) {
          send({ type: "reportExported", ok: false, error: (e as Error).message });
          vscode.window.showErrorMessage(`GITASK: could not export the report: ${(e as Error).message}`);
        }
        return;
      }
      case "setColumnColor":
        try {
          await setColumnColor(dir, m.column, m.color, { commit: cfg.get<boolean>("autoCommit", true) });
        } catch (e) {
          vscode.window.showErrorMessage(`GITASK: could not save the colour: ${(e as Error).message}`);
        }
        return post();
      case "setProject": {
        const { type: _t, ...fields } = m;
        try {
          await saveProject(dir, fields, { commit: cfg.get<boolean>("autoCommit", true) });
          send({ type: "projectSaved", ok: true });
        } catch (e) {
          send({ type: "projectSaved", ok: false, error: `could not save the project header: ${(e as Error).message}` });
        }
        return post();
      }
      case "setCover":
        try {
          await saveCover(dir, m.cover, { commit: cfg.get<boolean>("autoCommit", true) });
          send({ type: "coverSaved", ok: true });
        } catch (e) {
          send({ type: "coverSaved", ok: false, error: `could not save the cover: ${(e as Error).message}` });
        }
        return post();
      case "addSubtask":
      case "setSubtaskAssignee":
      case "setSubtaskLane": {
        const task = board.columns.flatMap((c) => c.tasks).find((t) => t.path === m.path);
        const opts = { commit: cfg.get<boolean>("autoCommit", true) };
        try {
          if (!task) throw new Error("task not found");
          if (m.type === "addSubtask") {
            await addSubtask(task, m.text, { assignee: m.assignee, lane: m.lane }, opts);
          } else {
            // The webview's index refers to the board it saw; refuse if the file has shifted since.
            if (task.subtasks[m.index]?.line !== m.line) throw new Error("the task changed; try again");
            if (m.type === "setSubtaskAssignee") await setSubtaskAssignee(task, m.index, m.assignee ?? undefined, opts);
            else await setSubtaskLane(task, m.index, m.lane ?? undefined, opts);
          }
        } catch (e) {
          vscode.window.showErrorMessage(`GITASK: could not update ${basename(m.path)}: ${(e as Error).message}`);
        }
        return post();
      }
      case "setTaskField":
      case "setSubtaskField": {
        const task = board.columns.flatMap((c) => c.tasks).find((t) => t.path === m.path);
        const opts = { commit: cfg.get<boolean>("autoCommit", true) };
        try {
          if (!task) throw new Error("task not found");
          const field = board.config?.fields.find((f) => f.key === m.key);
          if (!field) throw new Error(`"${m.key}" is not a field in gitask.json`);
          if (m.type === "setTaskField") await setTaskField(task, field, m.ids, opts);
          else {
            if (task.subtasks[m.index]?.line !== m.line) throw new Error("the task changed; try again");
            await setSubtaskField(task, m.index, field, m.ids, opts);
          }
        } catch (e) {
          vscode.window.showErrorMessage(`GITASK: could not update ${basename(m.path)}: ${(e as Error).message}`);
        }
        return post();
      }
      case "editTask":
      case "editSubtask":
      case "deleteSubtask": {
        const task = board.columns.flatMap((c) => c.tasks).find((t) => t.path === m.path);
        const opts = { commit: cfg.get<boolean>("autoCommit", true) };
        try {
          if (!task) throw new Error("task not found");
          if (m.type === "editTask") await updateTask(task, m.patch, opts);
          else {
            // The webview's index refers to the board it saw; refuse if the file has shifted since.
            if (task.subtasks[m.index]?.line !== m.line) throw new Error("the task changed; try again");
            if (m.type === "editSubtask") await editSubtask(task, m.index, { text: m.text, assignee: m.assignee, lane: m.lane }, opts);
            else {
              await deleteSubtask(task, m.index, opts);
            }
          }
        } catch (e) {
          vscode.window.showErrorMessage(`GITASK: could not update ${basename(m.path)}: ${(e as Error).message}`);
        }
        return post();
      }
      case "setOwner":
      case "addPerson":
        try {
          const opts = { commit: cfg.get<boolean>("autoCommit", true) };
          await (m.type === "setOwner" ? handleSetOwner(dir, board, m, opts) : handleAddPerson(dir, board, m, opts));
        } catch (e) {
          vscode.window.showErrorMessage(`GITASK: could not set the owner: ${(e as Error).message}`);
        }
        return post();
      case "githubPlan": {
        // Dry run: reads files only, never asks for a token and never touches the network.
        try {
          const built = await buildPlan(dir);
          send(built.ok ? { type: "githubPlanResult", plan: toPlanView(built.plan) } : { type: "githubPlanResult", error: built.error });
        } catch (e) {
          send({ type: "githubPlanResult", error: (e as Error).message });
        }
        return;
      }
      case "githubSync": {
        // The dialog showed the plan and the user pressed its confirm button. Token comes from the VS Code session.
        try {
          const r = await syncFromDialog(dir, m);
          for (const w of r.warnings) log?.appendLine(`GitHub sync: ${w}`);
          send(syncResultMessage(r, r.repo));
        } catch (e) {
          send(syncErrorMessage(e));
        }
        return post(); // issue numbers were written into task files
      }
      case "createSprint":
      case "updateSprint":
      case "startSprint":
      case "setTaskSprint":
      case "setEstimate":
      case "sprintClosePlan":
      case "completeSprint":
        try {
          const reply = await handleSprintMessage(dir, m, { commit: cfg.get<boolean>("autoCommit", true) });
          if (reply) send(reply);
        } catch (e) {
          vscode.window.showErrorMessage(`GITASK: could not update ${"path" in m ? basename(m.path) : "the sprint"}: ${(e as Error).message}`);
        }
        return post();
      case "toggleSubtask": {
        const task = board.columns.flatMap((c) => c.tasks).find((t) => t.path === m.path);
        try {
          if (!task) throw new Error("task not found");
          // The webview's index refers to the board it saw; refuse if the file has shifted since.
          if (task.subtasks[m.index]?.line !== m.line) throw new Error("the task changed; try again");
          await toggleSubtask(task, m.index, { commit: cfg.get<boolean>("autoCommit", true) });
        } catch (e) {
          vscode.window.showErrorMessage(`GITASK: could not update ${basename(m.path)}: ${(e as Error).message}`);
        }
        return post();
      }
    }
  }

  const root = vscode.workspace.workspaceFolders?.[0];
  if (root) {
    const rel = vscode.workspace.getConfiguration("gitask").get<string>("tasksDir", "Tasks");
    const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(root, `${rel}/**/{*.md,gitask.json}`));
    let timer: NodeJS.Timeout | undefined;
    const refresh = () => { clearTimeout(timer); timer = setTimeout(post, 150); };
    watcher.onDidCreate(refresh); watcher.onDidChange(refresh); watcher.onDidDelete(refresh);
    panel.onDidDispose(() => watcher.dispose());
  }
}

/** "GITASK: Open in New Window": runs `gitask open <folder>` (bundled CLI, else npx) so the board runs in its own window, outside the extension host. */
async function openInNewWindow(ctx: vscode.ExtensionContext): Promise<void> {
  const folders = vscode.workspace.workspaceFolders ?? [];
  if (!folders.length) return void vscode.window.showErrorMessage("GITASK: open a folder first, then run this command.");
  if (vscode.env.remoteName) return void vscode.window.showErrorMessage(`GITASK: "Open in New Window" starts a window on this computer, but VS Code is connected to ${vscode.env.remoteName}. Run \`gitask open\` in a terminal on your own machine instead.`);
  let folder = folders[0];
  if (!onlyFolder(folders.map((f) => f.uri.fsPath))) {
    const pick = await vscode.window.showQuickPick(folders.map((f) => ({ label: f.name, description: f.uri.fsPath, folder: f })), { placeHolder: "Which folder should open in a new window?" });
    if (!pick) return;
    folder = pick.folder;
  }
  if (!vscode.workspace.isTrusted) return void vscode.window.showErrorMessage("GITASK: trust this workspace first (Manage Workspace Trust), because this command downloads and runs a program.");
  if (folder.uri.scheme !== "file") return void vscode.window.showErrorMessage("GITASK: only folders on this computer can open in a new window.");
  const probe: OpenProbe = {
    platform: process.platform,
    exists: (p) => existsSync(p),
    which: (cmd) => new Promise((resolve) => execFile(process.platform === "win32" ? "where" : "which", [cmd], { timeout: 3000, windowsHide: true }, (e, out) => resolve(e ? undefined : out.trim().split(/\r?\n/)[0] || undefined))),
  };
  const built = await buildOpenCommand(folder.uri.fsPath, { extensionPath: ctx.extensionPath, cwd: homedir(), tasksSetting: vscode.workspace.getConfiguration("gitask").get<string>("tasksDir"), probe });
  if (!built.ok) return void vscode.window.showErrorMessage(built.error);
  log?.appendLine(`open in new window (${built.via}): ${built.cmd} ${built.args.join(" ")}`);
  await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: "GITASK: opening a new window…" }, () => new Promise<void>((resolve) => {
    execFile(built.cmd, built.args, { timeout: 300_000, windowsHide: true, cwd: built.cwd }, (err, stdout, stderr) => {
      if (err) {
        const reason = err.killed ? "It took longer than 5 minutes (a slow download?). Try again, or run `npx gitask-cli open` in a terminal." : (stderr || err.message).trim().split(/\r?\n/).filter(Boolean).pop() ?? "unknown error";
        const hint = /SyntaxError|EBADENGINE|Unsupported engine/.test(stderr) ? " GITASK needs Node 20 or newer." : "";
        log?.appendLine(`open in new window failed: ${stderr || err.message}`);
        vscode.window.showErrorMessage(`GITASK: could not open a new window. ${reason}${hint}`);
      } else if (stdout.trim()) log?.appendLine(stdout.trim());
      resolve();
    });
  }));
}

export function activate(ctx: vscode.ExtensionContext): void {
  log = vscode.window.createOutputChannel("GITASK");
  ctx.subscriptions.push(log);
  ctx.subscriptions.push(
    vscode.commands.registerCommand("gitask.openBoard", () => openBoard(ctx)),
    vscode.commands.registerCommand("gitask.newTask", () => newTask(ctx)),
    vscode.commands.registerCommand("gitask.initTasks", () => initTasksFolder(ctx)),
    vscode.commands.registerCommand("gitask.syncGithub", () => syncGithub(tasksDir(), log)),
    vscode.commands.registerCommand("gitask.openWindow", () => openInNewWindow(ctx)),
    ...VIEW_COMMANDS.map((c) => vscode.commands.registerCommand(c.command, () => showView(ctx, c.view))),
  );
}

export function deactivate(): void {}
