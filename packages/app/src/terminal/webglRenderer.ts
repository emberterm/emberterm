import { WebglAddon } from "@xterm/addon-webgl";
import type { Terminal } from "@xterm/xterm";

/**
 * Renders `term` with WebGL until the returned function is called. Disposing the addon hands the
 * terminal back to xterm's DOM renderer, which is also what happens when WebGL cannot start or the
 * GPU drops the context; `onLost` is told about those two.
 */
export function attachWebgl(term: Terminal, onLost?: () => void): () => void {
  let addon: WebglAddon | undefined = new WebglAddon();
  const release = () => {
    addon?.dispose();
    addon = undefined;
  };
  const lost = () => {
    release();
    onLost?.();
  };
  addon.onContextLoss(lost);
  try {
    term.loadAddon(addon);
  } catch (e) {
    console.warn("WebGL renderer unavailable, using the DOM renderer", e);
    lost();
  }
  return release;
}

/**
 * Panes that have a WebGL context, shown or hidden. Creating one costs about 30 ms on every tab
 * switch, but Chromium keeps only ~16 live contexts across all tabs and splits and silently drops
 * the oldest, so hidden panes give theirs up, the least recently shown first. Enough for a tab of
 * 8 panes; any more in one tab use xterm's DOM renderer.
 */
export const KEPT_CONTEXTS = 8;

/** In order of last shown, oldest first. */
const kept = new Map<Terminal, () => void>();
const onScreen = new Set<Terminal>();

/** Renders `term` with WebGL, reusing its context when it still has one. */
export function showWithWebgl(term: Terminal): void {
  onScreen.add(term);
  const release = kept.get(term);
  if (release) {
    kept.delete(term);
    kept.set(term, release);
    return;
  }
  if (kept.size >= KEPT_CONTEXTS) {
    const oldest = [...kept.keys()].find((t) => !onScreen.has(t));
    if (!oldest) return; // taking one from a pane next to it would only move the problem
    giveBack(oldest);
  }
  let failed = false;
  const fresh = attachWebgl(term, () => { failed = true; kept.delete(term); });
  if (!failed) kept.set(term, fresh);
}

/** `term` is off screen: it keeps its context until a shown pane needs one. */
export function hideWebgl(term: Terminal): void {
  onScreen.delete(term);
}

function giveBack(term: Terminal): void {
  const release = kept.get(term);
  kept.delete(term);
  release?.();
}

/** Gives back `term`'s context; call before disposing the terminal. */
export function dropWebgl(term: Terminal): void {
  onScreen.delete(term);
  giveBack(term);
}
