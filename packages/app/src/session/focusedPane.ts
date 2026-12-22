// What the shortcuts do to the focused pane of the active tab: split it, or move the focus from it.
import { get } from "svelte/store";
import { sessionClose } from "../ipc/client.js";
import { activeTab, addPane, focusedPane, pushToastOnce, setFocusedPane, pushToast, type NewPane } from "../stores/app.js";
import { removeOutputSink } from "../terminal/outputSink.js";
import { fitsSplit, paneTowards, type PaneDirection } from "../terminal/paneLayout.js";
import type { SplitDirection } from "../terminal/paneTree.js";
import { paneSize } from "./copyLast.js";
import { spawnPane } from "./spawnPane.js";

/** What a pane shows before its shell says more: its profile's name and shell. */
export type PaneLabel = Omit<NewPane, "sessionId">;

let splitting = false;

/**
 * Halves the focused pane. The new one runs the same shell in the same folder, or `profileId`.
 * One at a time: the size of a pane that is about to be halved says nothing about the next split.
 */
export async function splitFocusedPane(
  direction: SplitDirection,
  describe: (profileId?: string) => PaneLabel,
  profileId?: string,
): Promise<void> {
  const tab = get(activeTab);
  if (!tab || splitting) return;
  const from = focusedPane(tab);
  const size = paneSize(from.sessionId);
  if (!size) return; // not on screen yet
  if (!fitsSplit(size, direction)) {
    pushToastOnce("This pane is too small to split");
    return;
  }
  splitting = true;
  try {
    const label = describe(profileId ?? from.profileId);
    // Another shell may write the same folder another way (/d/x, /mnt/d/x), so it starts in its own.
    const sessionId = await spawnPane(label.profileId, label.profileId === from.profileId ? from.cwd : undefined);
    if (!addPane(from.sessionId, direction, { ...label, sessionId })) {
      removeOutputSink(sessionId);
      await sessionClose(sessionId).catch(() => {});
    }
  } catch (e) {
    pushToast(`Failed to split pane: ${e}`);
  } finally {
    splitting = false;
  }
}

/** Nothing happens at the edge of the tab. */
export function movePaneFocus(direction: PaneDirection): void {
  const tab = get(activeTab);
  const next = tab && paneTowards(tab.panes, tab.focusedId, direction);
  if (next) setFocusedPane(next);
}
