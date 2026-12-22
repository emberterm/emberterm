import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { get } from "svelte/store";
import {
  tabs,
  toasts,
  pushToast,
  dismissToast,
  noteOutput,
  addTab,
  removeTab,
  activateTab,
  setTabTitle,
  setPaneCwd,
  pushPaneCommand,
  setTabPanes,
  restoreCustomTitle,
  renameTab,
  addPane,
  focusedPane,
  setFocusedPane,
  closePane,
  setPaneRatio,
  moveTab,
  activeTab,
  activeCwd,
  openPreview,
  closePreview,
  previewBack,
  previewForward,
  setPreviewSize,
  paneContext,
} from "./app.js";
import { findPane, listPanes, mainPane } from "../terminal/paneTree.js";

beforeEach(() => {
  tabs.set([]);
});

// ── Tab management ────────────────────────────────────────────────────────────

describe("tabs", () => {
  it("addTab creates an active tab", () => {
    const id = addTab("s1", "Shell");
    const ts = get(tabs);
    expect(ts).toHaveLength(1);
    expect(ts[0].id).toBe(id);
    expect(ts[0].isActive).toBe(true);
    expect(ts[0].title).toBe("Shell");
    expect(mainPane(ts[0].panes).sessionId).toBe("s1");
  });

  it("second addTab deactivates the first", () => {
    addTab("s1", "Tab 1");
    addTab("s2", "Tab 2");
    const ts = get(tabs);
    expect(ts[0].isActive).toBe(false);
    expect(ts[1].isActive).toBe(true);
  });

  it("activateTab switches active state", () => {
    const id1 = addTab("s1", "Tab 1");
    addTab("s2", "Tab 2");
    activateTab(id1);
    const ts = get(tabs);
    expect(ts.find((t) => t.id === id1)?.isActive).toBe(true);
    expect(ts.find((t) => t.id !== id1)?.isActive).toBe(false);
  });

  it("removeTab removes and activates neighbour", () => {
    const id1 = addTab("s1", "Tab 1");
    addTab("s2", "Tab 2");
    removeTab(id1);
    const ts = get(tabs);
    expect(ts).toHaveLength(1);
    expect(ts[0].isActive).toBe(true);
  });

  it("setTabTitle updates by sessionId", () => {
    addTab("s1", "Shell");
    setTabTitle("s1", "My Process");
    expect(get(tabs)[0].title).toBe("My Process");
  });

  it("setPaneCwd updates cwd", () => {
    addTab("s1", "Shell");
    setPaneCwd("s1", "/home/user");
    expect(mainPane(get(tabs)[0].panes).cwd).toBe("/home/user");
  });

  it("renameTab updates title by tabId", () => {
    const id = addTab("s1", "Shell");
    renameTab(id, "My Tab");
    expect(get(tabs)[0].title).toBe("My Tab");
  });

  it("renameTab ignores blank names", () => {
    const id = addTab("s1", "Shell");
    renameTab(id, "   ");
    expect(get(tabs)[0].title).toBe("Shell");
  });
});

// ── Derived stores ────────────────────────────────────────────────────────────

describe("derived stores", () => {
  it("activeTab reflects the active tab", () => {
    const id1 = addTab("s1", "First");
    addTab("s2", "Second");
    activateTab(id1);
    expect(get(activeTab)?.id).toBe(id1);
  });

  it("activeCwd follows the active tab's cwd", () => {
    addTab("s1", "Shell");
    setPaneCwd("s1", "/projects/foo");
    expect(get(activeCwd)).toBe("/projects/foo");
  });
});

// ── Split pane ────────────────────────────────────────────────────────────────

