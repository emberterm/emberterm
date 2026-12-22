import { describe, it, expect } from "vitest";
import { cleanNotifyText, failedText, finishedText, formatDuration, parseOsc777, parseOsc9 } from "./notifyText.js";

describe("cleanNotifyText", () => {
  it("drops control characters and text-direction marks, and keeps one line", () => {
    expect(cleanNotifyText("a\x1b[31m\nb\u0007\u2028c")).toBe("a [31m b c");
    expect(cleanNotifyText("safe\u202Egnp.exe\u200B")).toBe("safegnp.exe");
  });
  it("cuts to 200 characters without splitting an emoji", () => {
    const cut = cleanNotifyText("🔥".repeat(300));
    expect([...cut]).toHaveLength(200);
    expect(cut.endsWith("🔥…")).toBe(true);
  });
});

describe("parseOsc9", () => {
  it("reads a message", () => expect(parseOsc9("Claude needs your permission")).toBe("Claude needs your permission"));
  it("ignores ConEmu subcommands and empty text", () => {
    for (const d of ["4;1;50", "4", "9;C:/x", "12", "", " \n"]) expect(parseOsc9(d)).toBeNull();
  });
  it("keeps a message that only starts with a number", () => {
    expect(parseOsc9("5 tests failed; 2 passed")).toBe("5 tests failed; 2 passed");
  });
});

describe("parseOsc777", () => {
  it("joins the title and the body, which may hold semicolons", () => {
    expect(parseOsc777("notify;Build;done; all good")).toBe("Build: done; all good");
    expect(parseOsc777("notify;;only a body")).toBe("only a body");
    expect(parseOsc777("notify;only a title")).toBe("only a title");
  });
  it("ignores everything else", () => {
    for (const d of ["notify", "notify;;", "precmd", "preexec;ls"]) expect(parseOsc777(d)).toBeNull();
  });
});

describe("finishedText", () => {
  it.each([[10_000, "10 s"], [59_600, "1 m"], [134_000, "2 m 14 s"], [3_600_000, "1 h"], [3_900_000, "1 h 5 m"]])("shows %i ms as %s", (ms, text) => {
    expect(formatDuration(ms)).toBe(text);
  });
  it("tells success from failure", () => {
    expect(finishedText(0, 134_000)).toBe("Done in 2 m 14 s");
    expect(finishedText(1, 12_000)).toBe("Failed (exit 1) after 12 s");
  });
});

describe("failedText", () => {
  it("shows the exit code and, when known, the time", () => {
    expect(failedText(1, 12_400)).toBe("Failed · exit 1 · 12.4 s");
    expect(failedText(127, 134_000)).toBe("Failed · exit 127 · 2 m 14 s");
    expect(failedText(1, 12)).toBe("Failed · exit 1 · < 0.1 s");
    expect(failedText(2, null)).toBe("Failed · exit 2");
  });
});
