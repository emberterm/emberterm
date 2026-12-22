// Panes that run `ssh`. Such a pane keeps its id, terminal and scrollback over several connections:
// it waits for Enter after a restore and after a lost connection, so nothing connects unasked.
import { sessionAck, sessionClose, sessionCreate } from "../ipc/client.js";
import type { SessionExitPayload } from "../ipc/events.js";
import { noteOutput } from "../stores/app.js";
import { forgetPane } from "../stores/paneBusy.js";
import { createOutputSink, registerOutputSink, type OutputSink } from "../terminal/outputSink.js";
import { sshProfileId } from "./profiles.js";

/**
 * What `ssh` exits with when the connection fails (255) or drops (-1, which only Windows does not
 * cut to 255); otherwise it is the remote shell's own code.
 */
const SSH_ERRORS = [255, -1];
/** The last output can arrive just after the exit event; the prompt belongs below it. */
const PROMPT_DELAY_MS = 150;
/** A remote banner is not news for a background tab. */
const STARTUP_GRACE_MS = 2000;

/**
 * Undoes what a remote program set and can no longer reset: alternate screen (the saved cursor
 * keeps the position if there was none), keys, colours, scroll region, mouse reports.
 */
const RESET_MODES = "\x1b7\x1b[?1049l\x1b[!p\x1b[?1000l\x1b[?1006l";

interface SshPane {
  host: string;
  sink: OutputSink;
  waiting: boolean;
  promptTimer?: ReturnType<typeof setTimeout>;
}
const panes = new Map<string, SshPane>();

function print(pane: SshPane, text: string) {
  pane.sink.push(new TextEncoder().encode(text));
}

/** A saved name or an error is only text here: a control character in it must not reach the terminal. */
// eslint-disable-next-line no-control-regex
const plain = (s: string) => s.replace(/[\x00-\x1f\x7f-\x9f]/g, "");

function printPrompt(pane: SshPane) {
  print(pane, `\x1b[2m${plain(pane.host)} is not connected. Press Enter to connect.\x1b[0m\r\n`);
}

/** Opens a pane for `host`; without `connect` it waits for Enter. Returns the pane's session id. */
export async function spawnSshPane(host: string, connect: boolean): Promise<string> {
  const id = `ssh-${crypto.randomUUID()}`;
  const sink = createOutputSink((bytes) => { sessionAck(id, bytes).catch(console.error); });
  const pane: SshPane = { host, sink, waiting: true };
  panes.set(id, pane);
  registerOutputSink(id, sink);
  if (connect) await connectSshPane(id);
  else printPrompt(pane);
  return id;
}

/** Starts `ssh` in a waiting pane; does nothing for any other. */
export async function connectSshPane(id: string): Promise<void> {
  const pane = panes.get(id);
  if (!pane?.waiting) return;
  pane.waiting = false;
  clearTimeout(pane.promptTimer);
  const born = Date.now();
  try {
    await sessionCreate({
      id,
      profileId: sshProfileId(pane.host),
      onOutput: (bytes) => {
        pane.sink.push(bytes);
        noteOutput(id, Date.now() - born > STARTUP_GRACE_MS);
      },
    });
    // Closed while `ssh` was starting: there was no session to close then.
    if (!panes.has(id)) await sessionClose(id);
  } catch (e) {
    pane.waiting = true;
    print(pane, `\x1b[31m${plain(String(e))}\x1b[0m\r\n`);
    printPrompt(pane);
  }
}

/** True while the pane has no connection: Enter connects and other keys go nowhere. */
export const isWaiting = (id: string): boolean => panes.get(id)?.waiting ?? false;

/** True if a pane stays open after its program ended with `code`. */
export const keepsPane = (id: string, code: number): boolean => panes.has(id) && SSH_ERRORS.includes(code);

/** Every session's exit comes here; a lost SSH connection makes its pane wait for Enter. */
export function sshExited({ session_id: id, code }: SessionExitPayload): void {
  const pane = panes.get(id);
  if (!pane || !keepsPane(id, code)) return;
  pane.waiting = true;
  forgetPane(id); // a remote shell may have announced a running command
  pane.promptTimer = setTimeout(() => {
    print(pane, `${RESET_MODES}\r\n`);
    printPrompt(pane);
  }, PROMPT_DELAY_MS);
}

/** The pane is gone. */
export function forgetSshPane(id: string): void {
  clearTimeout(panes.get(id)?.promptTimer);
  panes.delete(id);
}
