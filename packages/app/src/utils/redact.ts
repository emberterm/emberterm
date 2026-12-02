/** What replaces a masked value. */
export const MASK = "••••";

const PRIVATE_KEY = /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g;
const BEARER = /\b(Bearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi;
// Authorization: <scheme> <credential>. Group 2 is the scheme word, kept so the text still reads.
const AUTHORIZATION = /(authorization["']?\s*[:=]\s*["']?)((?:bearer|basic|token|digest|negotiate|apikey)\s+)?([^\s"']{4,})/gi;
// The scheme length is bounded: an open-ended class retried from every position is quadratic.
const URL_CREDENTIALS = /(\b[a-z][a-z0-9+.-]{0,19}:\/\/[^\s/:@]+:)([^\s/@]+)(@)/gi;
const SECRET_FLAG = /(--(?:password|passwd|token|secret|api-?key)(?:=|\s+))([^\s-]\S*)/gi;
// key = value / key: value, where the key names a secret. The match starts at the keyword (a
// leading `[\w.-]*` would be quadratic on long unbroken text); the key's own prefix stays in the
// text. The key may be quoted (JSON), and the quotes may be backslash-escaped when the JSON sits
// inside a shell string (`curl -d "{\"token\":\"x\"}"`). Group 3 is the optional opening quote.
const KEY_VALUE = /(token|secret|password|passwd|api[_-]?key|private[_-]?key)([\w.-]*\\?["']?\s*[=:]\s*)(\\?["']?)([^\s"']{4,})\3/gi;
const KNOWN_PREFIX = /\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|glpat-[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16})\b/g;
// A URL is matched whole, so its parameters (client ids, code challenges) are left readable.
// No "/" in the run class: file paths are long, often hold digits, and are not secrets.
const URL_OR_LONG_RUN = /https?:\/\/\S+|[A-Za-z0-9+_-]{32,}={0,2}/g;
const HEX_ONLY = /^[0-9a-f]+$/;
/** Lengths of common non-secret lowercase hex: MD5 or a Cloudflare account id, git SHA-1, SHA-256. */
const HASH_LENGTHS = new Set([32, 40, 64]);
const EVM_ADDRESS = /^0x[0-9a-fA-F]{40}$/;

/** A long run reads as a secret when it is hex of an unusual length, or mixes upper, lower and digits. */
function looksSecret(run: string): boolean {
  if (!/\d/.test(run) || !/[A-Za-z]/.test(run) || EVM_ADDRESS.test(run)) return false;
  if (HEX_ONLY.test(run)) return !HASH_LENGTHS.has(run.length);
  return /[a-z]/.test(run) && /[A-Z]/.test(run);
}

/**
 * Masks values that look like secrets: private keys, Bearer tokens and other Authorization
 * credentials, URL passwords, secret-named flags and key/value pairs, well-known token prefixes,
 * and long runs that look random. Best effort, like `utils/history.ts`: it keeps key names so the
 * text still reads, and it never promises to catch everything. `count` is how many values were replaced.
 */
export function redactSecrets(text: string): { text: string; count: number } {
  let count = 0;
  const hit = () => {
    count++;
    return MASK;
  };
  const masked = (value: string) => value.startsWith("•");

  let out = text.replace(PRIVATE_KEY, hit);
  out = out.replace(BEARER, (_m, lead: string) => lead + hit());
  out = out.replace(AUTHORIZATION, (m, lead: string, scheme: string | undefined, value: string) =>
    masked(value) ? m : lead + (scheme ?? "") + hit(),
  );
  out = out.replace(URL_CREDENTIALS, (_m, lead: string, _pw: string, at: string) => lead + hit() + at);
  out = out.replace(SECRET_FLAG, (m, lead: string, value: string) => (masked(value) ? m : lead + hit()));
  out = out.replace(KEY_VALUE, (m, key: string, mid: string, quote: string, value: string) =>
    masked(value) ? m : key + mid + quote + hit() + quote,
  );
  out = out.replace(KNOWN_PREFIX, hit);
  out = out.replace(URL_OR_LONG_RUN, (m) => (m.startsWith("http") || !looksSecret(m) ? m : hit()));
  return { text: out, count };
}
