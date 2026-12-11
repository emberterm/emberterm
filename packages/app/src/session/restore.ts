import type { SavedPane, SavedTab } from "../stores/sessionSnapshot.js";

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
