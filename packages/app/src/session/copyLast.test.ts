import { describe, it, expect, vi, beforeEach } from "vitest";
import { get } from "svelte/store";

vi.mock("../ipc/client.js", () => ({ profileList: vi.fn(), sessionBusy: vi.fn() }));

import { profileList, sessionBusy, type Profile } from "../ipc/client.js";
import { splitPane } from "../terminal/paneTree.js";
import { activeTab, activeTabId, addTab, setPaneCwd, setTabSplit, tabs, toasts } from "../stores/app.js";
import { forgetPane, markPaneBusy } from "../stores/paneBusy.js";
import {
  copiedMessage,
  copyFocusedPaneLastOutput,
  copyLastOutput,
  focusCurrentPane,
  forgetPaneCapture,
  registerPaneCapture,
  setFocusedPane,
  targetSession,
} from "./copyLast.js";
import type { Capture } from "../terminal/lastOutput.js";

const gitBash: Profile = { id: "git-bash", name: "Git Bash", shell: "bash", args: [], cwd: "~", env: {} };
const marksCapture: Capture = {
  mode: "marks",
  command: "cf workers list",
  lines: ["~/api $ cf workers list", "Error: token=abc12345xyz"],
};

const writeText = vi.fn();
const messages = () => get(toasts).map((t) => t.message);
const fakePane = (c: Capture) => ({ capture: vi.fn((_busy: boolean) => c), focus: vi.fn(), jump: () => true });

beforeEach(() => {
  tabs.set([]);
  activeTabId.set(null);
  toasts.set([]);
  writeText.mockReset().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  vi.mocked(profileList).mockReset().mockResolvedValue([gitBash]);
  vi.mocked(sessionBusy).mockReset().mockResolvedValue(false);
  for (const id of ["s1", "s2"]) {
    forgetPane(id);
    forgetPaneCapture(id);
  }
  addTab("s1", "bash", "bash", "git-bash");
  setPaneCwd("s1", "/d/api");
});

describe("copiedMessage", () => {
  it("says how many lines were copied and how many values were masked", () => {
    expect(copiedMessage({ mode: "marks", outputLines: 4, masked: 0, raw: false })).toBe("Copied last command + 4 lines · masked 0 values");
    expect(copiedMessage({ mode: "marks", outputLines: 1, masked: 1, raw: false })).toBe("Copied last command + 1 line · masked 1 value");
  });
  it("says so when nothing was masked on purpose", () => {
    expect(copiedMessage({ mode: "marks", outputLines: 4, masked: 0, raw: true })).toBe("Copied last command + 4 lines · not masked");
  });
  it("tells the user when there were no command marks", () => {
    expect(copiedMessage({ mode: "fallback", outputLines: 60, masked: 2, raw: false })).toBe(
      "No command marks here: copied the last 60 lines · masked 2 values",
    );
    expect(copiedMessage({ mode: "fallback", outputLines: 60, masked: 0, raw: true })).toBe(
      "No command marks here: copied the last 60 lines · not masked",
    );
  });
});

describe("targetSession", () => {
  const tab = { panes: splitPane({ kind: "pane", sessionId: "p" }, "p", "horizontal", { kind: "pane", sessionId: "q" }) };
  it("uses the focused pane when it belongs to the tab", () => {
    expect(targetSession(tab, "q")).toBe("q");
    expect(targetSession(tab, "p")).toBe("p");
  });
  it("falls back to the tab's primary pane when the focused pane is elsewhere or unknown", () => {
    expect(targetSession(tab, "other-tab")).toBe("p");
    expect(targetSession(tab, null)).toBe("p");
  });
  it("is null without a tab", () => {
    expect(targetSession(null, "q")).toBeNull();
  });
});

