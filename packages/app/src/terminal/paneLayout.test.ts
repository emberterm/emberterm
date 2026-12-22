import { describe, it, expect } from "vitest";
import { DIVIDER_PX, layoutPanes, ratioAt, rectStyle, type Box, type Rect } from "./paneLayout.js";
import { splitPane, type Pane, type PaneNode } from "./paneTree.js";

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
