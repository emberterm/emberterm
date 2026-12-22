import type { Pane, PaneNode, SplitDirection } from "./paneTree.js";

export const DIVIDER_PX = 5;

/** A CSS length, `calc(pct% + px px)`: rectangles follow the window without being measured. */
export interface Length { pct: number; px: number }
export interface Rect { left: Length; top: Length; width: Length; height: Length }
/** A measured rectangle, in pixels. */
export interface Box { left: number; top: number; width: number; height: number }

export interface PlacedPane { pane: Pane; rect: Rect }
export interface PlacedDivider {
  /** The split it belongs to, as `setRatio` takes it. */
  path: string;
  direction: SplitDirection;
  ratio: number;
  rect: Rect;
  /** The space its split divides. */
  area: Rect;
}
export interface PaneLayout { panes: PlacedPane[]; dividers: PlacedDivider[] }

const add = (a: Length, b: Length): Length => ({ pct: a.pct + b.pct, px: a.px + b.px });
const share = (a: Length, ratio: number): Length => ({ pct: a.pct * ratio, px: a.px * ratio });
const DIVIDER: Length = { pct: 0, px: DIVIDER_PX };
const FULL: Rect = {
  left: { pct: 0, px: 0 }, top: { pct: 0, px: 0 }, width: { pct: 100, px: 0 }, height: { pct: 100, px: 0 },
};

/** Where each pane and each divider of a tab goes. */
export function layoutPanes(node: PaneNode, area: Rect = FULL, path = ""): PaneLayout {
  if (node.kind === "pane") return { panes: [{ pane: node, rect: area }], dividers: [] };
  const [start, size] = node.direction === "horizontal" ? (["left", "width"] as const) : (["top", "height"] as const);
  const free = add(area[size], { pct: 0, px: -DIVIDER_PX });
  const firstSize = share(free, node.ratio);
  const dividerStart = add(area[start], firstSize);
  const first = layoutPanes(node.first, { ...area, [size]: firstSize }, `${path}1`);
  const second = layoutPanes(
    node.second, { ...area, [start]: add(dividerStart, DIVIDER), [size]: share(free, 1 - node.ratio) }, `${path}2`);
  const divider: PlacedDivider = {
    path, direction: node.direction, ratio: node.ratio, area, rect: { ...area, [start]: dividerStart, [size]: DIVIDER },
  };
  return {
    panes: [...first.panes, ...second.panes],
    dividers: [divider, ...first.dividers, ...second.dividers],
  };
}

const css = (l: Length): string => `calc(${l.pct}% + ${l.px}px)`;

export function rectStyle(r: Rect): string {
  return `left:${css(r.left)};top:${css(r.top)};width:${css(r.width)};height:${css(r.height)}`;
}

/** The ratio that puts a dragged divider under the pointer. `box` is the element that holds all panes. */
export function ratioAt(divider: PlacedDivider, box: Box, clientX: number, clientY: number): number {
  const px = (l: Length, total: number) => (l.pct / 100) * total + l.px;
  const { area, direction } = divider;
  return direction === "horizontal"
    ? (clientX - box.left - px(area.left, box.width)) / px(area.width, box.width)
    : (clientY - box.top - px(area.top, box.height)) / px(area.height, box.height);
}

export type PaneDirection = "left" | "right" | "up" | "down";

/** The pane that touches this side of a pane; of several, the one that shares the longest edge. */
export function paneTowards(root: PaneNode, sessionId: string, direction: PaneDirection): string | null {
  // Only what touches what matters, so any size does, as long as no pane in it is thinner than a divider.
  const px = (l: Length) => l.pct * 1e4 + l.px;
  const sideways = direction === "left" || direction === "right";
  const boxes = layoutPanes(root).panes.map(({ pane, rect: { left, top, width, height } }) => {
    const [along, size, across, breadth] = (sideways ? [left, width, top, height] : [top, height, left, width]).map(px);
    return { id: pane.sessionId, start: along, end: along + size, from: across, to: across + breadth };
  });
  const own = boxes.find((b) => b.id === sessionId);
  if (!own) return null;
  const forward = direction === "right" || direction === "down";
  let best: { id: string; shared: number } | null = null;
  for (const b of boxes) {
    const gap = forward ? b.start - own.end : own.start - b.end;
    const shared = Math.min(b.to, own.to) - Math.max(b.from, own.from);
    // Half a pixel of slack: rounding must not decide between two equal edges.
    if (Math.abs(gap - DIVIDER_PX) < 1 && shared > (best?.shared ?? 0) + 0.5) best = { id: b.id, shared };
  }
  return best?.id ?? null;
}

/** A terminal's grid, and its size in pixels with (`width`) and without (`gridWidth`) the padding around it. */
export interface PaneSize { cols: number; rows: number; width: number; height: number; gridWidth: number; gridHeight: number }

const MIN_COLS = 20;
const MIN_ROWS = 5;

/** Whether both halves of a pane would still be a usable terminal. */
export function fitsSplit(s: PaneSize, direction: SplitDirection): boolean {
  const [size, grid, cells, min] = direction === "horizontal"
    ? [s.width, s.gridWidth, s.cols, MIN_COLS]
    : [s.height, s.gridHeight, s.rows, MIN_ROWS];
  const half = (size - DIVIDER_PX) / 2 - (size - grid);
  return Math.floor((half * cells) / grid) >= min;
}
