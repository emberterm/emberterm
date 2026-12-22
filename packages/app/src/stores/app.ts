import { writable, derived, get } from "svelte/store";
import { appendCommand, shouldRecord } from "../utils/history.js";
import { sshHostOf } from "../session/profiles.js";
import { openPath, goBack, goForward, withSize, type PreviewState } from "../preview/previewState.js";
import { findPane, listPanes, mainPane, patchPane, removePane, setRatio, splitPane, type Pane, type PaneNode, type SplitDirection } from "../terminal/paneTree.js";
import { tabLabels } from "../utils/tabLabel.js";

export interface Tab {
  id: string;
  /** The main pane (the first) gives the tab its title and folder. */
  panes: PaneNode;
  title: string;
  shell?: string;
  /** True once the user renamed the tab; shell titles no longer apply. */
  customTitle: boolean;
  isActive: boolean;
  /** Output arrived while this tab was in the background and has not been viewed yet. */
  hasUnread: boolean;
  /** Output arrived in the last BUSY_MS (background tabs only). */
  isBusy: boolean;
  /** The Markdown preview panel of this tab; not saved with the session. */
  preview?: PreviewState;
}

export const tabs = writable<Tab[]>([]);
export const activeTabId = writable<string | null>(null);

export const activeTab = derived(
  [tabs, activeTabId],
  ([$tabs, $activeTabId]) => $tabs.find((t) => t.id === $activeTabId) ?? null,
);

export const activeCwd = derived(
  activeTab,
  ($tab) => ($tab && mainPane($tab.panes).cwd) ?? "",
);

// Session ids of the active tab's panes as "a|b": a string, so subscribers re-run only when it changes.
export const activePaneIds = derived(
  activeTab,
  ($tab) => ($tab ? listPanes($tab.panes).map((p) => p.sessionId).join("|") : ""),
);

export const activeShell = derived(
  activeTab,
  ($tab) => $tab?.shell ?? "",
);

// The text of each tab in the strip, by tab id.
export const tabNames = derived(
  tabs,
  ($tabs) => tabLabels($tabs.map((t) => ({ id: t.id, title: t.title, customTitle: t.customTitle, cwd: mainPane(t.panes).cwd }))),
);

let tabCounter = 0;

export function addTab(sessionId: string, title: string, shell?: string, profileId?: string): string {
  const id = `tab-${++tabCounter}`;
  tabs.update((ts) => {
    const updated = ts.map((t) => ({ ...t, isActive: false }));
    return [
      ...updated,
      { id, panes: { kind: "pane", sessionId, profileId }, title, shell, customTitle: false, isActive: true, hasUnread: false, isBusy: false },
    ];
  });
  activeTabId.set(id);
  return id;
}

const BUSY_MS = 1500;
const busyTimers = new Map<string, ReturnType<typeof setTimeout>>();

function patchTab(tabId: string, patch: Partial<Pick<Tab, "isBusy" | "hasUnread">>) {
  updateTabsIfChanged((ts) => {
    let changed = false;
    const next = ts.map((t) => {
      if (t.id !== tabId) return t;
      const differs = (Object.keys(patch) as (keyof typeof patch)[]).some((k) => t[k] !== patch[k]);
      if (!differs) return t;
      changed = true;
      return { ...t, ...patch };
    });
    return changed ? next : null;
  });
}

const tabOf = (sessionId: string) => get(tabs).find((t) => findPane(t.panes, sessionId));

/**
 * PTY output reached `sessionId`. For a background tab: show it as busy until the output
 * goes quiet, and (unless it is the shell's startup banner) flag it unread until viewed.
 * A stream of chunks touches the store only on the first one.
 */
export function noteOutput(sessionId: string, countsAsUnread: boolean) {
  const owner = tabOf(sessionId);
  if (!owner || owner.isActive) return;
  patchTab(owner.id, countsAsUnread ? { isBusy: true, hasUnread: true } : { isBusy: true });
  clearTimeout(busyTimers.get(owner.id));
  busyTimers.set(
    owner.id,
    setTimeout(() => {
      busyTimers.delete(owner.id);
      patchTab(owner.id, { isBusy: false });
    }, BUSY_MS),
  );
}

export function removeTab(tabId: string) {
  tabs.update((ts) => {
    const idx = ts.findIndex((t) => t.id === tabId);
    const filtered = ts.filter((t) => t.id !== tabId);
    if (filtered.length === 0) return filtered;
    const nextIdx = Math.min(idx, filtered.length - 1);
    filtered[nextIdx] = { ...filtered[nextIdx], isActive: true };
    activeTabId.set(filtered[nextIdx].id);
    return filtered;
  });
}

export function activateTab(tabId: string) {
  tabs.update((ts) =>
    ts.map((t) => ({ ...t, isActive: t.id === tabId, hasUnread: t.id === tabId ? false : t.hasUnread })),
  );
  activeTabId.set(tabId);
}

/** Applies `fn` to the tab list and notifies subscribers only if it returned a new list. */
function updateTabsIfChanged(fn: (ts: Tab[]) => Tab[] | null) {
  const next = fn(get(tabs));
  if (next) tabs.set(next);
}

/** Applies `fn` to the panes of the tabs it changes; null from `fn` leaves a tab alone. */
function updatePanes(fn: (t: Tab) => PaneNode | null) {
  updateTabsIfChanged((ts) => {
    let changed = false;
    const next = ts.map((t) => {
      const panes = fn(t);
      if (!panes || panes === t.panes) return t;
      changed = true;
      return { ...t, panes };
    });
    return changed ? next : null;
  });
}

