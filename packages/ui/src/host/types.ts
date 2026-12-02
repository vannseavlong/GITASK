import type { Board, Person, ProjectSummary } from "gitask-core";
import type { HostMessage, WebviewMessage } from "@host-src/protocol.ts";

/** What the extension (or server) sends with a board: the core board (`project` is read-only, logo as a path, never bytes) plus view settings. */
export type BoardData = Board & { settings?: { staleDays: number }; people?: Person[]; /** Present only when Tasks/gitask.json has a `github` block. */ github?: { repo: string; project?: number }; /** Commits touching Tasks/ per day, last 12 months (heatmap on Overview). */ activity?: { date: string; count: number }[] };

export type { HostMessage, WebviewMessage };

/** Remembered UI state. Small, JSON only. */
export interface UiState {
  view?: string;
  /** Tab order chosen by the user (view ids). Only a preference: unknown or missing ids are repaired on read. */
  viewOrder?: string[];
  filter?: string;
  hiddenStatuses?: string[];
  range?: { from?: string; to?: string; field?: string };
  /** `active`, `all`, `backlog` or a sprint id; unset means the active sprint when there is one. */
  sprintScope?: string;
  /** Selected person ids in the People filter (`UNASSIGNED` for tasks without an owner). */
  people?: string[];
  /** Selected value ids per configured field key (AND across fields, OR within one). */
  fields?: Record<string, string[]>;
  /** Per-view state, remembered across tab switches. */
  list?: { q?: string; status?: string; tier?: string; owner?: string; sort?: string; dir?: string; /** Task paths whose sub-tasks are open. */ expanded?: string[] };
  board?: { expanded?: string[] };
  timeline?: { mode?: "calendar" | "waterfall"; zoom?: string; year?: number; month?: number };
  overview?: { all?: Record<string, boolean> };
}

/** A registered project, as the shared server lists it (multi-project mode only). */
export interface ProjectInfo {
  id: string;
  name: string;
  path: string;
  order: number;
  /** Its folder is gone. */
  missing: boolean;
  /** A colour kept on this machine only. */
  cover?: { type: "color"; value: string };
}

type Counted = Omit<Extract<ProjectSummary, { columns: unknown }>, "missing">;
/** One project on Home: its summary, or just `missing`. */
export type HomeProject = ({ id: string; name: string; path: string; order: number; missing?: false; localCover?: boolean } & Counted) | { id: string; name: string; path: string; order: number; missing: true };
export interface HomeData {
  /** Who "me" is for these numbers: the chosen person, else the git user of the first project. */
  me?: string;
  projects: HomeProject[];
  totals: { projects: number; open: number; late: number; dueThisWeek: number; doneThisWeek: number };
}
export type ProjectResult = { ok: true } | { ok: false; error: string };
export type NavTarget = import("../lib/multi.ts").NavTarget;
/** Tasks of one project that match a search, as the server returns them. */
export interface SearchGroup { project: string; name: string; tasks: { id: string; displayId?: string; title: string; column: string; path: string }[] }
/** A project cover as Home receives it (a colour, or an image the server serves at `/api/cover`). */
export type CoverInfo = NonNullable<Extract<HomeProject, { open: number }>["cover"]>;

/** What a host adds in multi-project mode (`gitask open`). Absent in VS Code and plain `gitask serve`: the UI then shows no Home and no switcher. */
export interface MultiHost {
  /** The page being shown: one project's board, or Home. */
  view: "board" | "home";
  /** The project of the board, `null` on Home. */
  projectId: string | null;
  listProjects(): Promise<ProjectInfo[]>;
  /** Summaries of every project (also used for the open counts in the switcher). */
  /** `me` (a person id or name) picks whose tasks are "mine"; without it the stored choice, else each repo's git user. */
  summaries(me?: string): Promise<HomeData>;
  /** Set (`{ type: "color" }`) or clear (`null`) the colour kept on this machine only; it wins over the repo's cover on Home. */
  setLocalCover(id: string, cover: { type: "color"; value: string } | null): Promise<ProjectResult>;
  addProject(path: string): Promise<ProjectResult>;
  renameProject(id: string, name: string): Promise<ProjectResult>;
  reorderProjects(ids: string[]): Promise<ProjectResult>;
  /** Forget a project. Its files are never touched. */
  removeProject(id: string): Promise<ProjectResult>;
  /** Tasks matching `q` (title, file id or T-number) in every project, grouped by project. */
  search(q: string): Promise<SearchGroup[]>;
  /** A URL for a project's logo or cover image (the host adds the token and the project; the server re-checks the file). */
  projectLogoSrc(id: string, logo: { path: string; version?: string }): Promise<string | undefined>;
  projectCoverSrc(id: string, cover: { path: string; version?: string }): Promise<string | undefined>;
  /** Live summaries: `cb` gets the data now and after any change in any project. Returns a stop function. `me` picks whose tasks are "mine". */
  watchHome(me: string | undefined, cb: (data: HomeData) => void): () => void;
  /** A task file path to open in the detail panel on the first load of this board (from Home's "My tasks"). */
  taskToOpen?: string;
  /** Open "Customize header" on the first load of this board (from a Home card's "Change cover"). */
  customize?: boolean;
  /** Go to Home or to a project's board (loads that page, so the board and its stream are the new project's only). */
  navigate(to: NavTarget): void;
}

/**
 * The one transport the UI talks to. VS Code uses postMessage (VsCodeHost), a browser uses
 * fetch + Server-Sent Events (HttpHost). Screens never import either directly.
 */
export interface Host {
  /** True when the UI shows its own delete confirm (browser and VS Code); the host then refuses a delete without `confirmed`. */
  confirmsDelete: boolean;
  /** Ask for the board and resolve with the next one the host sends. */
  getBoard(): Promise<BoardData>;
  /** Send a message. The same messages in every host; each is validated on the receiving side. */
  send(message: WebviewMessage): void;
  /** Called with every board the host sends. Returns an unsubscribe function. */
  onBoard(cb: (board: BoardData) => void): () => void;
  /** Called with every other host message (`taskBody`, `error`). Returns an unsubscribe function. */
  onMessage(cb: (message: Exclude<HostMessage, { type: "board" }>) => void): () => void;
  /** Remembered UI state (VS Code webview state, or localStorage in a browser). */
  /**
   * A URL the page may put in an `<img>` for the project logo, or `undefined` when there is none. The host re-checks the
   * file when it serves it (core `readLogoBytes`); the logo path and version are only a cache key, never used to find a file.
   */
  logoSrc(logo: { path: string; version?: string }): Promise<string | undefined>;
  loadState(): UiState;
  saveState(state: UiState): void;
  /** A URL for the saved cover image in an `<img>` or CSS background, or `undefined` (VS Code shows no preview of a saved cover image). */
  coverSrc?(cover: { path: string; version?: string }): Promise<string | undefined>;
  /** Present only in multi-project mode. */
  multi?: MultiHost;
}
