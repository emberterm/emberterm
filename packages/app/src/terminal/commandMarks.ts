import type { IMarker, Terminal } from "@xterm/xterm";
import { failedText } from "../utils/notifyText.js";
import type { MarkerLike } from "./lastOutput.js";
import { commandRow } from "./promptNav.js";

const TINT_MS = 1000;
/** Ctrl+C: the user ended it, it did not fail. */
const INTERRUPTED = 130;

function markRow(term: Terminal, row: number): IMarker | undefined {
  const { baseY, cursorY } = term.buffer.normal;
  return term.registerMarker(row - baseY - cursorY);
}

/** Marks a failed command with a bar in the padding beside it, so no text moves. Styles are in app.css. */
export function markIfFailed(
  term: Terminal,
  span: { from: MarkerLike; to: MarkerLike } | null,
  done: { command: string | null; exitCode: number; durationMs: number | null },
) {
  if (!span || done.exitCode === 0 || done.exitCode === INTERRUPTED) return;
  // A decoration of its own row: it goes with the row when that is cleared or leaves the scrollback.
  const marker = markRow(term, commandRow(term.buffer.normal, span.from.line, span.to.line, done.command));
  const decoration = marker && term.registerDecoration({ marker, layer: "top" });
  decoration?.onRender((el) => {
    if (el.firstChild) return;
    const bar = document.createElement("div");
    bar.className = "failed-command";
    bar.title = failedText(done.exitCode, done.durationMs);
    bar.setAttribute("role", "img");
    bar.setAttribute("aria-label", bar.title);
    el.classList.add("command-mark");
    el.append(bar);
  });
}

/** Tints a prompt for a moment, so the eye finds it after a jump. Dispose the result to end it early. */
export function tintRow(term: Terminal, row: number): IMarker | undefined {
  const marker = markRow(term, row);
  const decoration = marker && term.registerDecoration({ marker, width: term.cols, layer: "top" });
  decoration?.onRender((el) => el.classList.add("command-mark", "jumped-prompt"));
  setTimeout(() => marker?.dispose(), TINT_MS);
  return marker;
}
