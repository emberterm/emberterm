// Pure helpers behind the prompt shortcuts and the failure marks: which row to go to, which row to mark.
import type { BufferLike } from "./lastOutput.js";

export type JumpDirection = "prev" | "next";

/** A prompt and the start of its command fit in this many rows. */
const MAX_PROMPT_ROWS = 20;

/**
 * The row in `[from, to)` where `command` was typed: a prompt can span several lines, and its first
 * one is often blank. Unknown or not found: the first row with text.
 */
export function commandRow(buf: BufferLike, from: number, to: number, command: string | null): number {
  const typed = command?.split("\n")[0].trim();
  let firstText: number | null = null;
  let start = from;
  let line = "";
  for (let y = from; y < Math.min(to, from + MAX_PROMPT_ROWS); y++) {
    const row = buf.getLine(y);
    if (!row) break;
    if (!row.isWrapped) {
      start = y;
      line = "";
    }
    line += row.translateToString(!buf.getLine(y + 1)?.isWrapped);
    if (firstText === null && line.trim()) firstText = start;
    if (typed && line.trimEnd().endsWith(typed)) return start;
  }
  return firstText ?? from;
}

export interface PromptNav {
  /** The prompt row to go to, or null past either end. `running`: the newest prompt's command still runs. */
  (dir: JumpDirection, lines: number[], view: { viewportY: number; baseY: number }, running: boolean): number | null;
  /** Where the view ended up after going there. */
  moved(viewportY: number): void;
}

/**
 * Steps from the prompt it went to last while the view has not moved since: near the end of the
 * buffer the view cannot scroll that prompt to the top, so the view alone would not tell.
 */
export function createPromptNav(): PromptNav {
  let last: { line: number; viewportY: number } | null = null;

  const nav = (dir: JumpDirection, lines: number[], { viewportY, baseY }: { viewportY: number; baseY: number }, running: boolean) => {
    let from = viewportY;
    if (last?.viewportY === viewportY && lines.includes(last.line)) from = last.line;
    else if (viewportY === baseY) from = running ? Infinity : (lines.at(-1) ?? 0);
    const line = (dir === "prev" ? lines.findLast((l) => l < from) : lines.find((l) => l > from)) ?? null;
    last = line === null ? null : { line, viewportY };
    return line;
  };
  return Object.assign(nav, { moved: (viewportY: number) => { if (last) last.viewportY = viewportY; } });
}
