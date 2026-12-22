// @vitest-environment jsdom
// jsdom does not move focus on Tab, so these tests cover the edges, which the panel handles itself.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { mount, unmount } from "svelte";

vi.mock("../ipc/client.js", () => ({
  configGet: vi.fn(async () => ({ behavior: { default_profile: "bash" } })),
  configUpdate: vi.fn(async () => ({})),
  profileList: vi.fn(async () => [{ id: "bash", name: "Git Bash", shell: "bash.exe", args: [], cwd: "~", env: {} }, { id: "zsh", name: "Zsh", shell: "zsh", args: [], cwd: "~", env: {} }]),
  detectBuiltinProfiles: vi.fn(async () => []),
  fontList: vi.fn(async () => []),
  sessionBusy: vi.fn(async () => false),
}));
vi.mock("@tauri-apps/plugin-dialog", () => ({ open: vi.fn(async () => null) }));
vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn(async () => {}) }));
vi.mock("@tauri-apps/api/app", () => ({ getVersion: vi.fn(async () => "1.2.0") }));
vi.mock("../stores/update.js", async () => {
  const { writable } = await import("svelte/store");
  return { updateState: writable({ kind: "idle" }), checkForUpdate: vi.fn(), installUpdate: vi.fn(), dismissUpdate: vi.fn(), refreshBusyTabs: vi.fn() };
});

import { forgetPaneCapture, registerPaneCapture } from "../session/copyLast.js";
import { activeTabId, addTab, addPane, setFocusedPane, tabs } from "../stores/app.js";
import SettingsPanel from "./SettingsPanel.svelte";

let host: HTMLElement;
let component: ReturnType<typeof mount>;
let shells: Record<string, HTMLTextAreaElement>;
const props = $state({ open: false, onClose: () => { props.open = false; } });

const tick = () => new Promise((r) => setTimeout(r));
const panel = () => host.querySelector<HTMLElement>('[role="dialog"]')!;
const button = (label: string) =>
  [...host.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent?.trim()) === label)!;
const searchBox = () => host.querySelector<HTMLInputElement>('[aria-label="Search settings"]')!;
const focused = () => document.activeElement as HTMLElement;

async function click(label: string) { button(label).click(); await tick(); }
async function type(el: HTMLInputElement | HTMLTextAreaElement, text: string) {
  el.value = text;
  el.dispatchEvent(new Event("input", { bubbles: true }));
  await tick();
}
/** Like a real click, which focuses the button first. */
async function focusAndClick(label: string) { button(label).focus(); await click(label); }
async function press(key: string, shiftKey = false) {
  const e = new KeyboardEvent("keydown", { key, shiftKey, bubbles: true, cancelable: true });
  focused().dispatchEvent(e);
  await tick();
  return e;
}

/** A stand-in for a terminal: what matters is that its textarea takes focus and says so. */
function addShell(id: string) {
  const el = document.body.appendChild(document.createElement("textarea"));
  el.addEventListener("focus", () => setFocusedPane(id));
  registerPaneCapture(id, { capture: () => ({ mode: "fallback", command: null, lines: [] }), focus: () => el.focus(), size: () => null, jump: () => true });
  shells[id] = el;
}

beforeEach(async () => {
  props.open = false;
  shells = {};
  tabs.set([]);
  activeTabId.set(null);
  addTab("left", "bash", "bash", "bash"); addPane("left", "horizontal", { sessionId: "right" });
  addShell("left");
  addShell("right");
  shells.right.focus();
  host = document.body.appendChild(document.createElement("div"));
  component = mount(SettingsPanel, { target: host, props });
  props.open = true;
  await tick();
});

afterEach(async () => {
  await unmount(component);
  for (const id of Object.keys(shells)) forgetPaneCapture(id);
  document.body.replaceChildren();
});

