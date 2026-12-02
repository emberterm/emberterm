import type { Terminal } from "@xterm/xterm";
import { readText } from "@tauri-apps/plugin-clipboard-manager";

export function copySelection(term: Terminal): void {
  if (term.hasSelection()) navigator.clipboard.writeText(term.getSelection()).catch(console.error);
}

// term.paste() applies bracketed-paste mode, like the keyboard path does. The plugin reads the
// clipboard natively: the webview's own clipboard.readText() asks for permission every time.
export function pasteClipboard(term: Terminal): void {
  readText().then((text) => term.paste(text)).catch(console.error);
}
