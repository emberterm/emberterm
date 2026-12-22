/** Window-level shortcuts: the single source for the key handler and the Keyboard page. */
export type ShortcutAction =
  | "newTab"
  | "closePane"
  | "nextTab"
  | "prevTab"
  | "moveTabLeft"
  | "moveTabRight"
  | "palette"
  | "settings"
  | "splitHorizontal"
  | "splitVertical"
  | "focusLeft"
  | "focusRight"
  | "focusUp"
  | "focusDown"
  | "previewFile"
  | "copyLastOutput"
  | "jumpToAttention"
  | "prevPrompt"
  | "nextPrompt";

export interface KeyInfo {
  key: string;
  code: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

interface Shortcut {
  action: ShortcutAction;
  label: string;
  /** Shown as written; macOS uses Cmd in place of Ctrl. */
  keys: string;
  /** Needs Alt; every other shortcut needs it not pressed. */
  alt?: boolean;
  matches: (e: KeyInfo, mod: boolean) => boolean;
}

// Letters match on `key`; punctuation matches on the physical key (`code`) because Shift
// changes `key` there ("\" becomes "|", "-" becomes "_" on a US layout).
export const SHORTCUTS: Shortcut[] = [
  { action: "newTab", label: "New tab", keys: "Ctrl+Shift+T", matches: (e, m) => m && e.shiftKey && e.key.toLowerCase() === "t" },
  { action: "closePane", label: "Close pane, or the tab with its last pane", keys: "Ctrl+Shift+W", matches: (e, m) => m && e.shiftKey && e.key.toLowerCase() === "w" },
  { action: "nextTab", label: "Next tab", keys: "Ctrl+Tab", matches: (e, m) => m && !e.shiftKey && e.key === "Tab" },
  { action: "prevTab", label: "Previous tab", keys: "Ctrl+Shift+Tab", matches: (e, m) => m && e.shiftKey && e.key === "Tab" },
  { action: "moveTabLeft", label: "Move tab left", keys: "Ctrl+Shift+PageUp", matches: (e, m) => m && e.shiftKey && e.key === "PageUp" },
  { action: "moveTabRight", label: "Move tab right", keys: "Ctrl+Shift+PageDown", matches: (e, m) => m && e.shiftKey && e.key === "PageDown" },
  { action: "splitHorizontal", label: "Split pane (side by side)", keys: "Ctrl+Shift+\\", matches: (e, m) => m && e.shiftKey && e.code === "Backslash" },
  { action: "splitVertical", label: "Split pane (stacked)", keys: "Ctrl+Shift+-", matches: (e, m) => m && e.shiftKey && e.code === "Minus" },
  { action: "focusLeft", label: "Go to the pane on the left", keys: "Ctrl+Alt+Left", alt: true, matches: (e, m) => m && !e.shiftKey && e.key === "ArrowLeft" },
  { action: "focusRight", label: "Go to the pane on the right", keys: "Ctrl+Alt+Right", alt: true, matches: (e, m) => m && !e.shiftKey && e.key === "ArrowRight" },
  { action: "focusUp", label: "Go to the pane above", keys: "Ctrl+Alt+Up", alt: true, matches: (e, m) => m && !e.shiftKey && e.key === "ArrowUp" },
  { action: "focusDown", label: "Go to the pane below", keys: "Ctrl+Alt+Down", alt: true, matches: (e, m) => m && !e.shiftKey && e.key === "ArrowDown" },
  { action: "previewFile", label: "Preview Markdown file", keys: "Ctrl+Shift+M", matches: (e, m) => m && e.shiftKey && e.key.toLowerCase() === "m" },
  { action: "copyLastOutput", label: "Copy last command + output", keys: "Ctrl+Shift+E", matches: (e, m) => m && e.shiftKey && e.key.toLowerCase() === "e" },
  { action: "prevPrompt", label: "Previous command", keys: "Ctrl+Shift+Up", matches: (e, m) => m && e.shiftKey && e.key === "ArrowUp" },
  { action: "nextPrompt", label: "Next command", keys: "Ctrl+Shift+Down", matches: (e, m) => m && e.shiftKey && e.key === "ArrowDown" },
  { action: "jumpToAttention", label: "Go to the pane that needs you", keys: "Ctrl+Shift+A", matches: (e, m) => m && e.shiftKey && e.key.toLowerCase() === "a" },
  { action: "palette", label: "Command palette", keys: "Ctrl+Shift+P", matches: (e, m) => m && e.shiftKey && e.key.toLowerCase() === "p" },
  { action: "settings", label: "Settings", keys: "Ctrl+,", matches: (e, m) => m && !e.shiftKey && e.key === "," },
];

/** Shortcuts handled inside the terminal itself (see terminal/termKeys.ts). */
export const TERMINAL_SHORTCUTS = [
  { label: "Copy", keys: "Ctrl+Shift+C, or Ctrl+C while text is selected" },
  { label: "Paste", keys: "Ctrl+V or Ctrl+Shift+V (also in the right-click menu)" },
  { label: "Find in scrollback", keys: "Ctrl+Shift+F" },
  { label: "New line in a multi-line prompt (AI coding CLIs)", keys: "Shift+Enter" },
];

export function shortcutFor(e: KeyInfo): ShortcutAction | null {
  const mod = e.ctrlKey || e.metaKey;
  return SHORTCUTS.find((s) => e.altKey === !!s.alt && s.matches(e, mod))?.action ?? null;
}

export const isPaneMove = (a: ShortcutAction): boolean => /^focus(Left|Right|Up|Down)$/.test(a);
