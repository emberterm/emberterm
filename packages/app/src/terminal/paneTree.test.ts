import { describe, it, expect } from "vitest";
import { findPane, listPanes, mainPane, neighbourOf, patchPane, removePane, setRatio, splitPane, type Pane, type PaneNode } from "./paneTree.js";

const pane = (sessionId: string): Pane => ({ kind: "pane", sessionId });
const ids = (node: PaneNode | null) => (node ? listPanes(node).map((p) => p.sessionId) : null);

/** a | (b over (c | d)) */
const uneven = (): PaneNode => {
  let root: PaneNode = splitPane(pane("a"), "a", "horizontal", pane("b"));
  root = splitPane(root, "b", "vertical", pane("c"));
  return splitPane(root, "c", "horizontal", pane("d"));
};

describe("paneTree", () => {
  it("lists the panes in order and finds one", () => {
    expect(ids(uneven())).toEqual(["a", "b", "c", "d"]);
    expect(mainPane(uneven()).sessionId).toBe("a");
    expect(findPane(uneven(), "c")).toEqual(pane("c"));
    expect(findPane(uneven(), "nope")).toBeUndefined();
  });

  it("splits a pane in half, the new one after it", () => {
    expect(splitPane(pane("a"), "a", "vertical", pane("b"))).toEqual(
      { kind: "split", direction: "vertical", ratio: 0.5, first: pane("a"), second: pane("b") });
    expect(ids(splitPane(uneven(), "a", "vertical", pane("x")))).toEqual(["a", "x", "b", "c", "d"]);
  });

  it("gives a removed pane's space to its neighbour", () => {
    expect(ids(removePane(uneven(), "c"))).toEqual(["a", "b", "d"]);
    expect(removePane(uneven(), "a")).toEqual((uneven() as { second: PaneNode }).second);
    expect(removePane(pane("a"), "a")).toBeNull();
  });

  it("returns the same tree when nothing changes", () => {
    const root = uneven();
    expect(splitPane(root, "nope", "vertical", pane("x"))).toBe(root);
    expect(removePane(root, "nope")).toBe(root);
    expect(patchPane(root, "nope", (p) => ({ ...p, cwd: "/" }))).toBe(root);
    expect(patchPane(root, "c", (p) => p)).toBe(root);
    expect(setRatio(root, "", 0.5)).toBe(root);
  });

  it("changes one pane and keeps the other branches", () => {
    const root = uneven() as Extract<PaneNode, { kind: "split" }>;
    const next = patchPane(root, "a", (p) => ({ ...p, cwd: "/d" })) as typeof root;
    expect(findPane(next, "a")!.cwd).toBe("/d");
    expect(next.second).toBe(root.second);
  });

  it("moves the divider at a path, within limits", () => {
    const at = (path: string, ratio: number) => JSON.stringify(setRatio(uneven(), path, ratio)).match(/"ratio":[\d.]+/g);
    expect(at("", 0.3)).toEqual(['"ratio":0.3', '"ratio":0.5', '"ratio":0.5']);
    expect(at("22", 0.99)).toEqual(['"ratio":0.5', '"ratio":0.5', '"ratio":0.9']);
    expect(at("2", 0)).toEqual(['"ratio":0.5', '"ratio":0.1', '"ratio":0.5']);
  });
});

describe("neighbourOf", () => {
  it("is the nearest pane of the part that takes the space", () => {
    const near = (id: string) => neighbourOf(uneven(), id)?.sessionId;
    expect([near("a"), near("b"), near("c"), near("d")]).toEqual(["b", "c", "d", "c"]);
    expect(neighbourOf(pane("a"), "a")).toBeUndefined();
    expect(near("nope")).toBeUndefined();
  });
});
