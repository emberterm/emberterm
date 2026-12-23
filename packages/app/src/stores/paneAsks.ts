// "A program asks for the user" per pane (OSC 9, OSC 777, or the bell while a command runs), also for the
// pane they are in. For what covers the terminals, such as a game. An event, not state, like commandDone.ts.
const listeners = new Set<(sessionId: string, text: string) => void>();

/** Runs `fn` whenever a program in any pane asks for the user; returns the unsubscribe. */
export function onPaneAsks(fn: (sessionId: string, text: string) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export const paneAsksHeard = (): boolean => listeners.size > 0;

export function reportPaneAsks(sessionId: string, text: string) {
  listeners.forEach((fn) => fn(sessionId, text));
}
