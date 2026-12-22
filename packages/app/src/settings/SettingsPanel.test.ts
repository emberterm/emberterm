// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { mount, unmount } from "svelte";
import { get } from "svelte/store";

const h = vi.hoisted(() => ({
  config: {} as Record<string, unknown>,
  profiles: [] as { id: string; name: string; shell: string; args: string[]; cwd: string; env: Record<string, string> }[],
}));

vi.mock("../ipc/client.js", () => ({
  configGet: vi.fn(async () => h.config),
  configUpdate: vi.fn(async () => ({})),
  profileList: vi.fn(async () => h.profiles),
  profileUpsert: vi.fn(async () => {}),
  profileDelete: vi.fn(async () => {}),
  detectBuiltinProfiles: vi.fn(async () => [{ id: "builtin-cmd", name: "Command Prompt", shell: "cmd.exe", args: [], description: "" }]),
  fontList: vi.fn(async () => [{ name: "Cascadia Code", monospaced: true }]),
}));
vi.mock("@tauri-apps/plugin-dialog", () => ({ open: vi.fn(async () => null) }));
vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn(async () => {}) }));
vi.mock("@tauri-apps/api/app", () => ({ getVersion: vi.fn(async () => "1.2.0") }));
vi.mock("../terminal/links.js", () => ({ openExternalLink: vi.fn() }));
vi.mock("../stores/update.js", async () => {
  const { writable } = await import("svelte/store");
  return {
    updateState: writable({ kind: "idle" }), checkForUpdate: vi.fn(async () => {}), installUpdate: vi.fn(async () => {}),
    dismissUpdate: vi.fn(async () => {}), refreshBusyTabs: vi.fn(async () => {}),
  };
});

import { configUpdate, profileUpsert } from "../ipc/client.js";
import { toasts } from "../stores/app.js";
import { checkForUpdate } from "../stores/update.js";
import { loadTerminalConfig, terminalConfig } from "../stores/terminalConfigStore.js";
import { fontConfig, loadFontConfig } from "../theme/fontStore.js";
import { activeThemeId, customThemes, loadThemeConfig } from "../theme/store.js";
import SettingsPanel from "./SettingsPanel.svelte";

let host: HTMLElement;
let component: ReturnType<typeof mount> | undefined;
const onClose = vi.fn();
const onTestProfile = vi.fn();

const text = () => host.textContent?.replace(/\s+/g, " ") ?? "";
const buttons = () => [...host.querySelectorAll("button")];
const button = (label: string) => buttons().find((b) => (b.getAttribute("aria-label") ?? b.textContent?.trim()) === label);
const heading = () => host.querySelector("h2")?.textContent?.replace(/\s+/g, " ").trim();
const searchBox = () => host.querySelector<HTMLInputElement>('[aria-label="Search settings"]')!;
/** The control a visible label belongs to. */
const control = <T extends HTMLElement>(label: string): T => {
  const l = [...host.querySelectorAll("label")].find((x) => x.textContent?.replace(/\s+/g, " ").trim().startsWith(label));
  return host.querySelector<T>(`[id="${l?.htmlFor}"]`)!;
};
const tick = () => new Promise((r) => setTimeout(r));

async function type(input: HTMLInputElement | HTMLTextAreaElement, value: string) {
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  await tick();
}
async function click(label: string) {
  const b = button(label);
  if (!b) throw new Error(`no button "${label}" in: ${text()}`);
  b.click();
  await tick();
}
async function escape(from: Element = host.querySelector('[role="dialog"]')!) {
  from.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  await tick();
}

beforeEach(async () => {
  h.config = { behavior: { default_profile: "bash" } };
  h.profiles = [
    { id: "bash", name: "Git Bash", shell: "bash.exe", args: [], cwd: "~", env: {} },
    { id: "pwsh", name: "PowerShell", shell: "pwsh.exe", args: ["-NoLogo"], cwd: "~", env: {} },
  ];
  vi.clearAllMocks();
  vi.mocked(configUpdate).mockImplementation(async () => ({}));
  toasts.set([]);
  customThemes.set([]);
  await Promise.all([loadTerminalConfig(), loadFontConfig(), loadThemeConfig()]);
  host = document.createElement("div");
  document.body.appendChild(host);
  component = mount(SettingsPanel, { target: host, props: { open: true, onClose, onTestProfile } });
  await tick();
});

