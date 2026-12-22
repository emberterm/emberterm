// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { mount, unmount } from "svelte";

vi.mock("../ipc/client.js", () => ({
  configGet: vi.fn(async () => ({})),
  configUpdate: vi.fn(async () => ({})),
  profileList: vi.fn(async () => []),
  detectBuiltinProfiles: vi.fn(async () => []),
  fontList: vi.fn(async () => []),
  sessionBusy: vi.fn(async () => false),
  sshHosts: vi.fn(async () => []),
  workspaceList: vi.fn(async () => ({ workspaces: [], warnings: [] })),
  releasesFetch: vi.fn(async () => []),
}));

import { forgetPaneCapture, registerPaneCapture } from "../session/copyLast.js";
import SettingsPanel from "../settings/SettingsPanel.svelte";
import { activeTabId, addTab, addPane, setFocusedPane, tabs } from "../stores/app.js";
import CommandPalette from "./CommandPalette.svelte";

let host: HTMLElement;
let mounted: ReturnType<typeof mount>[];
let shells: Record<string, HTMLTextAreaElement>;

const settings = $state({ open: false, onClose: () => { settings.open = false; } });
const props = $state({
  open: false,
  onClose: () => { props.open = false; },
  onCopyLastOutput: vi.fn(),
  onOpenSettings: () => { settings.open = true; },
  // Like App: the shell starts first, and its terminal takes focus once it is there.
  onNewTab: async () => { await tick(); addTab("new", "bash", "bash", "bash"); addShell("new"); shells.new.focus(); },
});

const tick = () => new Promise((r) => setTimeout(r));
const focused = () => document.activeElement as HTMLElement;
const palette = () => host.querySelector<HTMLElement>('[aria-label="Command palette"]');
const input = () => host.querySelector<HTMLInputElement>(".palette-input")!;
const item = (label: string) => [...host.querySelectorAll<HTMLElement>('[role="option"]')].find((o) => o.textContent!.includes(label))!;

async function press(key: string) {
  const e = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  focused().dispatchEvent(e);
  await tick();
  return e;
}

/** A stand-in for a terminal: what matters is that its textarea takes focus and says so. */
function addShell(id: string) {
  const el = document.body.appendChild(document.createElement("textarea"));
  el.addEventListener("focus", () => setFocusedPane(id));
  registerPaneCapture(id, { capture: () => ({ mode: "fallback", command: null, lines: [] }), focus: () => el.focus(), size: () => null, jump: () => false });
  shells[id] = el;
}

beforeEach(async () => {
  props.open = settings.open = false;
  props.onCopyLastOutput.mockClear();
  shells = {};
  tabs.set([]);
  activeTabId.set(null);
  addTab("left", "bash", "bash", "bash"); addPane("left", "horizontal", { sessionId: "right" });
  addShell("left");
  addShell("right");
  shells.right.focus();
  host = document.body.appendChild(document.createElement("div"));
  mounted = [mount(CommandPalette, { target: host, props }), mount(SettingsPanel, { target: host, props: settings })]; // App's order
  await tick();
  expect(focused()).toBe(shells.right); // a closed palette leaves focus alone
  props.open = true;
  await vi.waitFor(() => expect(focused()).toBe(input()));
});

afterEach(async () => {
  for (const c of mounted) await unmount(c);
  for (const id of Object.keys(shells)) forgetPaneCapture(id);
  document.body.replaceChildren();
});

describe("CommandPalette: focus goes back to the pane it came from", () => {
  it("on Escape", async () => {
    await press("Escape");
    expect(palette()).toBeNull();
    expect(focused()).toBe(shells.right);
  });

  it("on a click outside", async () => {
    input().blur(); // a real click on the overlay does this first
    host.querySelector<HTMLElement>(".palette-overlay")!.click();
    await tick();
    expect(palette()).toBeNull();
    expect(focused()).toBe(shells.right);
  });

  it("when the shortcut closes it", async () => {
    props.open = false; // App toggles the prop, without onClose
    await tick();
    expect(focused()).toBe(shells.right);
  });

  it("on a click on an entry", async () => {
    item("Copy last command + output").focus();
    item("Copy last command + output").click();
    await tick();
    expect(props.onCopyLastOutput).toHaveBeenCalledWith(false);
    expect(focused()).toBe(shells.right);
  });

  it("on Enter, which is kept from the shell", async () => {
    input().value = "copy last";
    input().dispatchEvent(new Event("input", { bubbles: true }));
    await tick();
    const enter = await press("Enter");
    expect(props.onCopyLastOutput).toHaveBeenCalledWith(false);
    expect(focused()).toBe(shells.right);
    // Focus moves during the keydown, so its default action (a keypress) would land in the terminal.
    expect(enter.defaultPrevented).toBe(true);
  });
});

describe("CommandPalette: focus stays where the entry put it", () => {
  it("in Settings", async () => {
    item("Open Settings").click();
    await tick();
    expect(focused().getAttribute("aria-label")).toBe("Search settings");
  });

  it("in a new tab", async () => {
    item("New tab").click();
    await vi.waitFor(() => expect(shells.new).toBeDefined());
    await tick();
    expect(focused()).toBe(shells.new);
  });
});