describe("SettingsPanel: focus", () => {
  it("is a named modal dialog that takes focus when it opens", () => {
    expect(panel().getAttribute("aria-modal")).toBe("true");
    expect(panel().getAttribute("aria-label")).toBe("Settings");
    expect(focused()).toBe(searchBox());
  });

  it("closes on Escape right after opening, and gives focus back to the same pane of a split", async () => {
    await press("Escape");
    expect(panel()).toBeNull();
    expect(focused()).toBe(shells.right);
  });

  it("gives focus to the pane, not to the button or palette that opened it", async () => {
    await press("Escape");
    const opener = document.body.appendChild(document.createElement("button"));
    opener.focus();
    props.open = true;
    await tick();
    await click("Close settings");
    expect(focused()).toBe(shells.right);
  });

  it("takes focus back when something behind it grabs it", async () => {
    button("Terminal").focus();
    shells.left.focus();
    expect(focused()).toBe(button("Terminal"));
  });

  it("goes round with Tab and Shift+Tab", async () => {
    const all = [...panel().querySelectorAll<HTMLElement>("button, input, select")];
    all.at(-1)!.focus();
    expect((await press("Tab")).defaultPrevented).toBe(true);
    expect(focused()).toBe(searchBox());
    await press("Tab", true);
    expect(focused()).toBe(all.at(-1));
    all[3].focus();
    expect((await press("Tab")).defaultPrevented).toBe(false);
  });

  it("skips the hidden profile editor while a search is shown", async () => {
    await click("Profiles");
    await click("Edit Git Bash");
    searchBox().value = "zebra";
    searchBox().dispatchEvent(new Event("input", { bubbles: true }));
    await tick();
    searchBox().focus();
    await press("Tab", true);
    expect(focused()).toBe(button("Close settings"));
  });

  it("can scroll the Keyboard page, which has no controls, from the keyboard", async () => {
    await click("Keyboard");
    searchBox().focus();
    await press("Tab", true);
    expect(focused().getAttribute("role")).toBe("region");
    expect(focused().textContent).toContain("Command palette");
  });

  it("keeps Tab inside the question about unsaved edits", async () => {
    await click("Profiles");
    await click("Edit Git Bash");
    const name = [...host.querySelectorAll("input")].find((i) => i.value === "Git Bash")!;
    name.value = "Work";
    name.dispatchEvent(new Event("input", { bubbles: true }));
    await click("Close settings");
    expect(focused()).toBe(button("Keep editing"));
    await press("Tab", true);
    expect(focused()).toBe(button("Discard"));
    await press("Tab");
    expect(focused()).toBe(button("Keep editing"));
    await click("Discard");
    expect(focused()).toBe(shells.right);
  });

  describe("when the focused control goes away", () => {
    const envInput = () => host.querySelector<HTMLInputElement>('[aria-label="Name of variable 1"]')!;

    it("closes on Escape after a theme import, and gives focus back to the pane", async () => {
      await click("Import VS Code theme…");
      await type(host.querySelector("textarea")!, JSON.stringify({ name: "Mine", type: "dark", colors: {} }));
      await focusAndClick("Import");
      expect(host.querySelector("textarea")).toBeNull();
      expect(focused()).toBe(document.body);
      await press("Escape");
      expect(panel()).toBeNull();
      expect(focused()).toBe(shells.right);
    });

    it("closes on Escape after Make default", async () => {
      await click("Profiles");
      await focusAndClick("Make Zsh the default");
      expect(focused()).toBe(document.body);
      await press("Escape");
      expect(panel()).toBeNull();
    });

    it("still asks about unsaved edits, and Escape there keeps editing", async () => {
      await click("Profiles");
      await click("Edit Git Bash");
      await click("Add environment variable");
      await click("Add environment variable");
      await focusAndClick("Remove variable 2");
      expect(focused()).toBe(document.body);
      await press("Escape");
      expect(focused()).toBe(button("Keep editing"));

      focused().blur();
      await press("Escape");
      expect(host.querySelector('[role="alertdialog"]')).toBeNull();
      expect(envInput()).not.toBeNull();
      expect(focused()).toBe(panel());
    });

    it("returns to the field after Escape in the question", async () => {
      await click("Profiles");
      await click("Edit Git Bash");
      await click("Add environment variable");
      envInput().focus();
      await press("Escape");
      await press("Escape");
      expect(host.querySelector('[role="alertdialog"]')).toBeNull();
      expect(focused()).toBe(envInput());
    });
  });
});
