import { writable, derived, get } from "svelte/store";
import { appendCommand, shouldRecord } from "../utils/history.js";
import { sshHostOf } from "../session/profiles.js";
import { openPath, goBack, goForward, withSize, type PreviewState } from "../preview/previewState.js";
import { findPane, listPanes, mainPane, neighbourOf, patchPane, removePane, setRatio, splitPane, type Pane, type PaneNode, type SplitDirection } from "../terminal/paneTree.js";
import { tabLabels } from "../utils/tabLabel.js";

export interface Tab {
  id: string;
  panes: PaneNode;
  /** Session id of the pane that has the keyboard while the tab is shown. */
  focusedId: string;
  /** The focused pane's title, unless the user renamed the tab. */
  title: string;
  /** The focused pane's shell. */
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

/** The pane that gives a tab its title, shell and folder. */
export const focusedPane = (tab: Tab): Pane => findPane(tab.panes, tab.focusedId) ?? mainPane(tab.panes);

export const activeCwd = derived(
  activeTab,
  ($tab) => ($tab && focusedPane($tab).cwd) ?? "",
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
  ($tabs) => tabLabels($tabs.map((t) => ({ id: t.id, title: t.title, customTitle: t.customTitle, cwd: focusedPane(t).cwd }))),
);

let tabCounter = 0;

export function addTab(sessionId: string, title: string, shell?: string, profileId?: string): string {
  const id = `tab-${++tabCounter}`;
  tabs.update((ts) => {
    const updated = ts.map((t) => ({ ...t, isActive: false }));
    return [
      ...updated,
      { id, panes: { kind: "pane", sessionId, profileId, title, shell }, focusedId: sessionId, title, shell, customTitle: false, isActive: true, hasUnread: false, isBusy: false },
    ];
  });
  activeTabId.set(id);
  return id;
}

const BUSY_MS = 1500;
const busyTimers = new Map<string, ReturnType<typeof setTimeout>>();

function patchTab(tabId: string, patch: Partial<Pick<Tab, "isBusy" | "hasUnread">>) {
  updateTabs((t) => {
    const differs = (Object.keys(patch) as (keyof typeof patch)[]).some((k) => t[k] !== patch[k]);
    return t.id === tabId && differs ? { ...t, ...patch } : t;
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

/** Applies `fn` to each tab and notifies subscribers only if it returned another tab for one of them. */
function updateTabs(fn: (t: Tab) => Tab) {
  const before = get(tabs);
  const after = before.map(fn);
  if (after.some((t, i) => t !== before[i])) tabs.set(after);
}

/** The tab with these panes and this focus, showing what the focused pane calls itself. */
function withPanes(t: Tab, panes: PaneNode, focusedId = t.focusedId): Tab {
  if (panes === t.panes && focusedId === t.focusedId) return t;
  const next = { ...t, panes, focusedId };
  const pane = focusedPane(next);
  return { ...next, focusedId: pane.sessionId, shell: pane.shell, title: t.customTitle ? t.title : (pane.title ?? t.title) };
}

const updatePane = (sessionId: string, fn: (p: Pane) => Pane) => updateTabs((t) => withPanes(t, patchPane(t.panes, sessionId, fn)));

/** OSC 7 from a pane. A folder on an SSH host is not kept: git and restore would look for it here. */
export function setPaneCwd(sessionId: string, cwd: string) {
  updatePane(sessionId, (p) => (p.cwd === cwd || sshHostOf(p.profileId) !== null ? p : { ...p, cwd }));
}

// Shells re-send the title on every prompt; an unchanged title must not touch the store.
export function setTabTitle(sessionId: string, title: string) {
  updatePane(sessionId, (p) => (p.title === title ? p : { ...p, title }));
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

export type NewPane = Pick<Pane, "sessionId" | "profileId" | "title" | "shell">;

/** Puts a new pane beside or below another one and gives it the focus; false when the other is gone. */
export function addPane(atSessionId: string, direction: SplitDirection, pane: NewPane): boolean {
  if (!tabOf(atSessionId)) return false;
  updateTabs((t) => {
    const panes = splitPane(t.panes, atSessionId, direction, { kind: "pane", ...pane });
    return panes === t.panes ? t : withPanes(t, panes, pane.sessionId);
  });
  return true;
}

/** Puts a restored tab's panes in place, with their history, or the next autosave would drop them. */
export function setTabPanes(tabId: string, panes: PaneNode) {
  updateTabs((t) => (t.id === tabId ? withPanes(t, panes) : t));
}

/** Drops a pane whose session the caller has closed. A tab's only pane goes with `removeTab`. */
export function closePane(sessionId: string) {
  updateTabs((t) => {
    const focusedId = t.focusedId === sessionId ? neighbourOf(t.panes, sessionId)?.sessionId : undefined;
    return withPanes(t, removePane(t.panes, sessionId) ?? t.panes, focusedId);
  });
}

export function setFocusedPane(sessionId: string) {
  updateTabs((t) => (findPane(t.panes, sessionId) ? withPanes(t, t.panes, sessionId) : t));
}

/** Moves the divider of the split at `path` (see `setRatio`). */
export function setPaneRatio(tabId: string, path: string, ratio: number) {
  updateTabs((t) => (t.id === tabId ? withPanes(t, setRatio(t.panes, path, ratio)) : t));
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
  updateTabs((t) => {
    if (t.id !== tabId) return t;
    const preview = fn(t.preview);
    return preview === t.preview ? t : { ...t, preview };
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

/** For a message that a held key would repeat: one at a time is enough. */
export function pushToastOnce(message: string) {
  if (!get(toasts).some((t) => t.message === message)) pushToast(message);
}

export function dismissToast(id: number) {
  toasts.update((ts) => ts.filter((t) => t.id !== id));
}
