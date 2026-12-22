<script lang="ts">
  import { onMount } from "svelte";
  import { fontConfig, updateFontConfig } from "../theme/fontStore.js";
  import { fontList } from "../ipc/client.js";
  import { primaryFamily, stackFor, pickableFamilies, type InstalledFont } from "../utils/fontFamily.js";
  import SettingRow from "./SettingRow.svelte";

  interface Props {
    id: string;
    label: string;
    query?: string;
  }

  let { id, label, query }: Props = $props();

  // Installed fonts come from the OS via Rust. `null` = still loading, `[]` + loadFailed = fall back to typing.
  let installed = $state<InstalledFont[] | null>(null);
  let loadFailed = $state(false);

  const current = $derived(primaryFamily($fontConfig.fontFamily));
  const options = $derived(pickableFamilies(installed ?? [], current));
  const currentInstalled = $derived((installed ?? []).some((f) => f.name === current));

  onMount(async () => {
    try {
      installed = await fontList();
    } catch {
      loadFailed = true;
    }
  });

  function pickFamily(e: Event) {
    updateFontConfig({ fontFamily: stackFor((e.currentTarget as HTMLSelectElement).value) });
  }

  function typeFamily(e: Event) {
    updateFontConfig({ fontFamily: (e.currentTarget as HTMLInputElement).value });
  }
</script>

<div class="preview" style:font-family={$fontConfig.fontFamily} style:font-size="{$fontConfig.fontSize}px" style:line-height={$fontConfig.lineHeight} aria-hidden="true">
  <div><span class="path">~/code/emberterm</span> <span class="branch">(main)</span> $ cargo test</div>
  <div>0O 1lI| {"{}"} [] () =&gt; != === …</div>
</div>

<SettingRow {id} {label} {query} labels hint={loadFailed ? "Couldn't list installed fonts; type a font name instead." : ""}>
  {#if loadFailed}
    <input {id} type="text" class="field" value={$fontConfig.fontFamily} oninput={typeFamily} placeholder="JetBrains Mono, monospace" spellcheck={false} />
  {:else}
    <select {id} class="field" value={current} onchange={pickFamily} disabled={installed === null}>
      {#if installed === null}
        <option value={current}>Loading fonts…</option>
      {:else}
        {#if !currentInstalled}
          <option value={current}>{current || "Default"} (not installed)</option>
        {/if}
        {#each options as f (f.name)}
          <option value={f.name} style:font-family={`"${f.name}", monospace`}>{f.name}</option>
        {/each}
      {/if}
    </select>
  {/if}
</SettingRow>

<style>
  .field { width: 240px; box-sizing: border-box; padding: 6px 10px; border: 1px solid var(--border); border-radius: 7px; background: var(--bg); color: var(--fg); font: inherit; font-size: 13px; }
  .field:disabled { opacity: 0.6; }
  .field option { background: var(--bg-elev-2); color: var(--fg); }

  .preview { margin: 8px 0 2px; padding: 9px 13px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); color: var(--fg); white-space: pre; overflow: hidden; }
  .path { color: var(--green); }
  .branch { color: var(--blue); }
</style>
