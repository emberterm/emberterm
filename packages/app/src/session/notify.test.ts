// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { get } from "svelte/store";

const show = vi.hoisted(() => vi.fn(async (..._: string[]) => {}));
const busy = vi.hoisted(() => vi.fn(async (_: string) => true));
vi.mock("../ipc/client.js", () => ({ notificationShow: show, sessionBusy: busy, configGet: vi.fn(), configUpdate: vi.fn(), profileList: vi.fn() }));

import { addTab, activateTab, removeTab, setTabSplit, tabs, toasts } from "../stores/app.js";
import { attention } from "../stores/attention.js";
import { reportCommandDone } from "../stores/commandDone.js";
import { forgetPane, markPaneBusy } from "../stores/paneBusy.js";
import { terminalConfig } from "../stores/terminalConfigStore.js";
import { registerPaneCapture, setFocusedPane } from "./copyLast.js";
import { bellRang, followAttention, jumpToAttention, programAsks } from "./notify.js";

let inFront = true;
let stop: () => void;
let first: string, second: string;
const settle = () => vi.advanceTimersByTime(1);
const asking = () => [...get(attention)].map(([id, a]) => `${id}${a.seen ? " seen" : ""}`);
const done = (sessionId: string, exitCode: number, durationMs: number | null) => reportCommandDone({ sessionId, exitCode, durationMs, command: "x" });

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(document, "hasFocus").mockImplementation(() => inFront);
  inFront = true;
  show.mockClear();
  busy.mockClear();
  busy.mockResolvedValue(true);
  tabs.set([]);
  toasts.set([]);
  attention.set(new Map());
  terminalConfig.update((c) => ({ ...c, notifyOnRequest: true, notifyOnFinish: true, notifyFinishSeconds: 10 }));
  first = addTab("s1", "one");
  setTabSplit(first, "s1b", "horizontal");
  second = addTab("s2", "claude");
  activateTab(first);
  setFocusedPane("s1");
  for (const id of ["s1", "s1b", "s2"]) registerPaneCapture(id, { capture: vi.fn(), focus: () => setFocusedPane(id), jump: () => true });
  stop = followAttention();
  settle();
});
// Closing the tabs also drops the rate limits, which outlive a test in this module.
afterEach(() => { tabs.set([]); settle(); stop(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe("where the pane is", () => {
  it("does nothing for the pane in use", () => {
    programAsks("s1", "hi");
    expect(asking()).toEqual([]);
    expect(show).not.toHaveBeenCalled();
  });

  it("marks a visible pane that is not focused, until it is", () => {
    programAsks("s1b", "hi");
    expect(asking()).toEqual(["s1b seen"]);
    setFocusedPane("s1b");
    settle();
    expect(asking()).toEqual([]);
  });

  it("badges a hidden tab until it is viewed", () => {
    programAsks("s2", "hi");
    expect(asking()).toEqual(["s2"]);
    expect(show).not.toHaveBeenCalled();
    activateTab(second);
    settle();
    expect(asking()).toEqual([]);
  });

  it("keeps the ring, not the badge, on the other pane of a tab that is viewed", () => {
    activateTab(second);
    setFocusedPane("s2");
    settle();
    programAsks("s1", "hi");
    activateTab(first);
    setFocusedPane("s1");
    setFocusedPane("s1b"); // both terminals of a shown tab take focus, the last one keeps it
    settle();
    expect(asking()).toEqual(["s1 seen"]);
  });

  it("also shows a desktop notification while the window is in the background, even for the focused pane", () => {
    inFront = false;
    programAsks("s1", "Allow this?");
    expect(show).toHaveBeenCalledExactlyOnceWith("s1", "EmberTerm · one", "Allow this?");
    expect(asking()).toEqual(["s1"]);
    inFront = true;
    window.dispatchEvent(new Event("focus"));
    settle();
    expect(asking()).toEqual([]);
  });
});

it("shows at most one desktop notification per pane every 5 seconds, and wakes the tabs once", () => {
  inFront = false;
  const seen = vi.fn();
  const off = attention.subscribe(seen);
  seen.mockClear();
  for (let i = 0; i < 1000; i++) programAsks("s2", `n ${i}`);
  expect(show).toHaveBeenCalledTimes(1);
  expect(seen).toHaveBeenCalledTimes(1);
  programAsks("s1", "another pane");
  expect(show).toHaveBeenCalledTimes(2);
  vi.advanceTimersByTime(5000);
  programAsks("s2", "later");
  expect(show).toHaveBeenCalledTimes(3);
  off();
});

describe("long commands", () => {
  it("reports one that ran long enough, with its result", () => {
    inFront = false;
    done("s2", 1, 134_000);
    expect(show).toHaveBeenCalledWith("s2", "EmberTerm · claude", "Failed (exit 1) after 2 m 14 s");
  });
  it("stays quiet for a short one, an unknown duration, or when it is off", () => {
    done("s2", 0, 9_999);
    done("s2", 0, null);
    terminalConfig.update((c) => ({ ...c, notifyOnFinish: false }));
    done("s2", 0, 60_000);
    expect(asking()).toEqual([]);
  });
});

describe("the bell", () => {
  afterEach(() => { forgetPane("s2"); });

  it("counts while a command runs", async () => {
    markPaneBusy("s2", true);
    await bellRang("s2");
    expect(asking()).toEqual(["s2"]);
  });
  it("is ignored at the prompt", async () => {
    vi.advanceTimersByTime(1000);
    markPaneBusy("s2", false);
    await bellRang("s2");
    expect(asking()).toEqual([]);
  });
  it("does not check the process tree for every ring", async () => {
    vi.advanceTimersByTime(1000);
    busy.mockResolvedValue(false);
    for (let i = 0; i < 100; i++) await bellRang("s2");
    expect(busy).toHaveBeenCalledTimes(1);
  });
});

it("shows nothing when requests are off", async () => {
  terminalConfig.update((c) => ({ ...c, notifyOnRequest: false }));
  inFront = false;
  programAsks("s2", "hi");
  await bellRang("s2");
  expect(asking()).toEqual([]);
  expect(show).not.toHaveBeenCalled();
});

describe("jumpToAttention", () => {
  it("goes to the pane that asked last, then to the one before", () => {
    programAsks("s1b", "a");
    programAsks("s2", "b");
    programAsks("s1b", "a again");
    jumpToAttention();
    vi.advanceTimersByTime(5);
    expect(asking()).toEqual(["s2"]);
    jumpToAttention();
    vi.advanceTimersByTime(5);
    expect(asking()).toEqual([]);
    expect(get(tabs).find((t) => t.isActive)?.id).toBe(second);
  });
  it("says so when no pane asks", () => {
    jumpToAttention();
    expect(get(toasts).map((t) => t.message)).toEqual(["No pane needs you"]);
  });
});

it("forgets a pane whose tab was closed", () => {
  programAsks("s2", "hi");
  removeTab(second);
  settle();
  expect(asking()).toEqual([]);
});
