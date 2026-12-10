import { redactSecrets } from "./redact.js";

/** Commands kept per pane and replayed into the shell on restore. */
export const HISTORY_MAX = 10;

/** A pasted blob is not a command worth recalling and would bloat session.json. */
const MAX_COMMAND_CHARS = 1000;

/**
 * session.json is plaintext, so obvious secrets are kept out. Best effort, not a guarantee. On top
 * of what `redactSecrets` masks (URL passwords, `--password value`, known token shapes): a keyword
 * inside a longer name (`AWS_SECRET_ACCESS_KEY=`), even with a short value, PowerShell's
 * `-AsPlainText` and curl's `-u user:pass`. `-p` is left alone: it is a port as often as a password.
 */
const SECRET =
  /(password|passwd|secret|token|api[_-]?key|authorization|bearer)\w*\s*[=:]|-AsPlainText\b|\bcurl\b.*\s(?:-u|--user)(?:\s+|=)?[^\s:]+:\S/i;

/** Whether a command may be saved: not empty, hidden (leading space), multi-line, huge or secret-looking. */
export function shouldRecord(cmd: string): boolean {
  if (!cmd.trim() || cmd.startsWith(" ")) return false;
  if (cmd.includes("\n") || cmd.includes("\r") || cmd.length > MAX_COMMAND_CHARS) return false;
  return !SECRET.test(cmd) && redactSecrets(cmd).count === 0;
}

/** `list` plus `cmd` as the newest entry: a repeat of the last command is dropped, only the newest `max` stay. */
export function appendCommand(list: readonly string[], cmd: string, max = HISTORY_MAX): string[] {
  const base = list.length && list[list.length - 1] === cmd ? [...list] : [...list, cmd];
  return base.slice(-max);
}
