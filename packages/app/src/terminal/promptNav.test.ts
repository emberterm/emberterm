import { describe, it, expect } from "vitest";
import type { BufferLike } from "./lastOutput.js";
import { commandRow, createPromptNav } from "./promptNav.js";

const buffer = (rows: (string | { wrapped: string })[]): BufferLike => ({
  length: rows.length, baseY: 0, cursorY: rows.length - 1,
  getLine: (y) => {
    const r = rows[y];
    if (r === undefined) return undefined;
    const text = typeof r === "string" ? r : r.wrapped;
    return { isWrapped: typeof r !== "string", translateToString: (trim) => (trim ? text.trimEnd() : text) };
  },
});

describe("commandRow", () => {
  it("finds the row the command was typed on, under a prompt of several lines", () => {
    expect(commandRow(buffer(["", "user@pc ~/api", "$ pnpm test", "FAIL"]), 0, 4, "pnpm test")).toBe(2);
  });
  it("points at the start of a command that wraps", () => {
    expect(commandRow(buffer(["$ echo aaaa", { wrapped: "bbbb" }, "aaaabbbb"]), 0, 3, "echo aaaabbbb")).toBe(0);
  });
  it("uses the first row of a command that spans lines", () => {
    expect(commandRow(buffer(["$ for i in 1; do", "> false; done"]), 0, 2, "for i in 1; do\nfalse; done")).toBe(0);
  });
  it("falls back to the first row with text when the command is unknown or not found", () => {
    expect(commandRow(buffer(["", "~ $ x          12:30"]), 0, 2, "x")).toBe(1);
    expect(commandRow(buffer(["", "~ $ x"]), 0, 2, null)).toBe(1);
    expect(commandRow(buffer(["", ""]), 0, 2, null)).toBe(0);
  });
});

describe("createPromptNav", () => {
  const atEnd = { viewportY: 100, baseY: 100 };

  it("starts from the current prompt and walks back one at a time", () => {
    const nav = createPromptNav();
    expect(nav("prev", [10, 50, 90, 105], atEnd, false)).toBe(90);
    nav.moved(90);
    expect(nav("prev", [10, 50, 90, 105], { viewportY: 90, baseY: 100 }, false)).toBe(50);
  });

  it("goes to the running command's own prompt first", () => {
    expect(createPromptNav()("prev", [10, 50], atEnd, true)).toBe(50);
  });

  it("walks through prompts on the last screen, where the view cannot move", () => {
    const nav = createPromptNav();
    const lines = [1, 3, 5, 7];
    const still = { viewportY: 0, baseY: 0 };
    expect(nav("prev", lines, still, false)).toBe(5);
    nav.moved(0);
    expect(nav("prev", lines, still, false)).toBe(3);
    nav.moved(0);
    expect(nav("next", lines, still, false)).toBe(5);
  });

  it("uses what is on screen after the user scrolled", () => {
    const nav = createPromptNav();
    nav("prev", [10, 50, 90, 105], atEnd, false);
    nav.moved(90);
    expect(nav("prev", [10, 50, 90, 105], { viewportY: 30, baseY: 100 }, false)).toBe(10);
    expect(nav("next", [10, 50, 90, 105], { viewportY: 30, baseY: 100 }, false)).toBe(50);
  });

  it("stops at both ends", () => {
    const nav = createPromptNav();
    expect(nav("prev", [10, 50], { viewportY: 10, baseY: 100 }, false)).toBeNull();
    expect(nav("next", [10, 50], atEnd, false)).toBeNull();
    expect(nav("prev", [], atEnd, false)).toBeNull();
  });
});
