import { get } from "svelte/store";
import { sessionClose } from "../ipc/client.js";
import { closePane, removeTab, tabs } from "../stores/app.js";
import { removeOutputSink } from "../terminal/outputSink.js";
import { findPane, listPanes, mainPane } from "../terminal/paneTree.js";
import { closeWindowWhenEmpty } from "./closeWindow.js";

const tabById = (tabId: string) => get(tabs).find((t) => t.id === tabId);

export function sessionsOf(tabId: string): string[] {
  const tab = tabById(tabId);
  return tab ? listPanes(tab.panes).map((p) => p.sessionId) : [];
}

async function endSession(sessionId: string): Promise<void> {
  await sessionClose(sessionId).catch(() => {});
  removeOutputSink(sessionId);
}

export async function closeTab(tabId: string): Promise<void> {
  for (const id of sessionsOf(tabId)) await endSession(id);
  // Closing a session also reports its exit, which may have removed the tab by now.
  if (!tabById(tabId)) return;
  removeTab(tabId);
  if (get(tabs).length === 0) await closeWindowWhenEmpty().catch(console.error);
}

/** Closes a pane that is not its tab's main pane. */
export async function endPane(sessionId: string): Promise<void> {
  await endSession(sessionId);
  closePane(sessionId);
}

/** A shell ended: its tab goes with the main pane, any other pane goes alone. */
export async function paneExited(sessionId: string): Promise<void> {
  const tab = get(tabs).find((t) => findPane(t.panes, sessionId));
  if (!tab) return;
  await (mainPane(tab.panes).sessionId === sessionId ? closeTab(tab.id) : endPane(sessionId));
}
