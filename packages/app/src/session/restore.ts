import type { SavedPane, SavedTab } from "../stores/sessionSnapshot.js";
import { sessionClose } from "../ipc/client.js";
import { removeOutputSink } from "../terminal/outputSink.js";
import { pushToast, restoreCustomTitle, restoreTabHistory, setTabSplit } from "../stores/app.js";
import { forgetPaneNonce } from "./nonces.js";
import { forgetSshPane } from "./sshPane.js";

export type Started = { ok: true; id: string } | { ok: false; error: unknown };
export interface StartedTab { tab: SavedTab; main: Started; split?: Started }

function settle(p: Promise<string>): Promise<Started> {
  return p.then((id) => ({ ok: true as const, id }), (error: unknown) => ({ ok: false as const, error }));
}

/** Starts both panes of a saved tab at once; a failed pane is reported, not thrown. */
export async function startSavedTab(tab: SavedTab, spawn: (pane: SavedPane) => Promise<string>): Promise<StartedTab> {
  const [main, split] = await Promise.all([settle(spawn(tab.pane)), tab.split ? settle(spawn(tab.split.pane)) : undefined]);
  return { tab, main, split };
}

/**
 * Starts every pane of every saved tab at once: each shell start is a blocking call in the
 * backend (14 ms for Git Bash, 50 ms for pwsh), so one after another kept the splash up for the
 * sum. The result keeps the saved order whatever order the shells came up in.
 */
export function startSavedTabs(tabs: SavedTab[], spawn: (pane: SavedPane) => Promise<string>): Promise<StartedTab[]> {
  return Promise.all(tabs.map((t) => startSavedTab(t, spawn)));
}

/**
 * Adds a saved tab whose shells were started, with its split, custom title and history. `open`
 * adds the tab for the main pane (by its saved profile id); `profileId` resolves a saved profile
 * id the way the spawn did. A split whose main pane failed has no tab to go in, so it is closed.
 */
export function addStartedTab(
  { tab: t, main, split }: StartedTab,
  open: (sessionId: string, profileId?: string) => string,
  profileId: (saved?: string) => string | undefined,
): string | null {
  if (!main.ok) {
    pushToast(`Failed to open tab: ${main.error}`);
    if (split?.ok) {
      sessionClose(split.id).catch(() => {});
      removeOutputSink(split.id);
      forgetPaneNonce(split.id);
      forgetSshPane(split.id);
    }
    return null;
  }
  const id = open(main.id, t.pane.profile_id);
  if (t.custom_title && t.title) restoreCustomTitle(id, t.title);
  if (t.split && split?.ok) {
    setTabSplit(id, split.id, t.split.direction === "vertical" ? "vertical" : "horizontal", profileId(t.split.pane.profile_id));
  } else if (split && !split.ok) pushToast(`Failed to split pane: ${split.error}`);
  // The store must hold the list too, or the next autosave would drop it.
  restoreTabHistory(id, t.pane.history, t.split?.pane.history);
  return id;
}
