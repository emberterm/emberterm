import { describe, it, expect } from "vitest";
import { DIVIDER_PX, fitsSplit, layoutPanes, paneTowards, ratioAt, rectStyle, type Box, type PaneDirection, type Rect } from "./paneLayout.js";
import { setRatio, splitPane, type Pane, type PaneNode } from "./paneTree.js";

const pane = (sessionId: string): Pane => ({ kind: "pane", sessionId });
const W = 1005, H = 605;
const px = (r: Rect): Box => {
  const v = (l: { pct: number; px: number }, size: number) => Math.round(((l.pct / 100) * size + l.px) * 100) / 100;
  return { left: v(r.left, W), top: v(r.top, H), width: v(r.width, W), height: v(r.height, H) };
};
const panes = (root: PaneNode) => Object.fromEntries(layoutPanes(root).panes.map((p) => [p.pane.sessionId, px(p.rect)]));
const nested = () => splitPane(splitPane(pane("a"), "a", "horizontal", pane("b")), "b", "vertical", pane("c"));

describe("layoutPanes", () => {
  it("gives a single pane everything", () => {
    const { panes: [only], dividers } = layoutPanes(pane("a"));
    expect(dividers).toEqual([]);
    expect(rectStyle(only.rect)).toBe("left:calc(0% + 0px);top:calc(0% + 0px);width:calc(100% + 0px);height:calc(100% + 0px)");
  });

  it("puts the divider between the two halves", () => {
    const root = splitPane(pane("a"), "a", "horizontal", pane("b"));
    expect(panes(root)).toEqual({ a: { left: 0, top: 0, width: 500, height: H }, b: { left: 505, top: 0, width: 500, height: H } });
    const [d] = layoutPanes(root).dividers;
    expect(px(d.rect)).toEqual({ left: 500, top: 0, width: DIVIDER_PX, height: H });
    expect({ path: d.path, direction: d.direction, ratio: d.ratio }).toEqual({ path: "", direction: "horizontal", ratio: 0.5 });
  });

  it("nests, so an uneven layout covers the tab without overlap", () => {
    expect(panes(nested())).toEqual({
      a: { left: 0, top: 0, width: 500, height: 605 },
      b: { left: 505, top: 0, width: 500, height: 300 },
      c: { left: 505, top: 305, width: 500, height: 300 },
    });
    const { dividers } = layoutPanes(nested());
    expect(dividers.map((d) => d.path)).toEqual(["", "2"]);
    expect(px(dividers[1].area)).toEqual({ left: 505, top: 0, width: 500, height: 605 });
  });
});

describe("ratioAt", () => {
  it("is the pointer's share of the area its divider splits", () => {
    const [outer, inner] = layoutPanes(nested()).dividers;
    const box = { left: 100, top: 50, width: W, height: H };
    expect(ratioAt(outer, box, 100 + W / 4, 0)).toBeCloseTo(0.25);
    expect(ratioAt(inner, box, 0, 50 + H * 0.75)).toBeCloseTo(0.75);
  });
});

describe("paneTowards", () => {
  /** a | (b over (c | d)), with b taking 60% of the height */
  const root = () => {
    let r: PaneNode = splitPane(pane("a"), "a", "horizontal", pane("b"));
    r = splitPane(splitPane(r, "b", "vertical", pane("c")), "c", "horizontal", pane("d"));
    return setRatio(r, "2", 0.6);
  };
  const go = (id: string, dir: PaneDirection) => paneTowards(root(), id, dir);

  it("goes to the pane that touches this side, the longest shared edge first", () => {
    expect(go("a", "right")).toBe("b");
    expect(go("b", "left")).toBe("a");
    expect(go("b", "down")).toBe("c"); // c and d share as much: the first one
    expect(go("d", "left")).toBe("c");
    expect(go("d", "up")).toBe("b");
    expect(go("c", "left")).toBe("a");
  });

  it("stays at the edge", () => {
    expect(go("a", "left")).toBeNull();
    expect(go("d", "right")).toBeNull();
    expect(go("a", "down")).toBeNull();
    expect(paneTowards(pane("a"), "a", "right")).toBeNull();
  });
});

describe("fitsSplit", () => {
  // 8 px cells and 18 px rows, 8 px of padding on each side
  const size = (cols: number, rows: number) => ({ cols, rows, width: cols * 8 + 16, height: rows * 18 + 16, gridWidth: cols * 8, gridHeight: rows * 18 });
  it("refuses halves under 20 columns or 5 rows", () => {
    expect(fitsSplit(size(43, 10), "horizontal")).toBe(true);
    expect(fitsSplit(size(42, 10), "horizontal")).toBe(false);
    expect(fitsSplit(size(20, 12), "vertical")).toBe(true);
    expect(fitsSplit(size(20, 11), "vertical")).toBe(false);
  });
});
