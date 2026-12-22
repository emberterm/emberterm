import { writable, get } from "svelte/store";
import { configGet, configUpdate } from "../ipc/client.js";
import { savedValue } from "../stores/savedValue.js";

export interface FontConfig {
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
}

/** Defaults mirror `AppearanceConfig::default()` in config.rs. */
const DEFAULTS: FontConfig = {
  fontFamily: '"JetBrains Mono", "Cascadia Code", "Fira Code", monospace',
  fontSize: 13,
  lineHeight: 1.2,
};

export const fontConfig = writable<FontConfig>({ ...DEFAULTS });

const saved = savedValue(fontConfig, (c) =>
  // Keys must be snake_case — serde serializes Rust struct fields without renaming.
  configUpdate({ appearance: { font_family: c.fontFamily, font_size: c.fontSize, line_height: c.lineHeight } }),
);

/** Pull font settings from the persisted config and sync into the store. */
export async function loadFontConfig(): Promise<void> {
  try {
    const cfg = await configGet() as {
      appearance?: { font_family?: string; font_size?: number; line_height?: number };
    };
    const a = cfg?.appearance;
    if (a) {
      saved.load({
        fontFamily: a.font_family ?? DEFAULTS.fontFamily,
        fontSize: a.font_size ?? DEFAULTS.fontSize,
        lineHeight: a.line_height ?? DEFAULTS.lineHeight,
      });
    }
  } catch {
    // Keep defaults if config isn't available yet
  }
}

/** Update one or more font settings: applied at once, put back if saving fails. */
export function updateFontConfig(patch: Partial<FontConfig>): Promise<void> {
  return saved.update({ ...get(fontConfig), ...patch });
}
