import { isPaneMove, type ShortcutAction } from "../utils/shortcuts.js";

interface CopyKeyEvent {
  type: string;
  key: string;
  code: string;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  metaKey: boolean;
}

/** macOS uses Cmd where other systems use Ctrl; there Ctrl+C stays the interrupt. */
export const IS_MAC = typeof navigator !== "undefined" && /Mac/.test(navigator.platform);

/**
 * Ctrl+Shift+C always copies. Plain Ctrl+C copies only while text is selected; otherwise it
 * must reach the shell as the interrupt (^C). On macOS Cmd+C (with or without Shift) is always
 * a copy and never reaches the shell.
 */
export function isCopyChord(e: CopyKeyEvent, hasSelection: boolean, mac = false): boolean {
  if (e.type !== "keydown" || e.code !== "KeyC" || e.altKey) return false;
  if (mac && e.metaKey && !e.ctrlKey) return true;
  if (!e.ctrlKey) return false;
  return e.shiftKey || hasSelection;
}

function ctrlChord(e: CopyKeyEvent, code: string): boolean {
  return e.type === "keydown" && e.code === code && e.ctrlKey && !e.altKey;
}

/** Ctrl+V and Ctrl+Shift+V paste (Ctrl+V is not ^V here, matching Windows Terminal). */
export function isPasteChord(e: CopyKeyEvent): boolean {
  return ctrlChord(e, "KeyV");
}

/** Ctrl+Shift+F (Cmd+Shift+F too on macOS); plain Ctrl+F belongs to the shell and programs like less and vim. */
export function isFindChord(e: CopyKeyEvent, mac = false): boolean {
  const mod = e.ctrlKey || (mac && e.metaKey);
  return e.type === "keydown" && e.code === "KeyF" && mod && e.shiftKey && !e.altKey;
}

/**
 * What Shift+Enter sends: ESC + CR, the bytes of Alt+Enter, which AI coding CLIs (Claude Code's
 * terminal setup binds the same) read as "new line" instead of "submit". xterm would send a plain CR.
 */
export const SHIFT_ENTER = "\x1b\r";

/** Shift+Enter on key-down or key-press: xterm sends CR on the press if only the down is handled. */
export function isShiftEnter(e: CopyKeyEvent): boolean {
  return (e.type === "keydown" || e.type === "keypress") && e.key === "Enter"
    && e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey;
}

/**
 * Whether a key the app has a shortcut for still belongs to the program in the pane: a full-screen
 * program has no prompts to jump between, and a pane that is alone has no other pane to go to.
 */
export function keyGoesToProgram(action: ShortcutAction, pane: { fullScreen: boolean; split: boolean }): boolean {
  if (action === "prevPrompt" || action === "nextPrompt") return pane.fullScreen;
  return isPaneMove(action) && !pane.split;
}
