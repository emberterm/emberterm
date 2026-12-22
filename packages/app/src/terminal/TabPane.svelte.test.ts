// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { flushSync, mount, unmount } from "svelte";

vi.mock("./Grid.svelte", async () => await import("./testing/GridStub.svelte"));
vi.mock("../session/previewActions.js", () => ({ previewFromTerminal: vi.fn() }));

import { gridLog } from "./testing/GridStub.svelte";
import TabPane from "./TabPane.svelte";
import type { Tab } from "../stores/app.js";
import { removePane, splitPane, type Pane, type PaneNode } from "./paneTree.js";

let host: HTMLElement;
let component: ReturnType<typeof mount> | undefined;

const noop = () => {};
const pane = (sessionId: string): Pane => ({ kind: "pane", sessionId });
const tabWith = (panes: PaneNode) => ({ id: "t1", panes, focusedId: "s1" }) as Tab;
const onClosePane = vi.fn();
const onRatio = vi.fn();

function show(panes: PaneNode) {
  const props = $state({
    tab: tabWith(panes), isActive: true, onPaneExit: noop, onClosePane, onRatio,
    onPaneCwd: noop, onPaneCommand: noop, onPaneTitle: noop,
  });
  component = mount(TabPane, { target: host, props });
  flushSync();
  return (next: PaneNode) => { props.tab = tabWith(next); flushSync(); };
}

const el = (id: string) => host.querySelector(`[data-session="${id}"]`);
const dividers = () => [...host.querySelectorAll<HTMLElement>('[role="separator"]')];

beforeEach(() => {
  host = document.body.appendChild(document.createElement("div"));
  gridLog.mounted.length = 0;
  gridLog.destroyed.length = 0;
  onClosePane.mockClear();
  onRatio.mockClear();
});

afterEach(() => {
  if (component) unmount(component);
  component = undefined;
  host.remove();
});

describe("TabPane", () => {
  it("never remounts or moves a terminal when panes come and go around it", () => {
    let panes: PaneNode = pane("s1");
    const update = show(panes);
    const first = el("s1");
    // A terminal taken out of the page, even to be put back, shows up as a removed node.
    const observer = new MutationObserver(() => {});
    observer.observe(host, { childList: true, subtree: true });

    update(panes = splitPane(panes, "s1", "horizontal", pane("s2")));
    const second = el("s2");
    update(panes = splitPane(panes, "s1", "vertical", pane("s3")));
    update(panes = splitPane(panes, "s2", "vertical", pane("s4")));
    update(panes = removePane(panes, "s3")!);
    update(removePane(panes, "s4")!);

    const removed = observer.takeRecords().flatMap((r) => [...r.removedNodes]);
    expect(removed.length).toBeGreaterThan(0); // s3 and s4
    expect(removed.some((n) => n.contains(first) || n.contains(second))).toBe(false);
    expect([el("s1"), el("s2")]).toEqual([first, second]);
    expect(gridLog.mounted).toEqual(["s1", "s2", "s3", "s4"]);
    expect(gridLog.destroyed).toEqual(["s3", "s4"]);
  });

  it("keeps the remaining terminal when the first pane goes", () => {
    const panes = splitPane(pane("s1"), "s1", "horizontal", pane("s2"));
    const update = show(panes);
    const second = el("s2");
    update(removePane(panes, "s1")!);
    expect(el("s2")).toBe(second);
    expect(dividers()).toEqual([]);
  });

  it("marks the focused pane, but not a pane that is alone", () => {
    const update = show(pane("s1"));
    expect(host.querySelector(".focused")).toBeNull();
    update(splitPane(pane("s1"), "s1", "horizontal", pane("s2")));
    expect([...host.querySelectorAll(".focused")].map((p) => p.contains(el("s1")))).toEqual([true]);
  });

  it("has a close button on every pane of a split tab", () => {
    show(splitPane(pane("s1"), "s1", "horizontal", pane("s2")));
    const buttons = host.querySelectorAll<HTMLButtonElement>('[aria-label="Close pane"]');
    expect(buttons).toHaveLength(2);
    buttons[1].click();
    expect(onClosePane).toHaveBeenCalledWith("s2");
  });

  it("moves a divider with the arrow keys", () => {
    show(splitPane(splitPane(pane("s1"), "s1", "horizontal", pane("s2")), "s2", "vertical", pane("s3")));
    const press = (d: HTMLElement, key: string) => d.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    press(dividers()[0], "ArrowRight");
    press(dividers()[1], "ArrowUp");
    expect(onRatio.mock.calls).toEqual([["", 0.55], ["2", 0.45]]);
    expect(dividers()[1].getAttribute("aria-orientation")).toBe("horizontal");
  });
});
