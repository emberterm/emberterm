// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { flushSync, mount, unmount } from "svelte";

vi.mock("./Grid.svelte", async () => await import("./testing/GridStub.svelte"));
vi.mock("../session/previewActions.js", () => ({ previewFromTerminal: vi.fn() }));

import { gridLog } from "./testing/GridStub.svelte";
import TabPane from "./TabPane.svelte";
import type { Tab } from "../stores/app.js";

let host: HTMLElement;
let component: ReturnType<typeof mount> | undefined;

const noop = () => {};

function show(tab: Tab) {
  const props = $state({
    tab, isActive: true, onExit: noop, onSplitExit: noop, onCloseSplit: noop,
    onPaneCwd: noop, onPaneCommand: noop, onPaneTitle: noop,
  });
  component = mount(TabPane, { target: host, props });
  flushSync();
  return props;
}

const primaryEl = () => host.querySelector('[data-session="s1"]');

beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  gridLog.mounted.length = 0;
  gridLog.destroyed.length = 0;
});

afterEach(() => {
  if (component) unmount(component);
  component = undefined;
  host.remove();
});

describe("TabPane", () => {
  it("keeps the primary terminal mounted when the tab is split and unsplit", () => {
    const tab = { id: "t1", sessionId: "s1" } as Tab;
    const props = show(tab);
    const first = primaryEl();
    expect(first).not.toBeNull();

    props.tab = { ...tab, splitSessionId: "s2", splitDirection: "horizontal" };
    flushSync();
    expect(host.querySelector('[data-session="s2"]')).not.toBeNull();
    expect(primaryEl()).toBe(first);

    props.tab = { ...tab, splitSessionId: "s2", splitDirection: "vertical" };
    flushSync();
    expect(primaryEl()).toBe(first);

    props.tab = tab;
    flushSync();
    expect(host.querySelector('[data-session="s2"]')).toBeNull();
    expect(primaryEl()).toBe(first);

    expect(gridLog.mounted).toEqual(["s1", "s2"]);
    expect(gridLog.destroyed).toEqual(["s2"]);
  });
});
