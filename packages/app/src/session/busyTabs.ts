import { listPanes, type PaneNode } from "../terminal/paneTree.js";

/**
 * How many tabs have a program running in one of their panes. A check that fails counts as idle,
 * the same call closing a tab makes: an unknown state must not nag.
 */
export async function countBusyTabs(
  tabs: { panes: PaneNode }[],
  isBusy: (sessionId: string) => Promise<boolean>,
): Promise<number> {
  const safe = (id: string) => isBusy(id).catch(() => false);
  const busy = await Promise.all(
    tabs.map(async (t) => (await Promise.all(listPanes(t.panes).map((p) => safe(p.sessionId)))).some(Boolean)),
  );
  return busy.filter(Boolean).length;
}
