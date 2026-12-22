// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import indexHtml from "../../index.html?raw";
import app from "../App.svelte?raw";
import welcome from "../welcome/WelcomeScreen.svelte?raw";
import { contrast } from "./contrast.js";
import { builtInThemes } from "./store.js";

it("lists the built-in schemes, Ember Dark first because it is the default", () => {
  expect(builtInThemes.map((t) => t.name)).toEqual([
    "Ember Dark", "Ember Light", "Tokyo Night", "Catppuccin Mocha", "Dracula", "GitHub Dark", "Solarized Dark",
    "Blueprint", "Amber CRT", "Moss", "Aubergine", "Newsprint", "High Contrast",
  ]);
  expect(new Set(builtInThemes.map((t) => t.id)).size).toBe(builtInThemes.length);
});

// EmberTerm's own schemes promise this for every terminal color; the others keep their official palettes.
it.each([["Ember Dark", 4.5], ["Blueprint", 4.5], ["Amber CRT", 4.5], ["Moss", 4.5], ["Aubergine", 4.5], ["Newsprint", 4.5], ["High Contrast", 7]])(
  "%s has terminal colors of at least %s to 1",
  (name, least) => {
    // Normal black is excepted: programs use it as a background or for text meant to be faint.
    const { background, cursorAccent: _a, selectionBackground: _s, black: _b, ...colors } = builtInThemes.find((t) => t.name === name)!.xterm;
    for (const [key, color] of Object.entries(colors)) expect(contrast(color, background), key).toBeGreaterThanOrEqual(least);
  },
);

describe("Ember Dark", () => {
  const emberDark = builtInThemes.find((t) => t.id === "ember-dark")!;

  it("shares no terminal color with GitHub Dark", () => {
    const github = Object.values(builtInThemes.find((t) => t.id === "github-dark")!.xterm).map((c) => c?.toLowerCase());
    expect(Object.values(emberDark.xterm).filter((c) => github.includes(c?.toLowerCase()))).toEqual([]);
  });

  it.each([["index.html", indexHtml], ["App.svelte", app]])("%s starts with its background, so startup does not flash", (_file, source) => {
    expect(source).toContain(`var(--bg, ${emberDark.vars["--bg"]})`);
  });

  it("has its own colors on the welcome screen", () => {
    expect(welcome).toContain(`bg: "${emberDark.vars["--bg"]}", fg: "${emberDark.vars["--fg"]}"`);
  });
});

describe.each(builtInThemes.map((t) => [t.name, t] as const))("%s", (_name, { vars, xterm }) => {
  const surfaces = ["--bg", "--bg-elev", "--status-bg", "--tab-active-bg", "--tab-inactive-bg"];

  it.each(["--fg", "--fg-muted", "--fg-dim", "--status-fg", "--tab-inactive-fg"])("has %s text that reads on the background and the bars", (label) => {
    // Solarized's own text color is 4.1 to 1 on its background; the official palette is left alone.
    if (label === "--fg" && _name === "Solarized Dark") return;
    for (const surface of surfaces) expect(contrast(vars[label], vars[surface]), `on ${surface}`).toBeGreaterThanOrEqual(4.5);
  });

  it("has main button text that reads on the accent", () => {
    expect(contrast(vars["--accent-fg"], vars["--accent"])).toBeGreaterThanOrEqual(4.5);
  });

  it("has a selection that shows on the background", () => {
    expect(contrast(xterm.selectionBackground!, xterm.background)).toBeGreaterThanOrEqual(1.25);
  });

  it("has bright colors that are not the background", () => {
    for (const color of [xterm.brightBlack, xterm.brightRed, xterm.brightGreen, xterm.brightBlue]) {
      expect(contrast(color, xterm.background), color).toBeGreaterThanOrEqual(2);
    }
  });
});
