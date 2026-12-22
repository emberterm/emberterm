export type SplitDirection = "horizontal" | "vertical";

export interface Pane {
  kind: "pane";
  sessionId: string;
  profileId?: string;
  cwd?: string;
  /** What the shell calls itself; the tab shows it while the pane has focus. */
  title?: string;
  shell?: string;
  /** Last commands typed here, newest last (saved with the session). */
  history?: string[];
}

export interface Split {
  kind: "split";
  /** "horizontal" puts the panes side by side. */
  direction: SplitDirection;
  /** Share of the space that `first` gets. */
  ratio: number;
  first: PaneNode;
  second: PaneNode;
}

/** A tab's panes. Every function here returns the same object when nothing changes, so stores can compare. */
export type PaneNode = Pane | Split;

export const clampRatio = (ratio: number): number => Math.max(0.1, Math.min(0.9, ratio));

/** Left to right, top to bottom within each split. Splitting or removing a pane never reorders the others. */
export function listPanes(node: PaneNode): Pane[] {
  return node.kind === "pane" ? [node] : [...listPanes(node.first), ...listPanes(node.second)];
}

/** The first pane. */
export function mainPane(node: PaneNode): Pane {
  return node.kind === "pane" ? node : mainPane(node.first);
}

export function findPane(node: PaneNode, sessionId: string): Pane | undefined {
  if (node.kind === "pane") return node.sessionId === sessionId ? node : undefined;
  return findPane(node.first, sessionId) ?? findPane(node.second, sessionId);
}

function withChildren(node: Split, first: PaneNode, second: PaneNode): Split {
  return first === node.first && second === node.second ? node : { ...node, first, second };
}

function replacePane(node: PaneNode, sessionId: string, fn: (pane: Pane) => PaneNode): PaneNode {
  if (node.kind === "pane") return node.sessionId === sessionId ? fn(node) : node;
  return withChildren(node, replacePane(node.first, sessionId, fn), replacePane(node.second, sessionId, fn));
}

export function patchPane(node: PaneNode, sessionId: string, fn: (pane: Pane) => Pane): PaneNode {
  return replacePane(node, sessionId, fn);
}

/** Halves a pane's space; the new pane goes to its right or below it. */
export function splitPane(node: PaneNode, sessionId: string, direction: SplitDirection, added: Pane): PaneNode {
  return replacePane(node, sessionId, (pane) => ({ kind: "split", direction, ratio: 0.5, first: pane, second: added }));
}

/** The nearest pane of the part that takes the space when this one closes; undefined when it is alone. */
export function neighbourOf(node: PaneNode, sessionId: string): Pane | undefined {
  if (node.kind === "pane") return undefined;
  const { first, second } = node;
  if (first.kind === "pane" && first.sessionId === sessionId) return mainPane(second);
  if (second.kind === "pane" && second.sessionId === sessionId) return listPanes(first).at(-1);
  return neighbourOf(first, sessionId) ?? neighbourOf(second, sessionId);
}

/** Its neighbour takes the space; null when it was the only pane. */
export function removePane(node: PaneNode, sessionId: string): PaneNode | null {
  if (node.kind === "pane") return node.sessionId === sessionId ? null : node;
  const first = removePane(node.first, sessionId);
  const second = removePane(node.second, sessionId);
  return first && second ? withChildren(node, first, second) : (first ?? second);
}

/** Moves the divider of the split at `path`: "1" for first and "2" for second, from the root (""). */
export function setRatio(node: PaneNode, path: string, ratio: number): PaneNode {
  if (node.kind === "pane") return node;
  if (path === "") {
    const next = clampRatio(ratio);
    return next === node.ratio ? node : { ...node, ratio: next };
  }
  const rest = path.slice(1);
  return path[0] === "1"
    ? withChildren(node, setRatio(node.first, rest, ratio), node.second)
    : withChildren(node, node.first, setRatio(node.second, rest, ratio));
}