afterEach(async () => {
  if (component) await unmount(component);
  component = undefined;
  host.remove();
});

describe("SettingsPanel: pages", () => {
  it("lists the pages, without Notifications until it has content", () => {
    expect([...host.querySelectorAll("nav button")].map((b) => b.textContent?.trim())).toEqual(["Appearance", "Terminal", "Profiles", "Keyboard", "About"]);
  });

  it("marks the page that is open", async () => {
    await click("Terminal");
    expect(heading()).toBe("Terminal");
    expect(host.querySelector('nav [aria-current="page"]')?.textContent?.trim()).toBe("Terminal");
    expect(text()).toContain("Bell sound");
  });
});

describe("SettingsPanel: search", () => {
  it.each([
    ["bell", "Terminal › Sound"], ["clipboard", "Terminal › Safety"], ["markdown", "Terminal › Files"], ["scrollback", "Terminal › Tabs"], ["update", "About › Updates"],
  ])("finds %s under its page and group", async (query, group) => {
    await type(searchBox(), query);
    expect(text()).toContain(group);
  });

  it("counts the results in the header", async () => {
    await type(searchBox(), "clip");
    expect(heading()).toBe("1 result for “clip”");
    await type(searchBox(), "zebra");
    expect(heading()).toBe("No results for “zebra”");
  });

  it("changes and saves a setting right in the results", async () => {
    await type(searchBox(), "bell");
    const bell = control("Bell sound");
    expect(bell.getAttribute("role")).toBe("switch");
    expect(bell.getAttribute("aria-checked")).toBe("true");
    bell.click();
    await tick();
    expect(bell.getAttribute("aria-checked")).toBe("false");
    expect(vi.mocked(configUpdate).mock.calls[0][0]).toMatchObject({ behavior: { bell_sound: false } });
  });

  it("offers the update check in the results", async () => {
    await type(searchBox(), "update");
    await click("Check for updates");
    expect(checkForUpdate).toHaveBeenCalledTimes(1);
  });

  it("goes to a page and ends the search when a page is clicked", async () => {
    await type(searchBox(), "bell");
    await click("Keyboard");
    expect(searchBox().value).toBe("");
    expect(heading()).toBe("Keyboard");
  });
});

describe("SettingsPanel: saving fails", () => {
  beforeEach(() => { vi.mocked(configUpdate).mockImplementation(async () => { await tick(); throw "config.toml has an error"; }); });
  const reason = () => get(toasts).map((t) => t.message).join();
  const settled = () => vi.waitFor(() => expect(reason()).toContain("config.toml has an error"));

  it("puts a switch back and says why", async () => {
    await click("Terminal");
    const bell = control("Bell sound");
    bell.click();
    await settled();
    await tick();
    expect(bell.getAttribute("aria-checked")).toBe("true");
    expect(get(terminalConfig).bellSound).toBe(true);
  });

  it("puts a number back", async () => {
    const before = get(fontConfig).fontSize;
    await click("Increase Size");
    await settled();
    await tick();
    expect(get(fontConfig).fontSize).toBe(before);
    expect(control<HTMLInputElement>("Size").value).toBe(String(before));
  });

  it("puts the theme back", async () => {
    buttons().find((b) => b.textContent?.includes("Ember Light"))!.click();
    expect(get(activeThemeId)).toBe("ember-light");
    await settled();
    expect(get(activeThemeId)).toBe("ember-dark");
  });

  it("does not list an imported theme that was not saved", async () => {
    await click("Import VS Code theme…");
    await type(host.querySelector("textarea")!, JSON.stringify({ name: "Mine", type: "dark", colors: {} }));
    await click("Import");
    await settled();
    expect(get(customThemes)).toEqual([]);
    expect(get(activeThemeId)).toBe("ember-dark");
  });

  it("puts the default profile back", async () => {
    await click("Profiles");
    await click("Make PowerShell the default");
    await settled();
    await tick();
    expect(button("Make PowerShell the default")).toBeDefined();
    expect(button("Make Git Bash the default")).toBeUndefined();
  });
});

