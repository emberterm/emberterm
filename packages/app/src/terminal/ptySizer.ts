export interface PtySizer {
  /** A size that may keep changing (a window drag): sent at once, then at most once per interval. */
  push(cols: number, rows: number): void;
  /** A size that is final (first fit, font, padding, tab shown): sent at once, replacing any waiting size. */
  flush(cols: number, rows: number): void;
  /** Drops a waiting size; the pane is going away. */
  cancel(): void;
}

/**
 * Tells the PTY the grid size, but not twice in a row for the same size and not on every tick of
 * a drag: each resize makes the pseudo console reflow and the program inside redraw.
 */
export function createPtySizer(
  send: (cols: number, rows: number) => Promise<unknown>,
  intervalMs = 100,
): PtySizer {
  let lastSent = "";
  let lastSentAt = 0;
  let waiting: { cols: number; rows: number } | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const keyOf = (cols: number, rows: number) => `${cols}x${rows}`;

  function drop() {
    clearTimeout(timer);
    timer = undefined;
    waiting = null;
  }

  function sendNow(cols: number, rows: number) {
    const key = keyOf(cols, rows);
    lastSent = key;
    lastSentAt = Date.now();
    send(cols, rows).catch((e) => {
      // Forget it so the next call for this size tries again.
      if (lastSent === key) lastSent = "";
      console.error(e);
    });
  }

  function fire() {
    timer = undefined;
    const w = waiting;
    waiting = null;
    if (w && keyOf(w.cols, w.rows) !== lastSent) sendNow(w.cols, w.rows);
  }

  return {
    push(cols, rows) {
      if (keyOf(cols, rows) === lastSent) {
        drop(); // the drag came back to the size the PTY already has
        return;
      }
      const sinceLast = Date.now() - lastSentAt;
      if (!timer && sinceLast >= intervalMs) {
        sendNow(cols, rows);
        return;
      }
      waiting = { cols, rows };
      timer ??= setTimeout(fire, Math.max(0, intervalMs - sinceLast));
    },
    flush(cols, rows) {
      drop();
      if (keyOf(cols, rows) !== lastSent) sendNow(cols, rows);
    },
    cancel: drop,
  };
}
