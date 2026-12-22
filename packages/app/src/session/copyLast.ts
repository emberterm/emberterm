// "Copy last command + output": the open panes, which one has focus, and the copy
// itself (header, mask, clipboard, toast). Extraction and formatting live in terminal/lastOutput.ts.
import { get, writable } from "svelte/store";
import { profileList, sessionBusy } from "../ipc/client.js";
import { activeTab, paneContext, pushToast, toasts } from "../stores/app.js";
import { isPaneBusy } from "../stores/paneBusy.js";
import { findPane, mainPane, type PaneNode } from "../terminal/paneTree.js";
import { capLines, formatCopy, splitCommand, type Capture } from "../terminal/lastOutput.js";
import type { JumpDirection } from "../terminal/promptNav.js";
import { redactSecrets } from "../utils/redact.js";
import { sshHostOf } from "./profiles.js";

export interface PaneCapture {
  capture(busy: boolean): Capture;
  focus(): void;
  /** Scrolls to the previous or next prompt; false when the pane has none. */
  jump(dir: JumpDirection): boolean;
}

const panes = new Map<string, PaneCapture>();
/** The pane the user last typed in. */
export const focusedPane = writable<string | null>(null);

export function registerPaneCapture(sessionId: string, pane: PaneCapture): void {
  panes.set(sessionId, pane);
}

export function forgetPaneCapture(sessionId: string): void {
  panes.delete(sessionId);
  if (get(focusedPane) === sessionId) focusedPane.set(null);
}

/** The pane the user last typed in; a tab with a split has two, and the shortcut must pick the right one. */
export function setFocusedPane(sessionId: string): void {
  focusedPane.set(sessionId);
}

/** The focused pane if it belongs to `tab`, else the tab's main pane, else nothing. */
export function targetSession(tab: { panes: PaneNode } | null, focusedId: string | null): string | null {
  if (!tab) return null;
  return focusedId && findPane(tab.panes, focusedId) ? focusedId : mainPane(tab.panes).sessionId;
}

/** Gives the keyboard back to the terminal that had it, once a window over it closes. */
export function focusCurrentPane(): void {
  panes.get(targetSession(get(activeTab), get(focusedPane)) ?? "")?.focus();
}

export function focusPane(sessionId: string): void {
  panes.get(sessionId)?.focus();
}

const NO_PROMPTS = "No prompts to jump to here";

export function jumpPrompt(dir: JumpDirection): void {
  const pane = panes.get(targetSession(get(activeTab), get(focusedPane)) ?? "");
  // A held key repeats: one message at a time is enough.
  if (pane && !pane.jump(dir) && !get(toasts).some((t) => t.message === NO_PROMPTS)) pushToast(NO_PROMPTS);
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function copiedMessage(a: { mode: Capture["mode"]; outputLines: number; masked: number; raw: boolean }): string {
  const what =
    a.mode === "marks"
      ? `Copied last command + ${plural(a.outputLines, "line")}`
      : `No command marks here: copied the last ${plural(a.outputLines, "line")}`;
  return `${what} · ${a.raw ? "not masked" : `masked ${plural(a.masked, "value")}`}`;
}

/** "Git Bash · <folder>": the context an assistant would otherwise have to ask for. */
async function paneHeader(sessionId: string): Promise<string> {
  const ctx = paneContext(sessionId);
  const host = sshHostOf(ctx?.profileId);
  if (host !== null) return `SSH: ${host}`;
  let name = "Shell";
  try {
    name = (await profileList()).find((p) => p.id === ctx?.profileId)?.name ?? name;
  } catch {
    // the generic name is enough for a header
  }
  return ctx?.cwd ? `${name} · ${ctx.cwd}` : name;
}

export async function copyLastOutput(sessionId: string, opts: { raw: boolean }): Promise<void> {
  const pane = panes.get(sessionId);
  if (!pane) {
    pushToast("Nothing to copy yet");
    return;
  }
  // A failed busy check is not worth refusing the copy: treat the pane as idle.
  const busy = await isPaneBusy(sessionId, sessionBusy).catch(() => false);
  const captured = pane.capture(busy);
  if (captured.lines.length === 0) {
    pushToast("Nothing to copy yet");
    return;
  }
  const { command, output } = splitCommand(captured.lines, captured.command);
  const text = formatCopy(await paneHeader(sessionId), command, capLines(output));
  const { text: copy, count } = opts.raw ? { text, count: 0 } : redactSecrets(text);
  try {
    await navigator.clipboard.writeText(copy);
  } catch (e) {
    pushToast(`Could not copy: ${e}`);
    return;
  }
  pushToast(copiedMessage({ mode: captured.mode, outputLines: output.length, masked: count, raw: opts.raw }));
}

export async function copyFocusedPaneLastOutput(opts: { raw: boolean }): Promise<void> {
  const id = targetSession(get(activeTab), get(focusedPane));
  if (!id) {
    pushToast("Nothing to copy yet");
    return;
  }
  await copyLastOutput(id, opts);
}