describe("split pane", () => {
  it("addPane splits the given pane", () => {
    const tabId = addTab("s1", "Shell");
    addPane("s1", "horizontal", { sessionId: "s2" });
    const t = get(tabs).find((t) => t.id === tabId)!;
    expect(t.panes).toMatchObject({ kind: "split", direction: "horizontal", first: { sessionId: "s1" }, second: { sessionId: "s2" } });
  });

  it("closePane leaves the other pane", () => {
    const tabId = addTab("s1", "Shell");
    addPane("s1", "vertical", { sessionId: "s2" });
    closePane("s2");
    expect(get(tabs)[0].panes).toMatchObject({ kind: "pane", sessionId: "s1" });
  });

  it("closePane leaves a tab's only pane to removeTab", () => {
    addTab("s1", "Shell");
    closePane("s1");
    expect(get(tabs)).toHaveLength(1);
  });

  it("setPaneRatio moves the divider", () => {
    const tabId = addTab("s1", "Shell");
    addPane("s1", "vertical", { sessionId: "s2" });
    setPaneRatio(tabId, "", 0.3);
    expect(get(tabs)[0].panes).toMatchObject({ ratio: 0.3 });
  });

  it("other tabs are unaffected by addPane", () => {
    const t1 = addTab("s1", "Tab 1");
    const t2 = addTab("s2", "Tab 2");
    addPane("s1", "horizontal", { sessionId: "s3" });
    const tab2 = get(tabs).find((t) => t.id === t2)!;
    expect(listPanes(tab2.panes)).toHaveLength(1);
  });
});

describe("the focused pane", () => {
  const tab = () => get(tabs)[0];
  beforeEach(() => {
    addTab("s1", "Git Bash", "bash", "git-bash");
    setPaneCwd("s1", "/d/api");
    addPane("s1", "horizontal", { sessionId: "s2", title: "PowerShell", shell: "pwsh", profileId: "pwsh" });
    addPane("s2", "vertical", { sessionId: "s3", title: "WSL", shell: "wsl" });
  });

  it("is the newest one, and gives the tab its title, shell and folder", () => {
    expect(focusedPane(tab()).sessionId).toBe("s3");
    expect(tab()).toMatchObject({ title: "WSL", shell: "wsl" });
    setFocusedPane("s1");
    expect(tab()).toMatchObject({ title: "Git Bash", shell: "bash" });
    expect(get(activeCwd)).toBe("/d/api");
  });

  it("keeps the title another pane set for when it gets focus", () => {
    setTabTitle("s2", "vim");
    expect(tab().title).toBe("WSL");
    setFocusedPane("s2");
    expect(tab().title).toBe("vim");
  });

  it("does not change the name of a renamed tab", () => {
    renameTab(tab().id, "api");
    setFocusedPane("s2");
    expect(tab()).toMatchObject({ title: "api", shell: "pwsh" });
  });

  it("goes to the pane that takes the space when it closes, and stays when another closes", () => {
    closePane("s1");
    expect(focusedPane(tab()).sessionId).toBe("s3");
    closePane("s3");
    expect(focusedPane(tab()).sessionId).toBe("s2");
    expect(tab().title).toBe("PowerShell");
  });

  it("does not touch the store when it is focused again", () => {
    const before = get(tabs);
    setFocusedPane("s3");
    setFocusedPane("nope");
    expect(get(tabs)).toBe(before);
  });
});

// ── Drag to reorder ───────────────────────────────────────────────────────────

describe("moveTab", () => {
  it("moves a tab to the end of the list", () => {
    const t1 = addTab("s1", "A");
    const t2 = addTab("s2", "B");
    const t3 = addTab("s3", "C");
    moveTab(t1, 2);
    expect(get(tabs).map((t) => t.id)).toEqual([t2, t3, t1]);
  });

  it("moves a tab to the start of the list", () => {
    const t1 = addTab("s1", "A");
    const t2 = addTab("s2", "B");
    const t3 = addTab("s3", "C");
    moveTab(t3, 0);
    expect(get(tabs).map((t) => t.id)).toEqual([t3, t1, t2]);
  });

  it("clamps an out-of-range index to the ends", () => {
    const t1 = addTab("s1", "A");
    const t2 = addTab("s2", "B");
    moveTab(t1, 99);
    expect(get(tabs).map((t) => t.id)).toEqual([t2, t1]);
    moveTab(t1, -5);
    expect(get(tabs).map((t) => t.id)).toEqual([t1, t2]);
  });

  it("keeps the active tab active", () => {
    const t1 = addTab("s1", "A");
    addTab("s2", "B");
    moveTab(t1, 1);
    expect(get(tabs).filter((t) => t.isActive).map((t) => t.id)).toHaveLength(1);
  });

  it("noop when the tab is already there", () => {
    const t1 = addTab("s1", "A");
    const t2 = addTab("s2", "B");
    moveTab(t1, 0);
    expect(get(tabs).map((t) => t.id)).toEqual([t1, t2]);
  });

  it("noop when tabId not found", () => {
    const t1 = addTab("s1", "A");
    moveTab("nonexistent", 0);
    expect(get(tabs).map((t) => t.id)).toEqual([t1]);
  });
});

