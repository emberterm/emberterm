import { listSavedPanes, savedLayout, type SavedNode, type SavedPane, type SavedTab } from "../stores/sessionSnapshot.js";
import { clampRatio, type PaneNode } from "../terminal/paneTree.js";
import { pushToast, restoreCustomTitle, setTabPanes } from "../stores/app.js";
import { HISTORY_MAX } from "../utils/history.js";
import type { PaneLabel } from "./focusedPane.js";

export type Started = { ok: true; id: string } | { ok: false; error: unknown };
/** `panes` are in the order of `listSavedPanes`. */
export interface StartedTab { tab: SavedTab; panes: Started[] }

function settle(p: Promise<string>): Promise<Started> {
  return p.then((id) => ({ ok: true as const, id }), (error: unknown) => ({ ok: false as const, error }));
}

/** Starts every pane of a saved tab at once; a failed pane is reported, not thrown. */
export async function startSavedTab(tab: SavedTab, spawn: (pane: SavedPane) => Promise<string>): Promise<StartedTab> {
  return { tab, panes: await Promise.all(listSavedPanes(savedLayout(tab)).map((p) => settle(spawn(p)))) };
}

/**
 * Starts every pane of every saved tab at once: each shell start is a blocking call in the
 * backend (14 ms for Git Bash, 50 ms for pwsh), so one after another kept the splash up for the
 * sum. The result keeps the saved order whatever order the shells came up in.
 */
export function startSavedTabs(tabs: SavedTab[], spawn: (pane: SavedPane) => Promise<string>): Promise<StartedTab[]> {
  return Promise.all(tabs.map((t) => startSavedTab(t, spawn)));
}

/** The saved tree with the started sessions in it; a pane that failed leaves its space to its neighbour. */
function startedNode(node: SavedNode, started: Iterator<Started>, describe: (savedProfileId?: string) => PaneLabel): PaneNode | null {
  if ("pane" in node) {
    const s: Started = started.next().value;
    if (!s.ok) return null;
    return { kind: "pane", sessionId: s.id, ...describe(node.pane.profile_id), history: node.pane.history?.slice(-HISTORY_MAX) };
  }
  const first = startedNode(node.split.first, started, describe);
  const second = startedNode(node.split.second, started, describe);
  if (!first || !second) return first ?? second;
  // The file can be edited by hand: any other direction is side by side, and a divider stays reachable.
  const direction = node.split.direction === "vertical" ? "vertical" : "horizontal";
  return { kind: "split", direction, ratio: clampRatio(node.split.ratio), first, second };
}

/**
 * Adds a saved tab whose shells were started, with its splits, custom title and history. `open`
 * adds the tab for its first pane (by its saved profile id); `describe` resolves a saved profile
 * id the way the spawn did. Null when no pane started.
 */
export function addStartedTab(
  { tab, panes }: StartedTab,
  open: (sessionId: string, profileId?: string) => string,
  describe: (savedProfileId?: string) => PaneLabel,
): string | null {
  const layout = savedLayout(tab);
  const first = panes.findIndex((p) => p.ok);
  const main = panes[first];
  if (!main?.ok) {
    pushToast(`Failed to open tab: ${(panes[0] as { error: unknown }).error}`);
    return null;
  }
  const id = open(main.id, listSavedPanes(layout)[first].profile_id);
  if (tab.custom_title && tab.title) restoreCustomTitle(id, tab.title);
  for (const p of panes) if (!p.ok) pushToast(`Failed to open pane: ${p.error}`);
  const tree = startedNode(layout, panes.values(), describe);
  if (tree) setTabPanes(id, tree);
  return id;
}
