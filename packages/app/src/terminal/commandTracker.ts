import { parseOsc133, parseOsc133Command, parseOsc133Done } from "../utils/osc.js";
import type { CommandDone } from "../stores/commandDone.js";

/** Turns one pane's OSC 133 marks into finished commands. `now` is a monotonic clock in ms. */
export function createCommandTracker(now: () => number) {
  let startedAt: number | null = null;
  let command: string | null = null;

  /** Feeds one mark; returns the finished command when the mark ends one. */
  return (data: string, nonce: string): Omit<CommandDone, "sessionId"> | null => {
    // Keep the first start: a shell or program running inside this command may print its own marks.
    if (parseOsc133(data) === true) startedAt ??= now();
    // The hook reports the command right before its exit code.
    command = parseOsc133Command(data, nonce) ?? command;
    const done = parseOsc133Done(data, nonce);
    if (!done) return null;
    const measured = startedAt === null ? null : Math.max(0, Math.round(now() - startedAt));
    const result = { exitCode: done.exitCode, durationMs: done.durationMs ?? measured, command };
    startedAt = command = null;
    return result;
  };
}
