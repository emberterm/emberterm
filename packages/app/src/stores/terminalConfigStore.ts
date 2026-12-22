import { writable, get } from "svelte/store";
import { configGet, configUpdate } from "../ipc/client.js";
import { savedValue } from "./savedValue.js";

export interface TerminalConfig {
  /** "block" | "bar" | "underline" */
  cursorStyle: string;
  cursorBlink: boolean;
  /** Draw bold ANSI text using bright color variants */
  boldInBright: boolean;
  scrollbackLines: number;
  confirmCloseRunning: boolean;
  bellSound: boolean;
  /** Let a program set the clipboard with OSC 52 */
  osc52Clipboard: boolean;
  /** Open a Markdown file in the preview when a cat-like command has shown it */
  previewOnCat: boolean;
  /** Notify when a program asks for attention in a pane you are not in */
  notifyOnRequest: boolean;
  /** Notify when a command that ran for `notifyFinishSeconds` or longer ends there */
  notifyOnFinish: boolean;
  notifyFinishSeconds: number;
}

/** Defaults mirror config.rs defaults. */
const DEFAULTS: TerminalConfig = {
  cursorStyle: "block",
  cursorBlink: true,
  boldInBright: true,
  scrollbackLines: 10000,
  confirmCloseRunning: true,
  bellSound: true,
  osc52Clipboard: false,
  previewOnCat: false,
  notifyOnRequest: true,
  notifyOnFinish: true,
  notifyFinishSeconds: 10,
};

export const terminalConfig = writable<TerminalConfig>({ ...DEFAULTS });

const saved = savedValue(terminalConfig, (c) =>
  configUpdate({
    appearance: {
      cursor_style: c.cursorStyle,
      cursor_blink: c.cursorBlink,
      bold_in_bright: c.boldInBright,
    },
    behavior: {
      scrollback_lines: c.scrollbackLines,
      confirm_close_running: c.confirmCloseRunning,
      bell_sound: c.bellSound,
      osc52_clipboard: c.osc52Clipboard,
      preview_on_cat: c.previewOnCat,
      notify_on_request: c.notifyOnRequest,
      notify_on_finish: c.notifyOnFinish,
      notify_finish_seconds: c.notifyFinishSeconds,
    },
  }),
);

/** Pull terminal settings from the persisted config and sync into the store. */
export async function loadTerminalConfig(): Promise<void> {
  try {
    const cfg = await configGet() as {
      appearance?: {
        cursor_style?: string;
        cursor_blink?: boolean;
        bold_in_bright?: boolean;
      };
      behavior?: {
        scrollback_lines?: number;
        confirm_close_running?: boolean;
        bell_sound?: boolean;
        osc52_clipboard?: boolean;
        preview_on_cat?: boolean;
        notify_on_request?: boolean;
        notify_on_finish?: boolean;
        notify_finish_seconds?: number;
      };
    };
    const a = cfg?.appearance;
    const b = cfg?.behavior;
    saved.load({
      cursorStyle: a?.cursor_style ?? DEFAULTS.cursorStyle,
      cursorBlink: a?.cursor_blink ?? DEFAULTS.cursorBlink,
      boldInBright: a?.bold_in_bright ?? DEFAULTS.boldInBright,
      scrollbackLines: b?.scrollback_lines ?? DEFAULTS.scrollbackLines,
      confirmCloseRunning: b?.confirm_close_running ?? DEFAULTS.confirmCloseRunning,
      bellSound: b?.bell_sound ?? DEFAULTS.bellSound,
      osc52Clipboard: b?.osc52_clipboard ?? DEFAULTS.osc52Clipboard,
      previewOnCat: b?.preview_on_cat ?? DEFAULTS.previewOnCat,
      notifyOnRequest: b?.notify_on_request ?? DEFAULTS.notifyOnRequest,
      notifyOnFinish: b?.notify_on_finish ?? DEFAULTS.notifyOnFinish,
      notifyFinishSeconds: b?.notify_finish_seconds ?? DEFAULTS.notifyFinishSeconds,
    });
  } catch {
    // Keep defaults if config isn't available yet
  }
}

/** Update one or more terminal settings: applied at once, put back if saving fails. */
export function updateTerminalConfig(patch: Partial<TerminalConfig>): Promise<void> {
  return saved.update({ ...get(terminalConfig), ...patch });
}
