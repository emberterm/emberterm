import { describe, it, expect } from "vitest";
import { readableOn } from "./contrast.js";

describe("readableOn", () => {
  it("uses dark text on light accents", () => {
    for (const accent of ["#FF6B35", "#ffd166", "#b8f04a", "#7aa2f7", "#fff"]) expect(readableOn(accent)).toBe("#000000");
  });

  it("uses white text on dark accents", () => {
    for (const accent of ["#1f6feb", "#c2410c", "#b3261e", "#000"]) expect(readableOn(accent)).toBe("#ffffff");
  });

  it("looks through a see-through accent at what is behind it", () => {
    expect(readableOn("#ffffff20", "#000000")).toBe("#ffffff");
    expect(readableOn("#ffffff20", "#ffffff")).toBe("#000000");
  });

  it("falls back to white for a color it cannot read", () => {
    expect(readableOn("rebeccapurple")).toBe("#ffffff");
  });
});
