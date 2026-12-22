<script lang="ts">
  import { openUrl } from "@tauri-apps/plugin-opener";
  import { Btn, Kbd } from "@emberterm/ui";
  import { terminalConfig, updateTerminalConfig, type TerminalConfig } from "../stores/terminalConfigStore.js";
  import { fontConfig, updateFontConfig } from "../theme/fontStore.js";
  import { terminalPadding, updatePadding } from "../theme/paddingStore.js";
  import type { Profile } from "../ipc/client.js";
  import type { Item, SettingId } from "./items.js";
  import type { ProfileSettings } from "./profileSettings.svelte.js";
  import { ISSUES_URL, REPO_URL } from "./links.js";
  import FontPicker from "./FontPicker.svelte";
  import NumberStepper from "./NumberStepper.svelte";
  import Segmented from "./Segmented.svelte";
  import SettingRow from "./SettingRow.svelte";
  import Switch from "./Switch.svelte";
  import ThemeImport from "./ThemeImport.svelte";
  import ThemePicker from "./ThemePicker.svelte";
  import UpdateSection from "./UpdateSection.svelte";

  interface Props {
    item: Item;
    query?: string;
    profiles: ProfileSettings;
    onEditProfile: (profile: Profile) => void;
  }

  let { item, query = "", profiles, onEditProfile }: Props = $props();

  type Flag = { [K in keyof TerminalConfig]: TerminalConfig[K] extends boolean ? K : never }[keyof TerminalConfig];
  const FLAGS: Partial<Record<SettingId, Flag>> = {
    "bold-in-bright": "boldInBright",
    "cursor-blink": "cursorBlink",
    "confirm-close": "confirmCloseRunning",
    "preview-on-cat": "previewOnCat",
    "osc52-clipboard": "osc52Clipboard",
    "notify-on-request": "notifyOnRequest",
    "notify-on-finish": "notifyOnFinish",
    "bell-sound": "bellSound",
  };
  const CURSOR_SHAPES = [
    { value: "block", label: "Block" },
    { value: "bar", label: "Bar" },
    { value: "underline", label: "Underline" },
  ];
  const LINKS: Partial<Record<SettingId, string>> = { "source-code": REPO_URL, "report-issue": ISSUES_URL };

  const id = $derived(`set-${item.id.replace(/[^\w-]+/g, "-")}`);
  const describedBy = $derived(item.hint ? `${id}-hint` : undefined);
  const row = $derived({ id, label: item.label, hint: item.hint, query });
  const flag = $derived(item.kind === "setting" ? FLAGS[item.id] : undefined);
  const link = $derived(item.kind === "setting" ? LINKS[item.id] : undefined);
</script>

{#if item.kind === "shortcut"}
  <SettingRow {...row}><Kbd>{item.keys}</Kbd></SettingRow>
{:else if item.kind === "profile"}
  {@const p = item.profile}
  <SettingRow {...row} badge={p.id === profiles.defaultId ? "Default" : ""}>
    {#if p.id !== profiles.defaultId}<Btn label="Make {p.name} the default" onclick={() => profiles.makeDefault(p.id)}>Make default</Btn>{/if}
    <Btn label="Edit {p.name}" onclick={() => onEditProfile(p)}>Edit</Btn>
  </SettingRow>
{:else if item.kind === "shell"}
  {@const spec = item.spec}
  <SettingRow {...row}>
    <Btn label="Add {spec.name}" disabled={profiles.adding === spec.id} onclick={() => profiles.add(spec)}>Add</Btn>
  </SettingRow>
{:else if flag}
  <SettingRow {...row} labels>
    <Switch {id} {describedBy} checked={$terminalConfig[flag]} onChange={(on) => updateTerminalConfig({ [flag]: on })} />
  </SettingRow>
{:else if link}
  <SettingRow {...row}><Btn label="Open: {item.label}" onclick={() => openUrl(link).catch(console.error)}>Open</Btn></SettingRow>
{:else if item.id === "theme"}
  <ThemePicker {query} />
{:else if item.id === "import-theme"}
  <ThemeImport {...row} />
{:else if item.id === "font-family"}
  <FontPicker {id} label={item.label} {query} />
{:else if item.id === "font-size"}
  <SettingRow {...row} labels>
    <NumberStepper {id} label={item.label} suffix="px" value={$fontConfig.fontSize} min={8} max={48} onChange={(n) => updateFontConfig({ fontSize: n })} />
  </SettingRow>
{:else if item.id === "line-height"}
  <SettingRow {...row} labels>
    <NumberStepper {id} label={item.label} value={$fontConfig.lineHeight} min={1} max={2} step={0.1} decimals={1} onChange={(n) => updateFontConfig({ lineHeight: n })} />
  </SettingRow>
{:else if item.id === "window-padding"}
  <SettingRow {...row} labels>
    <NumberStepper {id} {describedBy} label={item.label} suffix="px" value={$terminalPadding} min={0} max={64} step={2} onChange={updatePadding} />
  </SettingRow>
{:else if item.id === "scrollback"}
  <SettingRow {...row} labels>
    <NumberStepper {id} {describedBy} label={item.label} value={$terminalConfig.scrollbackLines} min={100} max={100000} step={1000} onChange={(n) => updateTerminalConfig({ scrollbackLines: n })} />
  </SettingRow>
{:else if item.id === "notify-finish-seconds"}
  <SettingRow {...row} labels>
    <NumberStepper {id} label={item.label} suffix="s" value={$terminalConfig.notifyFinishSeconds} min={1} max={3600} step={5} onChange={(n) => updateTerminalConfig({ notifyFinishSeconds: n })} />
  </SettingRow>
{:else if item.id === "cursor-shape"}
  <SettingRow {...row}>
    <Segmented {id} value={$terminalConfig.cursorStyle} options={CURSOR_SHAPES} onChange={(shape) => updateTerminalConfig({ cursorStyle: shape })} />
  </SettingRow>
{:else if item.id === "updates"}
  <div class="updates"><UpdateSection /></div>
{/if}

<style>
  .updates { padding: 10px 0; }
</style>
