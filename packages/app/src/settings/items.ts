import type { BuiltinProfileSpec, Profile } from "../ipc/client.js";
import { SHORTCUTS, TERMINAL_SHORTCUTS } from "../utils/shortcuts.js";

/** Everything Settings can show, as data: the pages and the search results are both drawn from it. */
export type Page = "appearance" | "terminal" | "notifications" | "profiles" | "keyboard" | "about";

export const PAGES: { id: Page; label: string; icon: string }[] = [
  { id: "appearance", label: "Appearance", icon: "M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18v18" },
  { id: "terminal", label: "Terminal", icon: "M5 7l5 5-5 5M13 17h6" },
  { id: "notifications", label: "Notifications", icon: "M12 3a6 6 0 0 0-6 6v4l-2 4h16l-2-4V9a6 6 0 0 0-6-6zM10 20a2 2 0 0 0 4 0" },
  { id: "profiles", label: "Profiles", icon: "M4.5 4h15A1.5 1.5 0 0 1 21 5.5v3a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 8.5v-3A1.5 1.5 0 0 1 4.5 4zM4.5 14h15a1.5 1.5 0 0 1 1.5 1.5v3a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5v-3A1.5 1.5 0 0 1 4.5 14z" },
  { id: "keyboard", label: "Keyboard", icon: "M4 6h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2zM6 10h.01M10 10h.01M14 10h.01M18 10h.01M8 14h8" },
  { id: "about", label: "About", icon: "M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18M12 11v5M12 8h.01" },
];

export const pageLabel = (id: Page): string => PAGES.find((p) => p.id === id)?.label ?? "";

export type SettingId =
  | "theme" | "import-theme" | "font-family" | "font-size" | "line-height" | "bold-in-bright" | "cursor-shape" | "cursor-blink"
  | "window-padding" | "confirm-close" | "scrollback" | "preview-on-cat" | "osc52-clipboard"
  | "notify-on-request" | "notify-on-finish" | "notify-finish-seconds" | "bell-sound"
  | "updates" | "source-code" | "report-issue";

interface Base {
  page: Page;
  group: string;
  label: string;
  hint?: string;
  /** Other words people search for. */
  keywords?: string;
}

export type SettingItem = Base & { kind: "setting"; id: SettingId };
export type Item =
  | SettingItem
  | (Base & { kind: "profile"; id: string; profile: Profile })
  | (Base & { kind: "shell"; id: string; spec: BuiltinProfileSpec })
  | (Base & { kind: "shortcut"; id: string; keys: string });

const setting = (page: Page, group: string, id: SettingId, label: string, hint = "", keywords = ""): SettingItem =>
  ({ kind: "setting", page, group, id, label, hint, keywords });

const APPEARANCE: SettingItem[] = [
  setting("appearance", "Theme", "theme", "Theme", "", "color scheme dark light"),
  setting("appearance", "Theme", "import-theme", "Use a VS Code theme", "Paste the theme's JSON to add it to the list", "import color scheme vscode"),
  setting("appearance", "Text", "font-family", "Font", "", "family typeface monospace"),
  setting("appearance", "Text", "font-size", "Size", "", "font text"),
  setting("appearance", "Text", "line-height", "Line height", "", "font text spacing"),
  setting("appearance", "Text", "bold-in-bright", "Bold in bright colors", "Bold text uses the bright version of its color", "ansi draw rendering"),
  setting("appearance", "Cursor", "cursor-shape", "Shape", "", "block bar underline style"),
  setting("appearance", "Cursor", "cursor-blink", "Blink"),
  setting("appearance", "Window", "window-padding", "Padding", "Space between the text and the edge of the terminal", "margin"),
];

const TERMINAL: SettingItem[] = [
  setting("terminal", "Tabs", "confirm-close", "Ask before closing a running program", "", "confirm close process exit quit"),
  setting("terminal", "Tabs", "scrollback", "Scrollback", "Lines kept per pane. Applies to new tabs.", "history buffer"),
  setting("terminal", "Files", "preview-on-cat", "Open Markdown after cat", "Shows the file beside the terminal when you run cat README.md", "preview md"),
  setting("terminal", "Safety", "osc52-clipboard", "Let programs set the clipboard", "Needed by tmux and vim over SSH. A malicious file could replace what you copied.", "osc 52 copy"),
];