describe("toasts", () => {
  it("pushToast adds and auto-dismisses", () => {
    vi.useFakeTimers();
    pushToast("hello", 1000);
    expect(get(toasts).map((t) => t.message)).toEqual(["hello"]);
    vi.advanceTimersByTime(1000);
    expect(get(toasts)).toEqual([]);
    vi.useRealTimers();
  });
  it("dismissToast removes by id", () => {
    const id = pushToast("bye");
    dismissToast(id);
    expect(get(toasts).find((t) => t.id === id)).toBeUndefined();
  });
});

describe("pane cwd and custom titles", () => {
  it("setPaneCwd updates the primary or the split pane", () => {
    const id = addTab("s1", "bash", "bash", "git-bash");
    addPane("s1", "vertical", { sessionId: "s2", profileId: "wsl" });
    setPaneCwd("s1", "/d/a");
    setPaneCwd("s2", "/home/b");
    const t = get(tabs).find((x) => x.id === id)!;
    expect(listPanes(t.panes)).toMatchObject([{ cwd: "/d/a", profileId: "git-bash" }, { cwd: "/home/b", profileId: "wsl" }]);
  });

  it("shell titles do not override a renamed tab", () => {
    const id = addTab("s3", "bash");
    renameTab(id, "api");
    setTabTitle("s3", "vim");
    const t = get(tabs).find((x) => x.id === id)!;
    expect(t.title).toBe("api");
    expect(t.customTitle).toBe(true);
  });

  it("restoreCustomTitle sets the title and marks it custom", () => {
    const id = addTab("s6", "bash");
    restoreCustomTitle(id, "work");
    const t = get(tabs).find((x) => x.id === id)!;
    expect(t.title).toBe("work");
    expect(t.customTitle).toBe(true);
  });
});

describe("no-op updates keep tab identity", () => {
  it("setTabTitle with an unchanged title keeps the tab object", () => {
    addTab("s9", "bash");
    const before = get(tabs)[0];
    setTabTitle("s9", "bash");
    expect(get(tabs)[0]).toBe(before);
  });
  it("setPaneCwd with an unchanged cwd keeps the tab object", () => {
    addTab("s10", "bash");
    setPaneCwd("s10", "/d/x");
    const before = get(tabs)[0];
    setPaneCwd("s10", "/d/x");
    expect(get(tabs)[0]).toBe(before);
  });
});

describe("background output indicators", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const two = () => {
    const a = addTab("sa", "a");
    const b = addTab("sb", "b"); // b is active
    return { a, b };
  };
  const tabOf = (id: string) => get(tabs).find((x) => x.id === id)!;

  it("marks an inactive tab busy and unread, and clears busy after 1.5 s of silence", () => {
    const { a } = two();
    noteOutput("sa", true);
    expect(tabOf(a).isBusy).toBe(true);
    expect(tabOf(a).hasUnread).toBe(true);
    vi.advanceTimersByTime(1499);
    expect(tabOf(a).isBusy).toBe(true);
    vi.advanceTimersByTime(1);
    expect(tabOf(a).isBusy).toBe(false);
    expect(tabOf(a).hasUnread).toBe(true); // unread stays until the tab is viewed
  });

  it("new output restarts the silence timer", () => {
    const { a } = two();
    noteOutput("sa", true);
    vi.advanceTimersByTime(1000);
    noteOutput("sa", true);
    vi.advanceTimersByTime(1000);
    expect(tabOf(a).isBusy).toBe(true);
    vi.advanceTimersByTime(500);
    expect(tabOf(a).isBusy).toBe(false);
  });

  it("startup output shows busy but does not count as unread", () => {
    const { a } = two();
    noteOutput("sa", false);
    expect(tabOf(a).isBusy).toBe(true);
    expect(tabOf(a).hasUnread).toBe(false);
  });

  it("never marks the active tab", () => {
    const { b } = two();
    noteOutput("sb", true);
    expect(tabOf(b).isBusy).toBe(false);
    expect(tabOf(b).hasUnread).toBe(false);
  });

  it("maps output from a split pane to its tab", () => {
    const { a } = two();
    addPane("sa", "vertical", { sessionId: "sa-split" });
    noteOutput("sa-split", true);
    expect(tabOf(a).hasUnread).toBe(true);
  });

  it("repeated output leaves the tab object untouched", () => {
    const { a } = two();
    noteOutput("sa", true);
    const before = tabOf(a);
    noteOutput("sa", true);
    expect(tabOf(a)).toBe(before);
  });

  it("viewing a tab clears its unread flag", () => {
    const { a } = two();
    noteOutput("sa", true);
    activateTab(a);
    expect(tabOf(a).hasUnread).toBe(false);
  });
});

