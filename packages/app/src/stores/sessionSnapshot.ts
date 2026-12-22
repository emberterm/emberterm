import type { Tab } from "./app.js";
import { listPanes, type Pane, type PaneNode, type SplitDirection } from "../terminal/paneTree.js";

// Mirrors packages/desktop/src/session_store.rs (snake_case on purpose: it is the file format).
export interface SavedPane { profile_id?: string; cwd?: string; history?: string[] }
export interface SavedSplit { direction: SplitDirection; pane: SavedPane }
export type SavedNode =
  | { pane: SavedPane }
  | { split: { direction: SplitDirection; ratio: number; first: SavedNode; second: SavedNode } };
export interface SavedTab {
  title?: string;
  custom_title: boolean;
  /** The first two panes, for an EmberTerm up to 1.5.1, which does not know `layout`. */
  pane: SavedPane;
  split?: SavedSplit;
  /** Every pane of a split tab, with the divider positions. */
  layout?: SavedNode;
}
export interface SavedSession { version: 1; active_tab: number; tabs: SavedTab[] }

function savedPane({ profileId, cwd, history }: Pane): SavedPane {
  const p: SavedPane = {};
  if (profileId) p.profile_id = profileId;
  if (cwd) p.cwd = cwd;
  if (history?.length) p.history = history;
  return p;
}

function savedNode(node: PaneNode): SavedNode {
  if (node.kind === "pane") return { pane: savedPane(node) };
  const { direction, ratio, first, second } = node;
  return { split: { direction, ratio, first: savedNode(first), second: savedNode(second) } };
}

/** The direction of the split between the first two panes. */
function firstDirection(node: PaneNode): SplitDirection {
  if (node.kind === "pane") return "horizontal";
  return node.first.kind === "split" ? firstDirection(node.first) : node.direction;
}

export function toSnapshot(tabs: Tab[]): SavedSession {
  const saved = tabs.map((t): SavedTab => {
    const [first, second] = listPanes(t.panes);
    const s: SavedTab = { custom_title: t.customTitle, pane: savedPane(first) };
    if (t.customTitle) s.title = t.title;
    if (second) {
      s.split = { direction: firstDirection(t.panes), pane: savedPane(second) };
      s.layout = savedNode(t.panes);
    }
    return s;
  });
  return { version: 1, active_tab: Math.max(0, tabs.findIndex((t) => t.isActive)), tabs: saved };
}

/** A saved tab's panes, also from a file without `layout`. */
export function savedLayout({ pane, split, layout }: SavedTab): SavedNode {
  if (layout) return layout;
  if (!split) return { pane };
  return { split: { direction: split.direction, ratio: 0.5, first: { pane }, second: { pane: split.pane } } };
}

export function listSavedPanes(node: SavedNode): SavedPane[] {
  return "pane" in node ? [node.pane] : [...listSavedPanes(node.split.first), ...listSavedPanes(node.split.second)];
}

export function clampActiveTab(s: SavedSession): number {
  return Math.min(Math.max(0, s.active_tab), Math.max(0, s.tabs.length - 1));
}
