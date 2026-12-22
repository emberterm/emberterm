// Pure helpers behind "copy last command + output": find the last command's rows between prompt
// marks, split the command from its output, cap and format. They only need the small buffer and
// marker shapes below, so tests run without a DOM or xterm.

export const MAX_LINES = 300;
export const HEAD_LINES = 40;
/** One logical line can be a megabyte of minified output; a copy for an assistant does not need it all. */
export const MAX_LINE_CHARS = 4000;
/**
 * Prompt marks kept per pane; older ones are disposed so a long session does not pile them up.
 * It also bounds how many empty Enter presses can sit between now and the last real command, and
 * how far back the prompt shortcuts go.
 */
export const MAX_MARKS = 500;

export interface LineLike {
  isWrapped: boolean;
  translateToString(trimRight?: boolean, startColumn?: number, endColumn?: number): string;
}

export interface BufferLike {
  length: number;
  baseY: number;
  cursorY: number;
  getLine(y: number): LineLike | undefined;
}

/** The part of xterm's IMarker used here. `line` is -1 once the row scrolled out of the scrollback. */
export interface MarkerLike {
  readonly line: number;
  readonly isDisposed: boolean;
  dispose(): void;
}

export interface Capture {
  /** "marks": the span came from prompt marks. "fallback": the last rows up to the cursor. */
  mode: "marks" | "fallback";
  /** The command the shell reported for this span; null when unknown (running, or no report). */
  command: string | null;
  lines: string[];
}

/**
 * A prompt mark can arrive mid-row, when the output before it did not end with a newline (a bare
 * JSON body from curl). Such a row belongs to both spans: up to the mark's column to the output
 * before it, from that column on to the prompt after it.
 */
export interface Cols {
  /** Start the first row at this column. */
  fromCol?: number;
  /** Also read row `to`, up to this column (0: do not read it). */
  toCol?: number;
}

/**
 * Rows `[from, to)` as logical lines: a wrapped row continues the line before it, so a long URL
 * stays in one piece. Only the last row of a logical line is right-trimmed; trailing blank lines go.
 */
export function readLines(buf: BufferLike, from: number, to: number, cols: Cols = {}): string[] {
  const { fromCol = 0, toCol = 0 } = cols;
  const lines: string[] = [];
  const end = Math.min(to + (toCol > 0 ? 1 : 0), buf.length);
  for (let y = Math.max(0, from); y < end; y++) {
    const row = buf.getLine(y);
    if (!row) continue;
    const next = y + 1 < end ? buf.getLine(y + 1) : undefined;
    const text = row.translateToString(!next?.isWrapped, y === from ? fromCol : 0, y === to && toCol > 0 ? toCol : undefined);
    if (row.isWrapped && lines.length > 0) lines[lines.length - 1] += text;
    else lines.push(text);
  }
  while (lines.length > 0 && lines[lines.length - 1].trim() === "") lines.pop();
  return lines;
}

/**
 * Drops the prompt and the typed command from the top of a span so the paste can show `$ command`.
 * The command's line is the first one that ends with the command's first line (a prompt can span
 * several lines). Unknown or not found: every line is kept and no command is reported.
 */
export function splitCommand(lines: string[], command: string | null): { command: string | null; output: string[] } {
  const first = command?.split("\n")[0].trim();
  if (!command || !first) return { command: null, output: lines };
  const at = lines.findIndex((l) => l.trimEnd().endsWith(first));
  return at < 0 ? { command: null, output: lines } : { command, output: lines.slice(at + 1) };
}

function clipLine(line: string): string {
  const extra = line.length - MAX_LINE_CHARS;
  return extra <= 0 ? line : `${line.slice(0, MAX_LINE_CHARS)}… (${extra} more character${extra === 1 ? "" : "s"})`;
}