describe("SettingsPanel: themes", () => {
  it("shows a few themes, then all of them", async () => {
    expect(text()).not.toContain("Solarized Dark");
    await click("Show all 13 themes");
    expect(text()).toContain("Solarized Dark");
  });

  it("shows a theme that a search names", async () => {
    await type(searchBox(), "solarized");
    expect(buttons().some((b) => b.textContent?.includes("Solarized Dark"))).toBe(true);
    expect(buttons().some((b) => b.textContent?.includes("Dracula"))).toBe(false);
  });

  it("imports a theme and uses it", async () => {
    await click("Import VS Code theme…");
    await type(host.querySelector("textarea")!, "{ nope");
    await click("Import");
    expect(text()).toContain("Invalid VS Code theme JSON.");
    await type(host.querySelector("textarea")!, JSON.stringify({ name: "Mine", type: "dark", colors: {} }));
    await click("Import");
    expect(get(activeThemeId)).toBe("mine");
    expect(text()).toContain("Mine");
  });
});

describe("SettingsPanel: profiles", () => {
  beforeEach(() => click("Profiles"));

  it("marks the default and changes it", async () => {
    expect(button("Make Git Bash the default")).toBeUndefined();
    await click("Make PowerShell the default");
    expect(configUpdate).toHaveBeenCalledWith({ behavior: { default_profile: "pwsh" } });
    expect(button("Make Git Bash the default")).toBeDefined();
  });

  it("adds a shell found on this computer", async () => {
    await click("Add Command Prompt");
    expect(vi.mocked(profileUpsert).mock.calls[0][0]).toMatchObject({ id: "cmd", shell: "cmd.exe" });
    expect(button("Edit Command Prompt")).toBeDefined();
  });

  it("says why a shell could not be added", async () => {
    vi.mocked(profileUpsert).mockRejectedValueOnce("disk full");
    await click("Add Command Prompt");
    expect(get(toasts)[0].message).toContain("disk full");
  });

  it("leaves the editor without asking when nothing was edited", async () => {
    await click("Edit PowerShell");
    expect(heading()).toBe("Edit profile");
    await click("Back to profiles");
    expect(heading()).toBe("Profiles");
  });

  it("asks before dropping edits, whichever way you leave", async () => {
    await click("Edit PowerShell");
    await type(control<HTMLInputElement>("Name"), "Work");
    for (const leave of [() => click("Back to profiles"), () => click("About"), () => click("Close settings"), () => escape()]) {
      await leave();
      expect(text()).toContain("Discard your changes?");
      await click("Keep editing");
      expect(control<HTMLInputElement>("Name").value).toBe("Work");
    }
    expect(onClose).not.toHaveBeenCalled();
    await click("Close settings");
    await click("Discard");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("keeps a half-edited profile while you search", async () => {
    await click("Edit PowerShell");
    await type(control<HTMLInputElement>("Name"), "Work");
    await type(searchBox(), "bell");
    expect(text()).toContain("Terminal › Sound");
    await type(searchBox(), "");
    expect(control<HTMLInputElement>("Name").value).toBe("Work");
  });

  it("saves an edited profile in its place", async () => {
    await click("Edit Git Bash");
    await type(control<HTMLInputElement>("Name"), "Bash");
    await click("Save");
    expect(heading()).toBe("Profiles");
    expect(buttons().map((b) => b.getAttribute("aria-label")).filter((l) => l?.startsWith("Edit"))).toEqual(["Edit Bash", "Edit PowerShell"]);
  });
});

describe("SettingsPanel: Escape", () => {
  it("clears the search, then leaves the editor, then closes", async () => {
    await click("Profiles");
    await click("Edit PowerShell");
    await type(searchBox(), "bell");
    await escape(searchBox());
    expect(searchBox().value).toBe("");
    expect(heading()).toBe("Edit profile");
    await escape();
    expect(heading()).toBe("Profiles");
    expect(onClose).not.toHaveBeenCalled();
    await escape();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("still works after the control with focus is gone", async () => {
    await type(searchBox(), "bell");
    const bell = control("Bell sound");
    bell.focus();
    await escape(bell);
    expect(host.querySelector('[role="dialog"]')!.contains(document.activeElement)).toBe(true);
  });
});