describe("pane command history", () => {
  const get0 = () => get(tabs)[0];

  it("pushPaneCommand records for the pane and for the split", () => {
    const id = addTab("s1", "bash");
    addPane("s1", "vertical", { sessionId: "s2" });
    pushPaneCommand("s1", "ls");
    pushPaneCommand("s2", "pwd");
    expect(listPanes(get0().panes).map((p) => p.history)).toEqual([["ls"], ["pwd"]]);
  });

  it("ignores filtered commands without notifying the store", () => {
    addTab("s1", "bash");
    const before = get0();
    pushPaneCommand("s1", " hidden");
    pushPaneCommand("s1", "export TOKEN=x");
    expect(get0()).toBe(before);
  });

  it("drops a consecutive duplicate without notifying the store", () => {
    addTab("s1", "bash");
    pushPaneCommand("s1", "ls");
    const before = get0();
    pushPaneCommand("s1", "ls");
    expect(get0()).toBe(before);
  });

  it("keeps the newest 10", () => {
    addTab("s1", "bash");
    for (let i = 0; i < 12; i++) pushPaneCommand("s1", `c${i}`);
    expect(mainPane(get0().panes).history).toHaveLength(10);
    expect(mainPane(get0().panes).history![0]).toBe("c2");
  });

  it("setTabPanes puts a restored tab's panes in place", () => {
    const id = addTab("s1", "bash");
    const panes = { kind: "pane" as const, sessionId: "s1", history: ["x"] };
    setTabPanes(id, panes);
    expect(get0().panes).toBe(panes);
  });
});

// ── Markdown preview ──────────────────────────────────────────────────────────

describe("preview state", () => {
  const first = () => get(tabs)[0];

  it("opens, navigates and closes a preview on one tab", () => {
    const id = addTab("s1", "bash");
    openPreview(id, "D:\a.md");
    openPreview(id, "D:\b.md");
    expect(first().preview?.history).toEqual(["D:\a.md", "D:\b.md"]);
    previewBack(id);
    expect(first().preview?.index).toBe(0);
    previewForward(id);
    expect(first().preview?.index).toBe(1);
    setPreviewSize(id, 4096);
    expect(first().preview?.size).toBe(4096);
    closePreview(id);
    expect(first().preview).toBeUndefined();
  });

  it("leaves other tabs alone", () => {
    const a = addTab("s1", "a");
    addTab("s2", "b");
    openPreview(a, "D:\a.md");
    expect(get(tabs)[1].preview).toBeUndefined();
  });

  it("removing the tab removes its preview", () => {
    const id = addTab("s1", "bash");
    openPreview(id, "D:\a.md");
    removeTab(id);
    expect(get(tabs)).toEqual([]);
  });

  it("paneContext resolves the primary and the split pane", () => {
    const id = addTab("s1", "bash", "bash", "git-bash");
    setPaneCwd("s1", "/d/api");
    addPane("s1", "horizontal", { sessionId: "s2", profileId: "wsl" });
    setPaneCwd("s2", "/home/me");
    expect(paneContext("s1")).toEqual({ tabId: id, profileId: "git-bash", cwd: "/d/api" });
    expect(paneContext("s2")).toEqual({ tabId: id, profileId: "wsl", cwd: "/home/me" });
    expect(paneContext("nope")).toBeNull();
  });
});

describe("a pane on an SSH host", () => {
  it("does not take the remote folder for a local one", () => {
    tabs.set([]);
    const id = addTab("ssh-1", "prod-db", "ssh", "ssh:prod-db");
    addPane("ssh-1", "horizontal", { sessionId: "s2", profileId: "gitbash" });
    setPaneCwd("ssh-1", "/srv/app");
    setPaneCwd("s2", "/d/api");
    expect(findPane(get(tabs)[0].panes, "s2")!.cwd).toBe("/d/api");
    expect(findPane(get(tabs)[0].panes, "ssh-1")!.cwd).toBeUndefined();
  });
});
