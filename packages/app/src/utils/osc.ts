/**
 * Extracts the filesystem path from an OSC 7 payload (`file://<host>/<path>`).
 * Our prompt hooks emit raw paths, so decoding is best-effort: a literal `%`
 * that is not valid percent-encoding is kept as-is.
 */
export function parseOsc7(data: string): string | null {
  if (!data.startsWith("file://")) return null;
  const rest = data.slice("file://".length);
  const slash = rest.indexOf("/");
  if (slash < 0) return null;
  let path = rest.slice(slash);
  try {
    path = decodeURIComponent(path);
  } catch {
    // keep the raw path
  }
  // pwsh reports `/D:/x`; Windows needs `D:/x`.
  if (/^\/[A-Za-z]:(\/|$)/.test(path)) path = path.slice(1);
  return path;
}

/** Largest OSC 52 payload accepted, in bytes after decoding: a program should not fill the clipboard. */
export const OSC52_MAX_CHARS = 100_000;

/** Decodes an OSC 52 clipboard *write* (`<target>;<base64>`). Reads (`?`) and oversize payloads are refused. */
export function parseOsc52(data: string): string | null {
  const sep = data.indexOf(";");
  if (sep < 0) return null;
  const b64 = data.slice(sep + 1);
  if (!b64 || b64 === "?") return null;
  if (b64.length > Math.ceil(OSC52_MAX_CHARS / 3) * 4) return null;
  try {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    if (bytes.length > OSC52_MAX_CHARS) return null;
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

/**
 * OSC 133 prompt marks from our bash hook: `C` = a command started (busy), `A` / `D` = the shell
 * is back at a prompt (idle). Anything else (e.g. `B`) says nothing about busyness.
 */
export function parseOsc133(data: string): boolean | null {
  const mark = data.split(";")[0];
  if (mark === "C") return true;
  if (mark === "A" || mark === "D") return false;
  return null;
}

/**
 * A mark that says "a prompt starts here": bash's `A`, and `ember-prompt` from the pwsh hook.
 * pwsh cannot use `A`: `parseOsc133` reads it as "idle", which would make pwsh look like a shell
 * that reports its own busy state and so skip the process-tree check when a tab is closed.
 */
export function isPromptStart(data: string): boolean {
  return data === "A" || data.startsWith("A;") || data === "ember-prompt";
}

/**
 * OSC 133;E;<nonce>;<command> from our prompt hooks: the command that just ran, percent-encoded so
 * `;`, ESC and newlines cannot end the sequence. The nonce is this session's secret (the shell gets
 * it in its environment and keeps it out of children), so a mark a program printed itself is
 * ignored. Returns null for every other mark.
 */
export function parseOsc133Command(data: string, nonce: string): string | null {
  const prefix = `E;${nonce};`;
  if (!nonce || !data.startsWith(prefix)) return null;
  const raw = data.slice(prefix.length);
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/**
 * OSC 133;ember-done;<nonce>;<exit code>[;<ms>] from our prompt hooks: the command that ran since the
 * last prompt ended. Not the standard `D`: `parseOsc133` reads that as "idle" (see `isPromptStart`),
 * and any program can print it. pwsh sends the duration; for the other shells it is null and the
 * caller measures from `C`. Returns null for every other mark, a wrong nonce or malformed numbers.
 */
export function parseOsc133Done(data: string, nonce: string): { exitCode: number; durationMs: number | null } | null {
  const prefix = `ember-done;${nonce};`;
  if (!nonce || !data.startsWith(prefix)) return null;
  const m = /^(-?\d{1,10})(?:;(\d{1,15}))?$/.exec(data.slice(prefix.length));
  return m && { exitCode: Number(m[1]), durationMs: m[2] === undefined ? null : Number(m[2]) };
}
