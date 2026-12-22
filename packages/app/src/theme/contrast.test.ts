import { describe, it, expect } from "vitest";
import { contrast, mix, readableOn } from "./contrast.js";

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

describe("contrast", () => {
  it("is the WCAG ratio, in either order", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21);
    expect(contrast("#ffffff", "#767676")).toBeCloseTo(4.54, 2);
    expect(contrast("#123456", "#123456")).toBe(1);
  });

  it("fails every check for a color it cannot read", () => {
    expect(contrast("tomato", "#ffffff")).toBeNaN();
  });
});

describe("mix", () => {
  it("puts a share of one color into another", () => {
    expect(mix("#ff0000", "#000000", 0.25)).toBe("#400000");
    expect(mix("#fff", "#000", 0.5)).toBe("#808080");
  });

  it("ignores alpha, so a see-through accent still shows", () => {
    expect(mix("#ff000010", "#000000", 0.25)).toBe("#400000");
  });

  it("has no answer for a color it cannot read", () => {
    expect(mix("tomato", "#000000", 0.25)).toBeUndefined();
  });
});
