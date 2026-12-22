import { describe, it, expect } from "vitest";
import { toSnapshot, clampActiveTab, savedLayout, type SavedSession } from "./sessionSnapshot.js";
import type { Tab } from "./app.js";
import { splitPane, setRatio, type Pane } from "../terminal/paneTree.js";

const pane = (over: Partial<Pane> = {}): Pane => ({ kind: "pane", sessionId: "s", ...over });
const tab = (over: Partial<Tab>): Tab => ({
  id: "t", panes: pane(), focusedId: "s", title: "bash", customTitle: false,
  isActive: false, hasUnread: false, isBusy: false, ...over,
});

describe("toSnapshot", () => {
  it("captures panes, splits, divider positions, custom titles and the active index", () => {
    const wsl = pane({ sessionId: "s2", profileId: "wsl", cwd: "/home/me" });
    const split = setRatio(splitPane(pane({ profileId: "pwsh", cwd: "D:/x" }), "s", "vertical", wsl), "", 0.3);
    const snap = toSnapshot([
      tab({ id: "a", panes: pane({ profileId: "git-bash", cwd: "/d/api" }), title: "api", customTitle: true }),
      tab({ id: "b", isActive: true, panes: split }),
    ]);
    const [first, second] = [{ profile_id: "pwsh", cwd: "D:/x" }, { profile_id: "wsl", cwd: "/home/me" }];
    expect(snap).toEqual({
      version: 1,
      active_tab: 1,
      tabs: [
        { title: "api", custom_title: true, pane: { profile_id: "git-bash", cwd: "/d/api" } },
        { custom_title: false, pane: first, split: { direction: "vertical", pane: second },
          layout: { split: { direction: "vertical", ratio: 0.3, first: { pane: first }, second: { pane: second } } } },
      ],
    });
  });

  it("writes the first two panes of a larger tab for an older EmberTerm", () => {
    let panes = splitPane(pane({ cwd: "/a" }), "s", "horizontal", pane({ sessionId: "c", cwd: "/c" }));
    panes = splitPane(panes, "s", "vertical", pane({ sessionId: "b", cwd: "/b" }));
    const [saved] = toSnapshot([tab({ panes })]).tabs;
    expect(saved.pane).toEqual({ cwd: "/a" });
    expect(saved.split).toEqual({ direction: "vertical", pane: { cwd: "/b" } });
  });

  it("omits unknown fields instead of writing undefined", () => {
    const snap = toSnapshot([tab({ isActive: true })]);
    expect(snap.tabs[0]).toEqual({ custom_title: false, pane: {} });
    expect(JSON.stringify(snap)).not.toContain("undefined");
  });

  it("uses 0 when no tab is active and handles empty lists", () => {
    expect(toSnapshot([tab({})]).active_tab).toBe(0);
    expect(toSnapshot([])).toEqual({ version: 1, active_tab: 0, tabs: [] });
  });
});

describe("toSnapshot history", () => {
  it("writes history for the pane and the split only when non-empty", () => {
    const two = (a: string[], b: string[]) => tab({ panes: splitPane(pane({ history: a }), "s", "horizontal", pane({ sessionId: "s2", history: b })) });
    const snap = toSnapshot([two(["ls", "pwd"], ["git status"]), two([], [])]);
    expect(snap.tabs[0].pane.history).toEqual(["ls", "pwd"]);
    expect(snap.tabs[0].split!.pane.history).toEqual(["git status"]);
    expect(JSON.stringify(snap.tabs[1])).not.toContain("history");
  });
});

describe("savedLayout", () => {
  const split = { direction: "vertical" as const, pane: { cwd: "/b" } };
  it("builds one from a file without a layout, as 1.5.1 writes it", () => {
    expect(savedLayout({ custom_title: false, pane: { cwd: "/a" } })).toEqual({ pane: { cwd: "/a" } });
    expect(savedLayout({ custom_title: false, pane: { cwd: "/a" }, split })).toEqual(
      { split: { direction: "vertical", ratio: 0.5, first: { pane: { cwd: "/a" } }, second: { pane: { cwd: "/b" } } } });
  });
  it("prefers the layout", () => {
    const layout = { pane: { cwd: "/c" } };
    expect(savedLayout({ custom_title: false, pane: { cwd: "/a" }, split, layout })).toBe(layout);
  });
});

describe("clampActiveTab", () => {
  const s = (active: number, n: number): SavedSession =>
    ({ version: 1, active_tab: active, tabs: Array.from({ length: n }, () => ({ custom_title: false, pane: {} })) });
  it("clamps out-of-range indices", () => {
    expect(clampActiveTab(s(5, 2))).toBe(1);
    expect(clampActiveTab(s(-1, 2))).toBe(0);
    expect(clampActiveTab(s(1, 2))).toBe(1);
  });
});

describe("toSnapshot and the preview panel", () => {
  it("does not save an open preview", () => {
    const plain = tab({ id: "a", panes: pane({ profileId: "pwsh", cwd: "D:/x" }) });
    const withPreview = { ...plain, preview: { history: ["D:\\a.md"], index: 0, size: 12 } };
    expect(toSnapshot([withPreview])).toEqual(toSnapshot([plain]));
  });
});
