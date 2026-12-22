// "A command finished" per pane, as reported by the shell's own hook (OSC 133;ember-done). cmd has no
// hook and never reports. An event, not state: nothing here is kept after the listeners ran.
export interface CommandDone {
  sessionId: string;
  /** The shell's exit code: 0 is success, 130 usually Ctrl+C. */
  exitCode: number;
  /** Null when the shell sent no start mark (bash older than 4.4, or a PS0 of the user's own). */
  durationMs: number | null;
  /** Null when the shell did not put the command in its history. */
  command: string | null;
}

const listeners = new Set<(done: CommandDone) => void>();

/** Runs `fn` whenever a command finishes in any pane; returns the unsubscribe. */
export function onCommandDone(fn: (done: CommandDone) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function reportCommandDone(done: CommandDone) {
  listeners.forEach((fn) => fn(done));
}
