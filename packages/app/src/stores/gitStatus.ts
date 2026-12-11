import { writable } from "svelte/store";
import { gitStatus } from "../ipc/client.js";
import { onPaneIdle } from "./paneBusy.js";

export interface GitInfo {
  branch: string;
  dirty: boolean;
  insertions: number;
  deletions: number;
}

const EMPTY: GitInfo = { branch: "", dirty: false, insertions: 0, deletions: 0 };

export const gitInfo = writable<GitInfo>({ ...EMPTY });

/** The folder the status bar currently shows; an answer for any other folder is dropped. */
let wanted = "";

interface Lookup {
  cwd: string;
  /** Another refresh for this folder was asked for while this one ran. */
  again: boolean;
  done: Promise<void>;
}
let running: Lookup | null = null;

async function lookup(cwd: string): Promise<void> {
  try {
    const s = await gitStatus(cwd);
    if (cwd === wanted) gitInfo.set({ branch: s.branch ?? "", dirty: s.dirty, insertions: s.insertions, deletions: s.deletions });
  } catch {
    if (cwd === wanted) gitInfo.set({ ...EMPTY });
  }
}

function start(cwd: string): Promise<void> {
  const run: Lookup = { cwd, again: false, done: Promise.resolve() };
  run.done = (async () => {
    await lookup(cwd);
    if (running === run) running = null;
    // Each lookup spawns git, so a burst of prompts costs one more lookup, not one per prompt.
    if (run.again && wanted === cwd) await start(cwd);
  })();
  running = run;
  return run.done;
}

/** Looks up git info for `cwd`; an answer for a folder the user has since left is dropped. */
export function refreshGit(cwd: string): Promise<void> {
  wanted = cwd;
  if (!cwd) {
    gitInfo.set({ ...EMPTY });
    return Promise.resolve();
  }
  if (running?.cwd === cwd) {
    running.again = true;
    return running.done;
  }
  return start(cwd);
}

/**
 * Shows git info for `cwd` and keeps it current: git checkout and commit change the branch and
 * the dirty state, not the folder, so it looks again when a pane of the active tab is back at a
 * prompt. A pane in another tab cannot have changed what this bar shows. `paneIds` is the active
 * tab's session ids joined with "|". Returns the unsubscribe.
 */
export function followGit(cwd: string, paneIds: string): () => void {
  const panes = new Set(paneIds.split("|"));
  let stopped = false;
  void refreshGit(cwd);
  const unlisten = onPaneIdle((sessionId) => {
    // After `cd` the prompt's OSC 7 and its idle mark arrive together: wait for the effect that
    // follows the new folder to replace this one, rather than look up the folder just left.
    if (panes.has(sessionId)) queueMicrotask(() => { if (!stopped) void refreshGit(cwd); });
  });
  return () => { stopped = true; unlisten(); };
}
