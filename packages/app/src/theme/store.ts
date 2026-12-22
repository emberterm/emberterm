import { writable, derived, get } from "svelte/store";
import { configGet, configUpdate } from "../ipc/client.js";
import { pushToast } from "../stores/app.js";
import { savedValue } from "../stores/savedValue.js";
import { parseThemeConfig, resolveThemeId } from "./themeConfig.js";
import { vscodeToTheme, applyThemeVars, type EmberTheme, type VsCodeTheme } from "./vscode-import.js";

import emberDark from "./themes/ember-dark.json";
import emberLight from "./themes/ember-light.json";
import tokyoNight from "./themes/tokyo-night.json";
import catppuccinMocha from "./themes/catppuccin-mocha.json";
import dracula from "./themes/dracula.json";
import githubDark from "./themes/github-dark.json";
import solarizedDark from "./themes/solarized-dark.json";
import blueprint from "./themes/blueprint.json";
import amberCrt from "./themes/amber-crt.json";
import moss from "./themes/moss.json";
import aubergine from "./themes/aubergine.json";
import newsprint from "./themes/newsprint.json";
import highContrast from "./themes/high-contrast.json";

const BUILT_IN_THEMES: EmberTheme[] = [
  vscodeToTheme(emberDark as VsCodeTheme, "ember-dark"),
  vscodeToTheme(emberLight as VsCodeTheme, "ember-light"),
  vscodeToTheme(tokyoNight as VsCodeTheme, "tokyo-night"),
  vscodeToTheme(catppuccinMocha as VsCodeTheme, "catppuccin-mocha"),
  vscodeToTheme(dracula as VsCodeTheme, "dracula"),
  vscodeToTheme(githubDark as VsCodeTheme, "github-dark"),
  vscodeToTheme(solarizedDark as VsCodeTheme, "solarized-dark"),
  vscodeToTheme(blueprint as VsCodeTheme, "blueprint"),
  vscodeToTheme(amberCrt as VsCodeTheme, "amber-crt"),
  vscodeToTheme(moss as VsCodeTheme, "moss"),
  vscodeToTheme(aubergine as VsCodeTheme, "aubergine"),
  vscodeToTheme(newsprint as VsCodeTheme, "newsprint"),
  vscodeToTheme(highContrast as VsCodeTheme, "high-contrast"),
];

export const builtInThemes = BUILT_IN_THEMES;

export const activeThemeId = writable<string>("ember-dark");
export const customThemes = writable<EmberTheme[]>([]);

export const allThemes = derived(customThemes, ($custom) => [
  ...BUILT_IN_THEMES,
  ...$custom,
]);

export const activeTheme = derived(
  [activeThemeId, allThemes],
  ([$id, $all]) => $all.find((t) => t.id === $id) ?? BUILT_IN_THEMES[0],
);

// Whenever the active theme changes, apply its CSS vars to :root.
activeTheme.subscribe((theme) => {
  applyThemeVars(theme);
});

const DEFAULT_THEME_ID = "ember-dark";

// Imported themes are saved as the original JSON text and re-imported at startup.
const customSources = new Map<string, string>();

const savedTheme = savedValue(activeThemeId, (id) => configUpdate({ appearance: { theme: id } }));

/** Applied at once, put back if saving fails. */
export function setTheme(id: string): Promise<void> {
  return savedTheme.update(id);
}

function parseCustomTheme(json: string): EmberTheme | null {
  try {
    return vscodeToTheme(JSON.parse(json) as VsCodeTheme);
  } catch {
    return null;
  }
}

function addCustomTheme(theme: EmberTheme, json: string) {
  customThemes.update((ts) => (ts.some((t) => t.id === theme.id) ? ts.map((t) => (t.id === theme.id ? theme : t)) : [...ts, theme]));
  customSources.set(theme.id, json);
}

/** Adds a VS Code theme and switches to it. A theme that could not be saved is not added. */
export async function importTheme(json: string): Promise<"imported" | "invalid" | "not-saved"> {
  const theme = parseCustomTheme(json);
  if (!theme) return "invalid";
  try {
    await configUpdate({ appearance: { custom_themes: [...new Map(customSources).set(theme.id, json).values()] } });
  } catch (e) {
    pushToast(`Couldn't save the theme: ${e}`);
    return "not-saved";
  }
  addCustomTheme(theme, json);
  await setTheme(theme.id);
  return "imported";
}

/** Restores the imported themes and the selected theme from config.toml (call once at startup). */
export async function loadThemeConfig(): Promise<void> {
  try {
    const { themeId, customJson } = parseThemeConfig(await configGet());
    for (const json of customJson) {
      const theme = parseCustomTheme(json);
      if (theme) addCustomTheme(theme, json);
    }
    const ids = get(allThemes).map((t) => t.id);
    savedTheme.load(resolveThemeId(themeId, ids, DEFAULT_THEME_ID));
  } catch {
    // keep the default theme
  }
}