describe("copyLastOutput", () => {
  it("copies the header, the command and the masked output, and says what it did", async () => {
    registerPaneCapture("s1", fakePane(marksCapture));
    await copyLastOutput("s1", { raw: false });
    expect(writeText).toHaveBeenCalledWith("Git Bash · /d/api\n$ cf workers list\nError: token=••••");
    expect(messages()).toEqual(["Copied last command + 1 line · masked 1 value"]);
  });

  it("keeps the secret and says so for the raw variant", async () => {
    registerPaneCapture("s1", fakePane(marksCapture));
    await copyLastOutput("s1", { raw: true });
    expect(writeText).toHaveBeenCalledWith("Git Bash · /d/api\n$ cf workers list\nError: token=abc12345xyz");
    expect(messages()).toEqual(["Copied last command + 1 line · not masked"]);
  });

  it("passes the shell's own busy answer to the capture", async () => {
    const pane = fakePane(marksCapture);
    registerPaneCapture("s1", pane);
    markPaneBusy("s1", true);
    await copyLastOutput("s1", { raw: false });
    expect(pane.capture).toHaveBeenCalledWith(true);
  });

  it("asks the process-tree check when the shell reports nothing, and treats a failed check as idle", async () => {
    const pane = fakePane(marksCapture);
    registerPaneCapture("s1", pane);
    vi.mocked(sessionBusy).mockResolvedValue(true);
    await copyLastOutput("s1", { raw: false });
    expect(pane.capture).toHaveBeenLastCalledWith(true);
    vi.mocked(sessionBusy).mockRejectedValue(new Error("gone"));
    await copyLastOutput("s1", { raw: false });
    expect(pane.capture).toHaveBeenLastCalledWith(false);
  });

  it("copies the screen and says marks were missing in fallback mode", async () => {
    registerPaneCapture("s1", fakePane({ mode: "fallback", command: null, lines: ["a", "b"] }));
    await copyLastOutput("s1", { raw: false });
    expect(writeText).toHaveBeenCalledWith("Git Bash · /d/api\na\nb");
    expect(messages()).toEqual(["No command marks here: copied the last 2 lines · masked 0 values"]);
  });

  it("uses a generic shell name when the profile is unknown or cannot be listed, and no folder part without a folder", async () => {
    registerPaneCapture("s1", fakePane({ mode: "fallback", command: null, lines: ["a"] }));
    vi.mocked(profileList).mockResolvedValue([]);
    await copyLastOutput("s1", { raw: false });
    expect(writeText).toHaveBeenLastCalledWith("Shell · /d/api\na");
    vi.mocked(profileList).mockRejectedValue(new Error("down"));
    await copyLastOutput("s1", { raw: false });
    expect(writeText).toHaveBeenLastCalledWith("Shell · /d/api\na");

    addTab("s2", "bash", "bash", "git-bash");
    registerPaneCapture("s2", fakePane({ mode: "fallback", command: null, lines: ["b"] }));
    vi.mocked(profileList).mockResolvedValue([gitBash]);
    await copyLastOutput("s2", { raw: false });
    expect(writeText).toHaveBeenLastCalledWith("Git Bash\nb");
  });

  it("says there is nothing to copy for an empty capture or an unknown pane, and copies nothing", async () => {
    registerPaneCapture("s1", fakePane({ mode: "fallback", command: null, lines: [] }));
    await copyLastOutput("s1", { raw: false });
    await copyLastOutput("nope", { raw: false });
    expect(writeText).not.toHaveBeenCalled();
    expect(messages()).toEqual(["Nothing to copy yet", "Nothing to copy yet"]);
  });

  it("reports a clipboard failure instead of claiming success", async () => {
    registerPaneCapture("s1", fakePane(marksCapture));
    writeText.mockRejectedValue(new Error("denied"));
    await copyLastOutput("s1", { raw: false });
    expect(messages()).toHaveLength(1);
    expect(messages()[0].startsWith("Could not copy:")).toBe(true);
  });
});

describe("copyFocusedPaneLastOutput", () => {
  it("copies the focused pane's output, or the tab's primary pane when the focused one is not in this tab", async () => {
    registerPaneCapture("s1", fakePane(marksCapture));
    setFocusedPane("not-in-this-tab");
    await copyFocusedPaneLastOutput({ raw: false });
    expect(writeText).toHaveBeenCalledTimes(1);
    setFocusedPane("s1");
    await copyFocusedPaneLastOutput({ raw: false });
    expect(writeText).toHaveBeenCalledTimes(2);
  });

  it("says there is nothing to copy without an active tab", async () => {
    activeTabId.set(null);
    tabs.set([]);
    await copyFocusedPaneLastOutput({ raw: false });
    expect(messages()).toEqual(["Nothing to copy yet"]);
  });
});

describe("focusCurrentPane", () => {
  it("focuses the pane last typed in, or the active tab's primary pane when that one is elsewhere", () => {
    const [s1, s2] = [fakePane(marksCapture), fakePane(marksCapture)];
    registerPaneCapture("s1", s1);
    registerPaneCapture("s2", s2);
    setFocusedPane("s2");
    focusCurrentPane();
    expect(s2.focus).not.toHaveBeenCalled();
    expect(s1.focus).toHaveBeenCalledTimes(1);
    setTabSplit(get(activeTab)!.id, "s2", "horizontal");
    focusCurrentPane();
    expect(s2.focus).toHaveBeenCalledTimes(1);
  });
});
