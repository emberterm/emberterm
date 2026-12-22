const MAX_CHARS = 200;

/**
 * Text a program wants shown to the user. It is untrusted: control characters and the invisible
 * marks that reorder text are dropped, so it cannot pose as another line, and it is cut to 200 characters.
 */
export function cleanNotifyText(text: string): string {
  const clean = text.replace(/[\p{Cc}\p{Zl}\p{Zp}\s]+/gu, " ").replace(/[\p{Cf}\p{Cs}]/gu, "").trim();
  const chars = [...clean];
  return chars.length > MAX_CHARS ? `${chars.slice(0, MAX_CHARS - 1).join("")}…` : clean;
}

/** OSC 9: the message, or null for ConEmu's numeric subcommands such as `9;4` (progress) and `9;9` (folder). */
export function parseOsc9(data: string): string | null {
  return /^\d{1,2}(;|$)/.test(data) ? null : cleanNotifyText(data) || null;
}

/** OSC 777;notify;<title>;<body> as one line; null for its other subcommands. */
export function parseOsc777(data: string): string | null {
  const [kind, title = "", ...body] = data.split(";");
  if (kind !== "notify") return null;
  return cleanNotifyText([title, body.join(";")].filter((s) => s.trim()).join(": ")) || null;
}

export function formatDuration(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return s % 60 ? `${m} m ${s % 60} s` : `${m} m`;
  return m % 60 ? `${Math.floor(m / 60)} h ${m % 60} m` : `${m / 60} h`;
}

/** "Done in 2 m 14 s" or "Failed (exit 1) after 2 m 14 s". */
export function finishedText(exitCode: number, durationMs: number): string {
  const time = formatDuration(durationMs);
  return exitCode === 0 ? `Done in ${time}` : `Failed (exit ${exitCode}) after ${time}`;
}

/** "Failed · exit 1 · 12.4 s", for the mark beside a failed command. */
export function failedText(exitCode: number, durationMs: number | null): string {
  const parts = ["Failed", `exit ${exitCode}`];
  if (durationMs !== null) {
    if (durationMs < 50) parts.push("< 0.1 s");
    else if (durationMs < 59_950) parts.push(`${(durationMs / 1000).toFixed(1)} s`);
    else parts.push(formatDuration(durationMs));
  }
  return parts.join(" · ");
}