const updatePane = (sessionId: string, fn: (p: Pane) => Pane) => updatePanes((t) => patchPane(t.panes, sessionId, fn));

/** OSC 7 from a pane. A folder on an SSH host is not kept: git and restore would look for it here. */
export function setPaneCwd(sessionId: string, cwd: string) {
  updatePane(sessionId, (p) => (p.cwd === cwd || sshHostOf(p.profileId) !== null ? p : { ...p, cwd }));
}

// Shells re-send the title on every prompt; an unchanged title must not touch the store.
export function setTabTitle(sessionId: string, title: string) {
  updateTabsIfChanged((ts) => {
    let changed = false;
    const next = ts.map((t) => {
      if (mainPane(t.panes).sessionId !== sessionId || t.customTitle || t.title === title) return t;
      changed = true;
      return { ...t, title };
    });
    return changed ? next : null;
  });
}

export function renameTab(tabId: string, newTitle: string) {
  const trimmed = newTitle.trim();
  if (!trimmed) return;
  tabs.update((ts) => ts.map((t) => (t.id === tabId ? { ...t, title: trimmed, customTitle: true } : t)));
}

export function restoreCustomTitle(tabId: string, title: string) {
  renameTab(tabId, title);
}

// ── Panes ─────────────────────────────────────────────────────────────────────

/** Splits a tab's main pane; the new session goes beside or below it. */
export function setTabSplit(tabId: string, sessionId: string, direction: SplitDirection, profileId?: string) {
  updatePanes((t) => (t.id === tabId ? splitPane(t.panes, mainPane(t.panes).sessionId, direction, { kind: "pane", sessionId, profileId }) : null));
}

/** Puts a restored tab's panes in place, with their history, or the next autosave would drop them. */
export function setTabPanes(tabId: string, panes: PaneNode) {
  updatePanes((t) => (t.id === tabId ? panes : null));
}

/** Drops a pane whose session the caller has closed. A tab's only pane goes with `removeTab`. */
export function closePane(sessionId: string) {
  updatePanes((t) => removePane(t.panes, sessionId));
}

/** Moves the divider of the split at `path` (see `setRatio`). */
export function setPaneRatio(tabId: string, path: string, ratio: number) {
  updatePanes((t) => (t.id === tabId ? setRatio(t.panes, path, ratio) : null));
}

/** Move a tab to a new position in the tab strip by reordering around a target tab. */
/** Move a tab so it ends up at `toIndex` in the resulting list (clamped to the ends). */
export function moveTab(tabId: string, toIndex: number) {
  tabs.update((ts) => {
    const fromIdx = ts.findIndex((t) => t.id === tabId);
    if (fromIdx < 0) return ts;
    const target = Math.max(0, Math.min(toIndex, ts.length - 1));
    if (target === fromIdx) return ts;
    const result = [...ts];
    const [moved] = result.splice(fromIdx, 1);
    result.splice(target, 0, moved);
    return result;
  });
}

/** A command reported by a pane (OSC 133;E); filtered, capped and de-duplicated. */
export function pushPaneCommand(sessionId: string, cmd: string) {
  if (!shouldRecord(cmd)) return;
  // A repeat of the pane's last command is the only case appendCommand leaves unchanged.
  updatePane(sessionId, (p) => (p.history?.at(-1) === cmd ? p : { ...p, history: appendCommand(p.history ?? [], cmd) }));
}

// ── Markdown preview ──────────────────────────────────────────────────────────

/** Applies `fn` to one tab's preview; nothing is published when it returns the same value. */
function patchPreview(tabId: string, fn: (p?: PreviewState) => PreviewState | undefined) {
  updateTabsIfChanged((ts) => {
    let changed = false;
    const next = ts.map((t) => {
      if (t.id !== tabId) return t;
      const preview = fn(t.preview);
      if (preview === t.preview) return t;
      changed = true;
      return { ...t, preview };
    });
    return changed ? next : null;
  });
}

export const openPreview = (tabId: string, path: string) => patchPreview(tabId, (p) => openPath(p, path));
export const closePreview = (tabId: string) => patchPreview(tabId, () => undefined);
export const previewBack = (tabId: string) => patchPreview(tabId, (p) => (p ? goBack(p) : p));
export const previewForward = (tabId: string) => patchPreview(tabId, (p) => (p ? goForward(p) : p));
export const setPreviewSize = (tabId: string, size: number) =>
  patchPreview(tabId, (p) => (p && p.size !== size ? withSize(p, size) : p));

/** The tab, profile and folder behind a pane's session id; null if unknown. */
export function paneContext(sessionId: string): { tabId: string; profileId?: string; cwd?: string } | null {
  const t = tabOf(sessionId);
  const p = t && findPane(t.panes, sessionId);
  return p ? { tabId: t.id, profileId: p.profileId, cwd: p.cwd } : null;
}

// ── Toasts ────────────────────────────────────────────────────────────────────
export interface Toast {
  id: number;
  message: string;
}

export const toasts = writable<Toast[]>([]);
let toastCounter = 0;

export function pushToast(message: string, ttlMs = 8000): number {
  const id = ++toastCounter;
  toasts.update((ts) => [...ts, { id, message }]);
  setTimeout(() => dismissToast(id), ttlMs);
  return id;
}

export function dismissToast(id: number) {
  toasts.update((ts) => ts.filter((t) => t.id !== id));
}
