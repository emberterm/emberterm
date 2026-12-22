<script lang="ts">
  import { Btn } from "@emberterm/ui";
  import { importTheme } from "../theme/store.js";
  import SettingRow from "./SettingRow.svelte";

  interface Props {
    id: string;
    label: string;
    hint?: string;
    query?: string;
  }

  let { id, label, hint, query }: Props = $props();

  let open = $state(false);
  let json = $state("");
  let invalid = $state(false);
  let saving = $state(false);

  async function add() {
    saving = true;
    const result = await importTheme(json);
    saving = false;
    invalid = result === "invalid";
    // "not-saved" keeps the text, so it can be tried again; the store has said why.
    if (result === "imported") { json = ""; open = false; }
  }
</script>

<SettingRow {id} {label} {hint} {query}>
  <Btn onclick={() => { open = !open; invalid = false; }}>{open ? "Cancel" : "Import VS Code theme…"}</Btn>
  {#if open}
    <div class="import">
      <textarea bind:value={json} rows="6" aria-label="VS Code theme JSON" placeholder="Paste VS Code theme JSON here…" spellcheck={false}></textarea>
      {#if invalid}<p role="alert">Invalid VS Code theme JSON.</p>{/if}
      <Btn variant="primary" onclick={add} disabled={!json.trim() || saving}>Import</Btn>
    </div>
  {/if}
</SettingRow>

<style>
  .import { flex: 1 0 100%; display: flex; flex-direction: column; align-items: flex-start; gap: 8px; }
  textarea { width: 100%; box-sizing: border-box; padding: 8px 10px; border: 1px solid var(--border); border-radius: 7px; background: var(--bg); color: var(--fg); font: 12px/1.5 var(--font-mono, monospace); resize: vertical; }
  p { margin: 0; font-size: 12.5px; color: var(--red); }
</style>
