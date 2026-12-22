import type { IMarker, Terminal } from "@xterm/xterm";
import { registerPaneCapture } from "../session/copyLast.js";
import { setFocusedPane } from "../stores/app.js";
import { getPaneNonce } from "../session/nonces.js";
import { reportCommandDone } from "../stores/commandDone.js";
import { isPromptStart, parseOsc133, parseOsc133Command } from "../utils/osc.js";
import { markIfFailed, tintRow } from "./commandMarks.js";
import { createCommandTracker } from "./commandTracker.js";
import { createPromptMarks } from "./lastOutput.js";
import type { PaneSize } from "./paneLayout.js";
import { commandRow, createPromptNav, type JumpDirection } from "./promptNav.js";

function sizeOf(term: Terminal): PaneSize | null {
  const grid = term.element?.querySelector<HTMLElement>(".xterm-screen");
  if (!grid?.offsetWidth) return null;
  const { offsetWidth: width, offsetHeight: height } = term.element!;
  return { cols: term.cols, rows: term.rows, width, height, gridWidth: grid.offsetWidth, gridHeight: grid.offsetHeight };
}

/**
 * Tracks this pane's prompts for "copy last command + output" and the prompt shortcuts, marks and reports each finished command
 * (`stores/commandDone.ts`) and records when the pane has focus.
 * Call it after `term.open` and after Grid's own OSC 133 handler is registered: xterm runs the
 * newest handler for a number first and stops at the first that returns true, so this one
 * returns false to let Grid's busy tracking and command history still see every mark.
 */
export function attachPaneCapture(term: Terminal, sessionId: string): void {
  const marks = createPromptMarks();
  const track = createCommandTracker(() => performance.now());
  term.parser.registerOscHandler(133, (data) => {
    // The mark is parsed while the cursor is on the prompt's first row, so a marker there pins the prompt.
    if (isPromptStart(data)) marks.add(term.registerMarker(0), term.buffer.active.cursorX);
    // 133;C: a command started, which separates "ran but not reported" from an empty Enter.
    if (parseOsc133(data) === true) marks.noteRan();
    // The shell reports the command it just finished right after the new prompt's mark.
    const nonce = getPaneNonce(sessionId) ?? "";
    const cmd = parseOsc133Command(data, nonce);
    if (cmd !== null) marks.setCommand(cmd);
    const done = track(data, nonce);
    if (done) {
      markIfFailed(term, marks.finished(), done);
      reportCommandDone({ sessionId, ...done });
    }
    return false;
  });
  // `reset` (ESC c) replaces the buffer without disposing the markers of the old one.
  term.parser.registerEscHandler({ final: "c" }, () => {
    marks.clear();
    return false;
  });
  const nav = createPromptNav();
  let tint: IMarker | undefined;
  /** False when the shell marks no prompts. */
  function jump(dir: JumpDirection): boolean {
    const buf = term.buffer.active;
    if (buf.type === "alternate") return true; // a full-screen program has no prompts
    const lines = marks.lines();
    const line = nav(dir, lines, buf, marks.running());
    if (line !== null) {
      term.scrollToLine(line);
      nav.moved(term.buffer.active.viewportY);
      tint?.dispose(); // only the last of a few quick jumps stays tinted
      tint = tintRow(term, commandRow(term.buffer.normal, line, buf.length, null));
    } else if (dir === "next") term.scrollToBottom();
    return lines.length > 0;
  }
  // buffer.normal, not .active: a full-screen program must not hide the last command.
  registerPaneCapture(sessionId, {
    capture: (busy) => marks.capture(term.buffer.normal, busy),
    focus: () => term.focus(),
    size: () => sizeOf(term),
    jump,
  });
  term.textarea?.addEventListener("focus", () => setFocusedPane(sessionId));
}
