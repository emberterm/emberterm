// Pure helpers behind "copy last command + output": find the last command's rows between prompt
// marks, split the command from its output, cap and format. They only need the small buffer and
// marker shapes below, so tests run without a DOM or xterm.

export const MAX_LINES = 300;
export const HEAD_LINES = 40;
/** Prompt marks kept per pane; older ones are disposed so a long session does not pile them up. */
export const MAX_MARKS = 8;

export interface LineLike {
  isWrapped: boolean;
  translateToString(trimRight?: boolean): string;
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
 * Rows `[from, to)` as logical lines: a wrapped row continues the line before it, so a long URL
 * stays in one piece. Only the last row of a logical line is right-trimmed; trailing blank lines go.
 */
export function readLines(buf: BufferLike, from: number, to: number): string[] {
  const lines: string[] = [];
  const end = Math.min(to, buf.length);
  for (let y = Math.max(0, from); y < end; y++) {
    const row = buf.getLine(y);
    if (!row) continue;
    const next = y + 1 < end ? buf.getLine(y + 1) : undefined;
    const text = row.translateToString(!next?.isWrapped);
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

/** Over `max` lines, keeps the first `head` and the rest of the budget from the end. */
export function capLines(lines: string[], max = MAX_LINES, head = HEAD_LINES): string[] {
  if (lines.length <= max) return lines;
  const omitted = lines.length - max;
  const note = `… ${omitted} line${omitted === 1 ? "" : "s"} omitted …`;
  return [...lines.slice(0, head), note, ...lines.slice(lines.length - (max - head))];
}

export function formatCopy(header: string, command: string | null, output: string[]): string {
  return [header, ...(command !== null ? [`$ ${command}`] : []), ...output].join("\n");
}

export interface PromptMarks {
  add(marker: MarkerLike | undefined): void;
  /** The command the shell just finished; the shell reports it right after printing the new prompt's mark. */
  setCommand(cmd: string): void;
  capture(buf: BufferLike, busy: boolean): Capture;
}

interface Entry {
  marker: MarkerLike;
  /** The command that ran in the span ending at this marker. */
  command: string | null;
}

export function createPromptMarks(): PromptMarks {
  const entries: Entry[] = [];

  return {
    add(marker) {
      if (!marker) return;
      entries.push({ marker, command: null });
      while (entries.length > MAX_MARKS) entries.shift()?.marker.dispose();
    },

    setCommand(cmd) {
      const newest = entries.at(-1);
      if (newest) newest.command = cmd;
    },

    capture(buf, busy) {
      const live = entries.filter((e) => !e.marker.isDisposed);
      const end = buf.baseY + buf.cursorY + 1;
      // Still running: no new prompt yet, so the span is the newest prompt through the cursor row.
      if (busy && live.length > 0) {
        return { mode: "marks", command: null, lines: readLines(buf, live[live.length - 1].marker.line, end) };
      }
      // Newest span first. Once the shell has reported any command, a span without one is an empty
      // Enter, however tall the prompt is (Git Bash's default is three lines). A shell that never
      // reports commands cannot tell us, so there a span of one line is taken to be an empty prompt.
      const reports = live.some((e) => e.command !== null);
      for (let i = live.length - 1; i >= 1; i--) {
        const lines = readLines(buf, live[i - 1].marker.line, live[i].marker.line);
        const command = live[i].command;
        if (command !== null || (!reports && lines.length > 1)) return { mode: "marks", command, lines };
      }
      return { mode: "fallback", command: null, lines: readLines(buf, end - MAX_LINES, end) };
    },
  };
}
