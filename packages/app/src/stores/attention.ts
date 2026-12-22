import { writable, get } from "svelte/store";

// Which panes ask for the user, per session id, so it does not depend on how a tab lays out its panes.
export interface Attention {
  /** Higher asked later. */
  seq: number;
  /** Its tab has been looked at: the badge goes, the ring stays until the pane itself has focus. */
  seen: boolean;
}

export const attention = writable<ReadonlyMap<string, Attention>>(new Map());

let seq = 0;

/** Marks the pane as asking. A repeat only moves it to the front, without waking subscribers. */
export function raiseAttention(sessionId: string, seen: boolean) {
  const now = get(attention).get(sessionId);
  if (now && now.seen === seen) {
    now.seq = ++seq;
    return;
  }
  attention.update((m) => new Map(m).set(sessionId, { seq: ++seq, seen }));
}

export function clearAttention(sessionId: string) {
  if (!get(attention).has(sessionId)) return;
  attention.update((m) => new Map([...m].filter(([id]) => id !== sessionId)));
}

/** The panes' tab is being viewed. */
export function markSeen(sessionIds: string[]) {
  const unseen = (id: string, a: Attention) => !a.seen && sessionIds.includes(id);
  if (![...get(attention)].some(([id, a]) => unseen(id, a))) return;
  attention.update((m) => new Map([...m].map(([id, a]) => [id, unseen(id, a) ? { ...a, seen: true } : a])));
}

/** Drops panes that no longer exist. */
export function keepAttention(open: ReadonlySet<string>) {
  for (const id of get(attention).keys()) if (!open.has(id)) clearAttention(id);
}

/** The pane that asked most recently. */
export function latestAttention(): string | null {
  let latest: [string, Attention] | null = null;
  for (const entry of get(attention)) if (!latest || entry[1].seq > latest[1].seq) latest = entry;
  return latest?.[0] ?? null;
}
