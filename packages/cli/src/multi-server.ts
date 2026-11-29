// The shared background server: one process for every project, found through `~/.gitask/server.json`.
import { pid as processPid } from "node:process";
import { startServer, type RunningServer, type UiAssets } from "./serve.ts";
import { ProjectStore } from "./projects.ts";
import { liveServer, removeServerState, withStartLock, writeServerState } from "./server-state.ts";

export interface MultiServerOptions {
  assets: UiAssets;
  version: string;
  /** Explicit port; without it 4173 is tried first, then any free port. */
  port?: number;
  commit?: boolean;
  owner?: string;
  idleExitMs?: number;
  idleCheckMs?: number;
  onIdle?: () => void;
  store?: ProjectStore;
  today?: () => string;
  debounceMs?: number;
  token?: string;
  maxSseClients?: number;
}

export class AlreadyRunning extends Error {
  readonly port: number;
  constructor(port: number) { super(`A GITASK server is already running on port ${port}.`); this.port = port; }
}

/** Start the multi-project server and publish its port and token in `server.json` (owner-only). Loopback only. */
export function startMultiServer(o: MultiServerOptions): Promise<RunningServer> {
  // The check, the listen and the write of server.json happen under one lock: two starts at once cannot both run.
  return withStartLock(() => startLocked(o));
}

async function startLocked(o: MultiServerOptions): Promise<RunningServer> {
  const running = await liveServer(o.version);
  if (running) throw new AlreadyRunning(running.port);
  const store = o.store ?? new ProjectStore();
  const base = {
    host: "127.0.0.1", assets: o.assets, commit: o.commit, owner: o.owner, token: o.token, debounceMs: o.debounceMs, maxSseClients: o.maxSseClients,
    multi: { store, version: o.version, ...(o.today ? { today: o.today } : {}) },
    idleExitMs: o.idleExitMs, idleCheckMs: o.idleCheckMs, onIdle: o.onIdle,
  };
  let srv: RunningServer;
  try {
    srv = await startServer({ ...base, port: o.port ?? 4173 });
  } catch (e) {
    if (o.port !== undefined || !/already in use/.test((e as Error).message)) throw e;
    srv = await startServer({ ...base, port: 0 });
  }
  writeServerState({ pid: processPid, port: srv.port, token: srv.token, version: o.version, startedAt: new Date().toISOString() });
  const close = srv.close;
  return { ...srv, close: async () => { removeServerState(processPid); await close(); } };
}
