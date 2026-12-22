import { describe, it, expect } from "vitest";
import { isCopyChord, isPasteChord, isFindChord, isShiftEnter, keyGoesToProgram, SHIFT_ENTER } from "./termKeys.js";

const key = (over: Partial<Parameters<typeof isCopyChord>[0]>) => ({
  type: "keydown", key: "c", code: "KeyC", ctrlKey: true, shiftKey: false, altKey: false, metaKey: false, ...over,
});

describe("isCopyChord", () => {
  it("Ctrl+Shift+C is always a copy", () => {
    expect(isCopyChord(key({ shiftKey: true }), false)).toBe(true);
    expect(isCopyChord(key({ shiftKey: true }), true)).toBe(true);
  });

  it("Ctrl+C copies only when text is selected, otherwise it is the shell's interrupt", () => {
    expect(isCopyChord(key({}), true)).toBe(true);
    expect(isCopyChord(key({}), false)).toBe(false);
  });

  it("ignores other keys, key-up events and Alt chords", () => {
    expect(isCopyChord(key({ code: "KeyV", shiftKey: true }), true)).toBe(false);
    expect(isCopyChord(key({ type: "keyup", shiftKey: true }), true)).toBe(false);
    expect(isCopyChord(key({ altKey: true, shiftKey: true }), true)).toBe(false);
    expect(isCopyChord(key({ ctrlKey: false, shiftKey: true }), true)).toBe(false);
  });
});

describe("isPasteChord", () => {
  it("Ctrl+V and Ctrl+Shift+V paste", () => {
    expect(isPasteChord(key({ code: "KeyV" }))).toBe(true);
    expect(isPasteChord(key({ code: "KeyV", shiftKey: true }))).toBe(true);
  });
  it("ignores other keys, key-up and Alt chords", () => {
    expect(isPasteChord(key({ code: "KeyC" }))).toBe(false);
    expect(isPasteChord(key({ code: "KeyV", type: "keyup" }))).toBe(false);
    expect(isPasteChord(key({ code: "KeyV", altKey: true }))).toBe(false);
    expect(isPasteChord(key({ code: "KeyV", ctrlKey: false }))).toBe(false);
  });
});

describe("isFindChord", () => {
  it("only Ctrl+Shift+F opens find; plain Ctrl+F stays the shell's", () => {
    expect(isFindChord(key({ code: "KeyF", shiftKey: true }))).toBe(true);
    expect(isFindChord(key({ code: "KeyF" }))).toBe(false);
    expect(isFindChord(key({ code: "KeyF", shiftKey: true, type: "keyup" }))).toBe(false);
    expect(isFindChord(key({ code: "KeyF", shiftKey: true, altKey: true }))).toBe(false);
  });
});

describe("Cmd on macOS", () => {
  const cmd = (over: Partial<Parameters<typeof isCopyChord>[0]>) => key({ ctrlKey: false, metaKey: true, ...over });

  it("Cmd+C copies a selection and is never sent to the shell, even with nothing selected", () => {
    expect(isCopyChord(cmd({}), true, true)).toBe(true);
    expect(isCopyChord(cmd({}), false, true)).toBe(true);
    expect(isCopyChord(cmd({ shiftKey: true }), false, true)).toBe(true);
  });

  it("Ctrl+C is still the interrupt on macOS when nothing is selected", () => {
    expect(isCopyChord(key({}), false, true)).toBe(false);
  });

  it("Cmd+Shift+F opens find on macOS", () => {
    expect(isFindChord(cmd({ code: "KeyF", shiftKey: true }), true)).toBe(true);
    expect(isFindChord(cmd({ code: "KeyF" }), true)).toBe(false);
  });

  it("the Windows key is not a modifier for these chords elsewhere", () => {
    expect(isCopyChord(cmd({}), true, false)).toBe(false);
    expect(isFindChord(cmd({ code: "KeyF", shiftKey: true }), false)).toBe(false);
  });
});

describe("isShiftEnter", () => {
  const enter = (over: Partial<Parameters<typeof isShiftEnter>[0]>) =>
    key({ key: "Enter", code: "Enter", ctrlKey: false, shiftKey: true, ...over });

  it("matches Shift+Enter on key-down and key-press (xterm would send CR on the press)", () => {
    expect(isShiftEnter(enter({}))).toBe(true);
    expect(isShiftEnter(enter({ type: "keypress" }))).toBe(true);
    expect(isShiftEnter(enter({ code: "NumpadEnter" }))).toBe(true);
  });

  it("leaves plain Enter and other modifiers alone", () => {
    expect(isShiftEnter(enter({ shiftKey: false }))).toBe(false);
    expect(isShiftEnter(enter({ ctrlKey: true }))).toBe(false);
    expect(isShiftEnter(enter({ altKey: true }))).toBe(false);
    expect(isShiftEnter(enter({ metaKey: true }))).toBe(false);
    expect(isShiftEnter(enter({ type: "keyup" }))).toBe(false);
    expect(isShiftEnter(enter({ key: "a", code: "KeyA" }))).toBe(false);
  });

  it("sends ESC + CR, the bytes of Alt+Enter", () => {
    expect(SHIFT_ENTER).toBe("\x1b\r");
  });
});

describe("keyGoesToProgram", () => {
  it("gives a full-screen program the prompt keys", () => {
    expect(keyGoesToProgram("prevPrompt", { fullScreen: true, split: false })).toBe(true);
    expect(keyGoesToProgram("prevPrompt", { fullScreen: false, split: true })).toBe(false);
  });
  it("gives the program the pane keys when there is no other pane", () => {
    expect(keyGoesToProgram("focusLeft", { fullScreen: false, split: false })).toBe(true);
    expect(keyGoesToProgram("focusLeft", { fullScreen: true, split: true })).toBe(false);
  });
  it("keeps every other shortcut", () => {
    expect(keyGoesToProgram("newTab", { fullScreen: true, split: false })).toBe(false);
  });
});
