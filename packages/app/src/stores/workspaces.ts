import { writable } from "svelte/store";
import { workspaceList, type Workspace } from "../ipc/client.js";
import { formatWarning } from "../utils/warnings.js";
import { pushToast } from "./app.js";

/** The saved workspaces as of the last time the palette opened. */
export const workspaces = writable<Workspace[]>([]);

/** Reads the files again; one that was moved aside because it is broken is told in a toast. */
export async function refreshWorkspaces(): Promise<void> {
  try {
    const list = await workspaceList();
    workspaces.set(list.workspaces);
    list.warnings.forEach((w) => pushToast(formatWarning(w)));
  } catch (e) {
    console.error("workspaces", e);
  }
}

export const tabCount = (n: number): string => `${n} ${n === 1 ? "tab" : "tabs"}`;