const NOTIFICATIONS: SettingItem[] = [
  setting("notifications", "Tell me when", "notify-on-request", "A program asks for me", "For Claude Code, also set preferredNotifChannel to terminal_bell in its settings", "notify attention agent badge desktop"),
  setting("notifications", "Tell me when", "notify-on-finish", "A long command finishes", "Not in cmd.exe, which does not report it", "notify done failed exit badge desktop"),
  setting("notifications", "Tell me when", "notify-finish-seconds", "Long means at least", "", "notify seconds duration threshold command"),
  setting("notifications", "Sound", "bell-sound", "Bell sound", "A short beep when a program rings the terminal bell", "audio alert"),
];

const ABOUT: SettingItem[] = [
  setting("about", "Updates", "updates", "Check for updates", "", "version upgrade release notes install"),
  setting("about", "Links", "source-code", "Source code on GitHub", "", "license credits repository"),
  setting("about", "Links", "report-issue", "Report a problem or request a feature", "", "help bug issue github"),
];

export interface ItemSources {
  /** Theme names, so a theme can be found by its name. */
  themes: string[];
  profiles: Profile[];
  shells: BuiltinProfileSpec[];
}

function profileItems({ profiles, shells }: ItemSources): Item[] {
  const saved = profiles.map((p): Item => ({
    kind: "profile", id: `profile:${p.id}`, page: "profiles", group: "", label: p.name, hint: p.shell, keywords: "shell default environment", profile: p,
  }));
  // A shell that already has a profile is not offered again.
  const used = new Set(profiles.map((p) => p.shell.toLowerCase()));
  const found = shells.filter((s) => !used.has(s.shell.toLowerCase())).map((s): Item => ({
    kind: "shell", id: `shell:${s.id}`, page: "profiles", group: "Found on this computer", label: s.name, hint: s.shell, keywords: "add", spec: s,
  }));
  return [...saved, ...found];
}

function shortcutItems(): Item[] {
  const row = (group: string) => (s: { label: string; keys: string }): Item =>
    ({ kind: "shortcut", id: `shortcut:${s.label}`, page: "keyboard", group, label: s.label, keywords: `${s.keys} shortcut key keymap hotkey`, keys: s.keys });
  return [...SHORTCUTS.map(row("Window")), ...TERMINAL_SHORTCUTS.map(row("In the terminal"))];
}

/** Every item, in the order the pages show them. */
export function buildItems(sources: ItemSources): Item[] {
  const appearance = APPEARANCE.map((i) => (i.id === "theme" ? { ...i, keywords: `${i.keywords} ${sources.themes.join(" ")}` } : i));
  return [...appearance, ...TERMINAL, ...NOTIFICATIONS, ...profileItems(sources), ...shortcutItems(), ...ABOUT];
}

const words = (query: string): string[] => query.toLowerCase().split(/\s+/).filter(Boolean);

/** Whether every word of the search is in the text. */
export function matchesQuery(text: string, query: string): boolean {
  const lower = text.toLowerCase();
  return words(query).every((w) => lower.includes(w));
}

export function searchItems(items: Item[], query: string): Item[] {
  if (!query.trim()) return [];
  return items.filter((i) => matchesQuery([pageLabel(i.page), i.group, i.label, i.hint, i.keywords].join(" "), query));
}

export interface ItemGroup {
  page: Page;
  group: string;
  items: Item[];
}

export function groupItems(items: Item[]): ItemGroup[] {
  const groups: ItemGroup[] = [];
  for (const item of items) {
    const last = groups[groups.length - 1];
    if (last?.page === item.page && last.group === item.group) last.items.push(item);
    else groups.push({ page: item.page, group: item.group, items: [item] });
  }
  return groups;
}

/** Splits a label into matching and other parts, for <mark>. */
export function highlight(text: string, query: string): { text: string; hit: boolean }[] {
  const ws = words(query);
  if (!ws.length) return [{ text, hit: false }];
  const pattern = ws.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  return text.split(new RegExp(`(${pattern})`, "gi")).filter(Boolean)
    .map((part) => ({ text: part, hit: ws.includes(part.toLowerCase()) }));
}
