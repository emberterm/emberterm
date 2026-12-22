// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { contrast } from "./contrast.js";
import { builtInThemes } from "./store.js";

describe.each(builtInThemes.map((t) => [t.name, t] as const))("%s", (_name, { vars, xterm }) => {
  const surfaces = ["--bg", "--bg-elev", "--status-bg", "--tab-active-bg", "--tab-inactive-bg"];

  it.each(["--fg", "--fg-muted", "--fg-dim", "--status-fg", "--tab-inactive-fg"])("has %s text that reads on the background and the bars", (label) => {
    // Solarized's own text color is 4.1 to 1 on its background; the official palette is left alone.
    if (label === "--fg" && _name === "Solarized Dark") return;
    for (const surface of surfaces) expect(contrast(vars[label], vars[surface]), `on ${surface}`).toBeGreaterThanOrEqual(4.5);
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
