import { describe, it, expect, vi, beforeEach } from "vitest";
import { get } from "svelte/store";

const { ended, closeWindow, during } = vi.hoisted(() => ({
  ended: [] as string[],
  closeWindow: vi.fn(async () => {}),
  during: { close: async (_id: string) => {} },
}));
vi.mock("../ipc/client.js", () => ({ sessionClose: async (id: string) => { ended.push(id); await during.close(id); } }));
vi.mock("./closeWindow.js", () => ({ closeWindowWhenEmpty: closeWindow }));

import { activeTabId, addTab, setTabSplit, tabs } from "../stores/app.js";
import { closeTab, endPane, paneExited, sessionsOf } from "./closePanes.js";

let split: string;
let other: string;

beforeEach(() => {
  tabs.set([]);
  ended.length = 0;
  closeWindow.mockClear();
  during.close = async () => {};
  other = addTab("o", "other");
  split = addTab("a", "split");
  setTabSplit(split, "b", "horizontal");
});

describe("closing panes", () => {
  it("lists the sessions of a tab", () => {
    expect(sessionsOf(split)).toEqual(["a", "b"]);
    expect(sessionsOf("gone")).toEqual([]);
  });

  it("closes one pane and keeps the tab", async () => {
    await endPane("b");
    expect(ended).toEqual(["b"]);
    expect(sessionsOf(split)).toEqual(["a"]);
  });

  it("closes every pane with the tab, and the window with the last tab", async () => {
    await closeTab(split);
    expect(ended).toEqual(["a", "b"]);
    expect(closeWindow).not.toHaveBeenCalled();
    await closeTab(other);
    expect(closeWindow).toHaveBeenCalledOnce();
  });

  it("closes the tab when its main pane exits, and only the pane when another one does", async () => {
    await paneExited("b");
    expect(sessionsOf(split)).toEqual(["a"]);
    await paneExited("a");
    expect(get(tabs).map((t) => t.id)).toEqual([other]);
    await paneExited("a"); // a late event
    expect(get(tabs)).toHaveLength(1);
  });

  // The backend reports an exit for a session the app closed itself, too.
  it("removes a tab once when its own exits arrive while it closes", async () => {
    during.close = async (id) => { during.close = async () => {}; await paneExited(id); };
    await closeTab(split);
    expect(get(tabs).map((t) => t.id)).toEqual([other]);
    expect(get(activeTabId)).toBe(other);
  });
});
