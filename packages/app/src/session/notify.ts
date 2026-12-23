// Decides what happens when a pane wants the user: nothing in the pane they are in, a ring or a tab
// badge otherwise, and a desktop notification as well while the window is in the background.
import { get } from "svelte/store";
import { notificationShow, sessionBusy } from "../ipc/client.js";
import { activateTab, activeTab, paneContext, pushToast, tabNames, tabs } from "../stores/app.js";
import { clearAttention, keepAttention, latestAttention, markSeen, raiseAttention } from "../stores/attention.js";
import { onCommandDone } from "../stores/commandDone.js";
import { paneAsksHeard, reportPaneAsks } from "../stores/paneAsks.js";
import { isPaneBusy } from "../stores/paneBusy.js";
import { terminalConfig } from "../stores/terminalConfigStore.js";
import { cleanNotifyText, finishedText } from "../utils/notifyText.js";
import { listPanes } from "../terminal/paneTree.js";
import { focusPane, focusedSession } from "./copyLast.js";

const DESKTOP_GAP_MS = 5000;
const BELL_CHECK_GAP_MS = 1000;

const lastDesktop = new Map<string, number>();
const lastBellCheck = new Map<string, number>();

/** True when `gapMs` has passed since the last time it was true for this pane. */
function due(last: Map<string, number>, sessionId: string, gapMs: number): boolean {
  const now = performance.now();
  if (now - (last.get(sessionId) ?? -Infinity) < gapMs) return false;
  last.set(sessionId, now);
  return true;
}

/** The pane the user is in: the focused one of the shown tab, while the window is in front. */
function paneInUse(): string | null {
  return document.hasFocus() ? focusedSession() : null;
}

function notifyPane(sessionId: string, text: string) {
  const ctx = paneContext(sessionId);
  if (!ctx || sessionId === paneInUse()) return;
  raiseAttention(sessionId, document.hasFocus() && ctx.tabId === get(activeTab)?.id);
  if (document.hasFocus() || !due(lastDesktop, sessionId, DESKTOP_GAP_MS)) return;
  const name = cleanNotifyText(get(tabNames).get(ctx.tabId) ?? "");
  notificationShow(sessionId, `EmberTerm · ${name}`, text).catch((e) => console.error("notification failed", e));
}

/** A program sent OSC 9 or OSC 777 with this (already cleaned) text. */
export function programAsks(sessionId: string, text: string) {
  if (!get(terminalConfig).notifyOnRequest) return;
  reportPaneAsks(sessionId, text);
  notifyPane(sessionId, text);
}

/** The bell counts only while a command runs: at the prompt it is the shell's own Tab-completion beep. */
export async function bellRang(sessionId: string): Promise<void> {
  if (!get(terminalConfig).notifyOnRequest || (sessionId === paneInUse() && !paneAsksHeard())) return;
  // For cmd and pwsh the check walks the process tree, and a program can ring without end.
  if (!due(lastBellCheck, sessionId, BELL_CHECK_GAP_MS)) return;
  if (!(await isPaneBusy(sessionId, sessionBusy).catch(() => false))) return;
  reportPaneAsks(sessionId, "Needs your attention");
  notifyPane(sessionId, "Needs your attention");
}

/** Shows the pane and gives it the keyboard; false when it is gone. */
export function showPane(sessionId: string): boolean {
  const ctx = paneContext(sessionId);
  if (!ctx) return false;
  activateTab(ctx.tabId);
  // After the newly shown terminals have taken focus themselves.
  setTimeout(() => focusPane(sessionId));
  return true;
}

export function jumpToAttention() {
  const id = latestAttention();
  if (!id || !showPane(id)) pushToast("No pane needs you");
}

/** Reports long commands and clears marks once the user has looked. Returns the stop function. */
export function followAttention(): () => void {
  let queued = false;
  const settle = () => {
    queued = false;
    const list = get(tabs);
    const open = new Set(list.flatMap((t) => listPanes(t.panes).map((p) => p.sessionId)));
    keepAttention(open);
    for (const last of [lastDesktop, lastBellCheck]) for (const id of last.keys()) if (!open.has(id)) last.delete(id);
    if (!document.hasFocus()) return;
    const shown = get(activeTab);
    if (shown) markSeen(listPanes(shown.panes).map((p) => p.sessionId));
    const current = paneInUse();
    if (current) clearAttention(current);
  };
  // Later, not at once: one action (a new tab, a jump to a pane) changes the stores a few times.
  const look = () => {
    if (queued) return;
    queued = true;
    setTimeout(settle);
  };
  const stops = [
    tabs.subscribe(look),
    activeTab.subscribe(look),
    onCommandDone(({ sessionId, exitCode, durationMs }) => {
      const { notifyOnFinish, notifyFinishSeconds } = get(terminalConfig);
      if (!notifyOnFinish || durationMs === null || durationMs < notifyFinishSeconds * 1000) return;
      notifyPane(sessionId, finishedText(exitCode, durationMs));
    }),
  ];
  window.addEventListener("focus", look);
  return () => {
    stops.forEach((stop) => stop());
    window.removeEventListener("focus", look);
  };
}
