import type { Terminal } from "@xterm/xterm";
import { bellRang, programAsks } from "../session/notify.js";
import { parseOsc777, parseOsc9 } from "../utils/notifyText.js";

/** Hands this pane's requests for attention (OSC 9, OSC 777, the bell) to `session/notify.ts`. */
export function attachPaneNotify(term: Terminal, sessionId: string): void {
  for (const [osc, parse] of [[9, parseOsc9], [777, parseOsc777]] as const) {
    term.parser.registerOscHandler(osc, (data) => {
      const text = parse(data);
      if (text) programAsks(sessionId, text);
      return true;
    });
  }
  term.onBell(() => void bellRang(sessionId));
}