/** Clips very long lines, then over `max` lines keeps the first `head` and the rest of the budget from the end. */
export function capLines(lines: string[], max = MAX_LINES, head = HEAD_LINES): string[] {
  const clipped = lines.map(clipLine);
  if (clipped.length <= max) return clipped;
  const omitted = clipped.length - max;
  const note = `… ${omitted} line${omitted === 1 ? "" : "s"} omitted …`;
  return [...clipped.slice(0, head), note, ...clipped.slice(clipped.length - (max - head))];
}

export function formatCopy(header: string, command: string | null, output: string[]): string {
  return [header, ...(command !== null ? [`$ ${command}`] : []), ...output].join("\n");
}

export interface PromptMarks {
  /** `col` is the cursor column when the mark arrived (0 unless the output before it had no final newline). */
  add(marker: MarkerLike | undefined, col?: number): void;
  /** The command the shell just finished; the shell reports it right after printing the new prompt's mark. */
  setCommand(cmd: string): void;
  /** The shell printed 133;C: a command started running, whether or not it will be reported. */
  noteRan(): void;
  capture(buf: BufferLike, busy: boolean): Capture;
  /** Rows of the prompts still in the buffer, oldest first. */
  lines(): number[];
  /** Forgets every prompt, once the buffer they were in is gone. */
  clear(): void;
  /** The newest prompt's command has started and no prompt followed yet. */
  running(): boolean;
  /** The prompt of the command that just finished and the prompt after it; null once either is gone. */
  finished(): { from: MarkerLike; to: MarkerLike } | null;
}

interface Entry {
  marker: MarkerLike;
  col: number;
  /** The command that ran in the span ending at this marker, as the shell reported it. */
  command: string | null;
  /** A command started in the span ending at this marker (133;C), even if the shell did not report it. */
  ran: boolean;
}

export function createPromptMarks(): PromptMarks {
  const entries: Entry[] = [];
  // 133;C arrives before the prompt mark that ends its span, so it waits for that mark.
  let ranSincePrompt = false;

  return {
    add(marker, col = 0) {
      if (!marker) return;
      entries.push({ marker, col, command: null, ran: ranSincePrompt });
      ranSincePrompt = false;
      while (entries.length > MAX_MARKS) entries.shift()?.marker.dispose();
    },

    noteRan() {
      ranSincePrompt = true;
    },

    setCommand(cmd) {
      const newest = entries.at(-1);
      if (newest) newest.command = cmd;
    },

    lines: () => entries.filter((e) => !e.marker.isDisposed).map((e) => e.marker.line),
    running: () => ranSincePrompt,

    clear() {
      for (const e of entries.splice(0)) e.marker.dispose();
    },

    finished() {
      const [from, to] = entries.slice(-2).map((e) => e.marker);
      return to && !from.isDisposed && !to.isDisposed ? { from, to } : null;
    },

    capture(buf, busy) {
      const live = entries.filter((e) => !e.marker.isDisposed);
      const end = buf.baseY + buf.cursorY + 1;
      // Still running: no new prompt yet, so the span is the newest prompt through the cursor row.
      if (busy && live.length > 0) {
        const newest = live[live.length - 1];
        return { mode: "marks", command: null, lines: readLines(buf, newest.marker.line, end, { fromCol: newest.col }) };
      }
      // Newest span first. A span counts only if a command ran in it (133;C) or the shell reported
      // one (133;E); anything else is an empty Enter, however tall the prompt (Git Bash's is three
      // lines). 133;C also covers a command the shell does not report, such as a repeat under
      // HISTCONTROL=ignoredups, which would otherwise make the copy return an older command.
      for (let i = live.length - 1; i >= 1; i--) {
        const lines = readLines(buf, live[i - 1].marker.line, live[i].marker.line, { fromCol: live[i - 1].col, toCol: live[i].col });
        const command = live[i].command;
        if (command !== null || live[i].ran) return { mode: "marks", command, lines };
      }
      return { mode: "fallback", command: null, lines: readLines(buf, end - MAX_LINES, end) };
    },
  };
}
