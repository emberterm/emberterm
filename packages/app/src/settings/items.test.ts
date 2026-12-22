import { describe, it, expect } from "vitest";
import { buildItems, groupItems, highlight, searchItems, type ItemSources } from "./items.js";

const profile = (id: string, name: string, shell: string) => ({ id, name, shell, args: [], cwd: "~", env: {} });
const sources: ItemSources = {
  themes: ["Ember Dark", "Solarized Dark"],
  profiles: [profile("bash", "Git Bash", "C:\\Program Files\\Git\\bin\\bash.exe"), profile("pwsh", "PowerShell", "pwsh.exe")],
  shells: [
    { id: "builtin-cmd", name: "Command Prompt", shell: "cmd.exe", args: [], description: "" },
    { id: "builtin-pwsh", name: "PowerShell 7", shell: "PWSH.exe", args: [], description: "" },
  ],
};
const items = buildItems(sources);
const find = (q: string) => searchItems(items, q).map((i) => i.id);

describe("searchItems", () => {
  it.each([
    ["bell", "bell-sound"],
    ["clipboard", "osc52-clipboard"],
    ["markdown", "preview-on-cat"],
    ["scrollback", "scrollback"],
    ["update", "updates"],
  ])("finds the setting for %s", (query, id) => {
    expect(find(query)).toContain(id);
  });

  it("finds exactly one setting for the mockup's 'clip'", () => {
    expect(find("clip")).toEqual(["osc52-clipboard"]);
  });

  it("ignores case and needs every word", () => {
    expect(find("  CURSOR blink ")).toEqual(["cursor-blink"]);
    expect(find("cursor zebra")).toEqual([]);
  });

  it("finds a theme, a profile, a shell and a shortcut by name", () => {
    expect(find("solarized")).toEqual(["theme"]);
    expect(find("git bash")).toEqual(["profile:bash"]);
    expect(find("command prompt")).toEqual(["shell:builtin-cmd"]);
    expect(find("previous tab")).toEqual(["shortcut:Previous tab"]);
  });

  it("finds everything on a page by the page's name", () => {
    expect(searchItems(items, "appearance").every((i) => i.page === "appearance")).toBe(true);
    expect(find("appearance").length).toBeGreaterThan(5);
  });

  it("finds nothing for an empty search", () => {
    expect(find("  ")).toEqual([]);
  });
});

describe("buildItems", () => {
  it("leaves out a found shell that already has a profile", () => {
    expect(items.map((i) => i.id)).not.toContain("shell:builtin-pwsh");
  });

  it("gives every item its own id", () => {
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
  });

  it("keeps every setting EmberTerm had before", () => {
    const ids = items.map((i) => i.id);
    for (const id of [
      "theme", "import-theme", "font-family", "font-size", "line-height", "bold-in-bright", "cursor-shape", "cursor-blink", "window-padding",
      "confirm-close", "scrollback", "preview-on-cat", "osc52-clipboard", "notify-on-request", "notify-on-finish", "notify-finish-seconds", "bell-sound", "updates",
    ]) expect(ids).toContain(id);
  });
});

describe("groupItems", () => {
  it("puts items under their page and group, in order", () => {
    const groups = groupItems(searchItems(items, "cursor"));
    expect(groups.map((g) => [g.page, g.group])).toEqual([["appearance", "Cursor"]]);
    expect(groups[0].items.map((i) => i.id)).toEqual(["cursor-shape", "cursor-blink"]);
  });
});

describe("highlight", () => {
  it("marks each match and keeps the text", () => {
    expect(highlight("Let programs set the clipboard", "clip")).toEqual([
      { text: "Let programs set the ", hit: false }, { text: "clip", hit: true }, { text: "board", hit: false },
    ]);
  });

  it("matches words apart and treats regex characters as text", () => {
    expect(highlight("Bold in bright", "bright bold").filter((p) => p.hit).map((p) => p.text)).toEqual(["Bold", "bright"]);
    expect(highlight("a.b (c)", "(c)").filter((p) => p.hit).map((p) => p.text)).toEqual(["(c)"]);
  });

  it("returns the text alone without a search", () => {
    expect(highlight("Font", "")).toEqual([{ text: "Font", hit: false }]);
  });
});
