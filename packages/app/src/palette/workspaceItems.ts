import type { Workspace } from "../ipc/client.js";
import { tabCount } from "../stores/workspaces.js";

export interface PaletteItem {
  id: string;
  label: string;
  section: string;
  kind: "command" | "profile" | "theme";
  shortcut?: string;
  badge?: string;
  /** Not in the list until the user searches. */
  searchOnly?: boolean;
  action: () => void;
}

interface Actions {
  save: () => void;
  open: (w: Workspace) => void;
  remove: (w: Workspace) => void;
  /** Keeps the palette open with this search text. */
  search: (query: string) => void;
}

const DELETE = "Delete workspace: ";

/** The palette's workspace entries. Deleting one takes a second step, so it is not beside opening it. */
export function workspaceItems(workspaces: Workspace[], on: Actions): PaletteItem[] {
  const entry = (id: string, label: string, action: () => void): PaletteItem =>
    ({ id: `workspace.${id}`, label, section: "Workspaces", kind: "command", action });
  const items = workspaces.map((w) =>
    entry(`open.${w.id}`, `Open workspace: ${w.name} (${tabCount(w.tabs.length)})`, () => on.open(w)));
  items.push(entry("save", "Save tabs as workspace…", on.save));
  if (workspaces.length === 0) return items;
  items.push(entry("delete", "Delete workspace…", () => on.search(DELETE)));
  for (const w of workspaces) {
    items.push({ ...entry(`delete.${w.id}`, `${DELETE}${w.name}…`, () => on.remove(w)), searchOnly: true });
  }
  return items;
}
