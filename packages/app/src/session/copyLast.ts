// "Copy last command + output": the open panes and the copy
// itself (header, mask, clipboard, toast). Extraction and formatting live in terminal/lastOutput.ts.
import { get } from "svelte/store";
import { profileList, sessionBusy } from "../ipc/client.js";
import { activeTab, focusedPane, paneContext, pushToast, pushToastOnce } from "../stores/app.js";
import { isPaneBusy } from "../stores/paneBusy.js";
import type { PaneSize } from "../terminal/paneLayout.js";
import { capLines, formatCopy, splitCommand, type Capture } from "../terminal/lastOutput.js";
import type { JumpDirection } from "../terminal/promptNav.js";
import { redactSecrets } from "../utils/redact.js";
import { sshHostOf } from "./profiles.js";

export interface PaneCapture {
  capture(busy: boolean): Capture;
  focus(): void;
  /** Null while it is not on screen. */
  size(): PaneSize | null;
  /** Scrolls to the previous or next prompt; false when the pane has none. */
  jump(dir: JumpDirection): boolean;
}

const panes = new Map<string, PaneCapture>();

export function registerPaneCapture(sessionId: string, pane: PaneCapture): void {
  panes.set(sessionId, pane);
}

export function forgetPaneCapture(sessionId: string): void {
  panes.delete(sessionId);
}

/** The focused pane of the active tab. */
export function focusedSession(): string | null {
  const tab = get(activeTab);
  return tab && focusedPane(tab).sessionId;
}

export function paneSize(sessionId: string): PaneSize | null {
  return panes.get(sessionId)?.size() ?? null;
}

/** Gives the keyboard back to the terminal that had it, once a window over it closes. */
export function focusCurrentPane(): void {
  panes.get(focusedSession() ?? "")?.focus();
}

export function focusPane(sessionId: string): void {
  panes.get(sessionId)?.focus();
}

export function jumpPrompt(dir: JumpDirection): void {
  const pane = panes.get(focusedSession() ?? "");
  if (pane && !pane.jump(dir)) pushToastOnce("No prompts to jump to here");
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
  const id = focusedSession();
  if (!id) {
    pushToast("Nothing to copy yet");
    return;
  }
  await copyLastOutput(id, opts);
}
