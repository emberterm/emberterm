import { describe, it, expect, vi, beforeEach } from "vitest";
import { get } from "svelte/store";

const { spawnPane, sessionClose, removeOutputSink } = vi.hoisted(() => ({
  spawnPane: vi.fn(), sessionClose: vi.fn(async () => {}), removeOutputSink: vi.fn(),
}));
vi.mock("./spawnPane.js", () => ({ spawnPane }));
vi.mock("../ipc/client.js", () => ({ profileList: vi.fn(), sessionBusy: vi.fn(), sessionClose }));
vi.mock("../terminal/outputSink.js", () => ({ removeOutputSink }));

import { addPane, addTab, focusedPane, setPaneCwd, tabs, toasts } from "../stores/app.js";
import { listPanes } from "../terminal/paneTree.js";
import { registerPaneCapture } from "./copyLast.js";
import { movePaneFocus, splitFocusedPane } from "./focusedPane.js";

const describePane = (id?: string) => ({ profileId: id ?? "default", title: `${id}`, shell: "sh" });
const measured = (id: string, cols: number) => registerPaneCapture(id, {
  capture: vi.fn(), focus: vi.fn(), jump: () => true,
  size: () => ({ cols, rows: 40, width: cols * 8 + 16, height: 736, gridWidth: cols * 8, gridHeight: 720 }),
});
const ids = () => listPanes(get(tabs)[0].panes).map((p) => p.sessionId);
const messages = () => get(toasts).map((t) => t.message);

beforeEach(() => {
  tabs.set([]);
  toasts.set([]);
  vi.clearAllMocks();
  spawnPane.mockResolvedValue("new");
  addTab("a", "bash", "bash", "gitbash");
  addPane("a", "horizontal", { sessionId: "b", profileId: "pwsh" });
  setPaneCwd("b", "C:\\api");
  measured("a", 100);
  measured("b", 100);
});

describe("splitFocusedPane", () => {
  it("splits the focused pane, with its shell and folder", async () => {
    await splitFocusedPane("vertical", describePane);
    expect(spawnPane).toHaveBeenCalledExactlyOnceWith("pwsh", "C:\\api");
    expect(get(tabs)[0].panes).toMatchObject({ second: { kind: "split", direction: "vertical", first: { sessionId: "b" }, second: { sessionId: "new" } } });
    expect(focusedPane(get(tabs)[0]).sessionId).toBe("new");
  });

  it("does not hand the folder to another shell, which may write paths another way", async () => {
    await splitFocusedPane("vertical", describePane, "wsl");
    expect(spawnPane).toHaveBeenCalledExactlyOnceWith("wsl", undefined);
  });

  it("refuses a pane that is too small, with one message however often it is asked", async () => {
    measured("b", 40);
    await splitFocusedPane("horizontal", describePane);
    await splitFocusedPane("horizontal", describePane);
    expect(spawnPane).not.toHaveBeenCalled();
    expect(messages()).toEqual(["This pane is too small to split"]);
  });

  it("ignores a second split while the first one starts", async () => {
    await Promise.all([splitFocusedPane("vertical", describePane), splitFocusedPane("vertical", describePane)]);
    expect(spawnPane).toHaveBeenCalledOnce();
  });

  it("closes the new shell when the pane it was for is gone", async () => {
    spawnPane.mockImplementation(async () => { tabs.set([]); return "new"; });
    await splitFocusedPane("vertical", describePane);
    expect(sessionClose).toHaveBeenCalledWith("new");
    expect(removeOutputSink).toHaveBeenCalledWith("new");
  });

  it("reports a shell that did not start, and can split again", async () => {
    spawnPane.mockRejectedValueOnce("no shell");
    await splitFocusedPane("vertical", describePane);
    expect(messages()).toEqual(["Failed to split pane: no shell"]);
    await splitFocusedPane("vertical", describePane);
    expect(ids()).toEqual(["a", "b", "new"]);
  });
});

describe("movePaneFocus", () => {
  it("moves to the pane on that side and stays at the edge", () => {
    movePaneFocus("left");
    expect(focusedPane(get(tabs)[0]).sessionId).toBe("a");
    movePaneFocus("left");
    movePaneFocus("up");
    expect(focusedPane(get(tabs)[0]).sessionId).toBe("a");
  });
});
