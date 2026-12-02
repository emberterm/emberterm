/** What replaces a masked value. */
export const MASK = "••••";

const PRIVATE_KEY = /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g;
const BEARER = /\b(Bearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi;
// key = value / key: value, where the key names a secret. Group 3 is the optional opening quote.
const KEY_VALUE = /\b([\w.-]*(?:token|secret|password|passwd|api[_-]?key|authorization)[\w.-]*)(\s*[=:]\s*)(["']?)([^\s"']{4,})\3/gi;
const KNOWN_PREFIX = /\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16})\b/g;
// No "/" in the class: file paths are long, often hold digits, and are not secrets.
const LONG_RUN = /[A-Za-z0-9+_-]{32,}={0,2}/g;
/** Git SHA-1 and SHA-256 hashes show up in ordinary output and are not secrets. */
const GIT_HASH = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;

/**
 * Masks values that look like secrets: private keys, Bearer tokens, values of keys named token,
 * secret, password or api key, well-known token prefixes, and long mixed letter-and-digit runs.
 * Best effort, like `utils/history.ts`: it keeps key names so the text still reads, and it never
 * promises to catch everything. `count` is how many values were replaced.
 */
export function redactSecrets(text: string): { text: string; count: number } {
  let count = 0;
  const hit = () => {
    count++;
    return MASK;
  };

  let out = text.replace(PRIVATE_KEY, hit);
  out = out.replace(BEARER, (_m, lead: string) => lead + hit());
  out = out.replace(KEY_VALUE, (m, key: string, sep: string, quote: string, value: string) => {
    // "Authorization: Bearer x": the Bearer rule owns the token. Already-masked values are left alone.
    if (/^(?:bearer|basic)$/i.test(value) || value.startsWith("•")) return m;
    return key + sep + quote + hit() + quote;
  });
  out = out.replace(KNOWN_PREFIX, hit);
  out = out.replace(LONG_RUN, (m) => {
    if (!/\d/.test(m) || !/[A-Za-z]/.test(m) || GIT_HASH.test(m)) return m;
    return hit();
  });
  return { text: out, count };
}
