import type { Terminal } from "@xterm/xterm";
import { registerPaneCapture, setFocusedPane } from "../session/copyLast.js";
import { getPaneNonce } from "../session/nonces.js";
import { reportCommandDone } from "../stores/commandDone.js";
import { isPromptStart, parseOsc133, parseOsc133Command } from "../utils/osc.js";
import { createCommandTracker } from "./commandTracker.js";
import { createPromptMarks } from "./lastOutput.js";

/**
 * Tracks this pane's prompts for "copy last command + output", reports each finished command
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
    if (done) reportCommandDone({ sessionId, ...done });
    return false;
  });
  // buffer.normal, not .active: a full-screen program must not hide the last command.
  registerPaneCapture(sessionId, { capture: (busy) => marks.capture(term.buffer.normal, busy), focus: () => term.focus() });
  term.textarea?.addEventListener("focus", () => setFocusedPane(sessionId));
}
