<script lang="ts">
  import { onMount } from "svelte";
  import { SvelteSet } from "svelte/reactivity";
  import { Btn } from "@emberterm/ui";
  import ConfirmDialog from "../chrome/ConfirmDialog.svelte";
  import { workspaceSave } from "../ipc/client.js";
  import { focusCurrentPane } from "../session/copyLast.js";
  import { pushToast, tabNames, tabs } from "../stores/app.js";
  import { toSnapshot } from "../stores/sessionSnapshot.js";
  import { tabCount } from "../stores/workspaces.js";
  import { listPanes } from "../terminal/paneTree.js";
  import { trapFocus } from "../utils/trapFocus.js";

  interface Props {
    onClose: () => void;
  }

  let { onClose }: Props = $props();

  let name = $state("");
  const skipped = new SvelteSet<string>();
  let saving = $state(false);
  let askReplace = $state(false);
  let error = $state<string | null>(null);
  let input: HTMLInputElement;

  const chosen = $derived($tabs.filter((t) => !skipped.has(t.id)));
  const ready = $derived(name.trim() !== "" && chosen.length > 0 && !saving);

  onMount(() => input.focus());

  function toggle(id: string) {
    if (!skipped.delete(id)) skipped.add(id);
  }

  async function save(replace: boolean) {
    if (!ready) return;
    askReplace = false;
    error = null;
    saving = true;
    const count = chosen.length;
    try {
      if (await workspaceSave(name.trim(), toSnapshot(chosen).tabs, replace)) {
        pushToast(`Saved workspace ${name.trim()} (${tabCount(count)})`);
        onClose();
      } else {
        askReplace = true;
      }
    } catch (e) {
      error = `Could not save the workspace: ${e}`;
    } finally {
      saving = false;
    }
  }

  function cancelReplace() {
    askReplace = false;
    input.focus();
  }

  function onKeydown(e: KeyboardEvent) {
    if (e.key === "Escape") { e.preventDefault(); onClose(); }
  }
</script>

<div use:trapFocus={focusCurrentPane}>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="overlay" onkeydown={onKeydown}>
    <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="sw-title">
      <h2 id="sw-title">Save workspace</h2>
      <form onsubmit={(e) => { e.preventDefault(); void save(false); }}>
        <label class="name" for="workspace-name">Name</label>
        <input id="workspace-name" class="field" bind:this={input} bind:value={name} maxlength="64" autocomplete="off" spellcheck={false} />
        <fieldset>
          <legend>Tabs</legend>
          <ul>
            {#each $tabs as tab (tab.id)}
              {@const panes = listPanes(tab.panes).length}
              <li>
                <label>
                  <input type="checkbox" checked={!skipped.has(tab.id)} onchange={() => toggle(tab.id)} />
                  <span class="title">{$tabNames.get(tab.id)}</span>
                  {#if panes > 1}<small>{panes} panes</small>{/if}
                </label>
              </li>
            {/each}
          </ul>
        </fieldset>
        {#if error}<p class="error" role="alert">{error}</p>{/if}
        <div class="actions">
          <Btn variant="ghost" onclick={onClose}>Cancel</Btn>
          <Btn variant="primary" type="submit" disabled={!ready}>Save workspace</Btn>
        </div>
      </form>
    </div>
  </div>
  {#if askReplace}
    <ConfirmDialog
      title="Replace this workspace?"
      message={`There is already a workspace named ${name.trim()}. Its saved tabs will be replaced.`}
      confirmLabel="Replace"
      onCancel={cancelReplace}
      onConfirm={() => void save(true)}
    />
  {/if}
</div>

<style>
  .overlay {
    position: fixed;
    inset: 0;
    z-index: 900;
    display: grid;
    place-items: center;
    background: rgba(0, 0, 0, 0.45);
  }

  .dialog {
    width: min(420px, calc(100vw - 32px));
    padding: 18px 20px;
    background: var(--bg-elev-2);
    border: 1px solid var(--border);
    border-radius: 10px;
    color: var(--fg);
    font-size: 13px;
    box-shadow: 0 12px 40px rgba(0, 0, 0, 0.4);
  }

  h2 { margin: 0 0 14px; font-size: 14px; font-weight: 600; }
  .name, legend { display: block; margin-bottom: 6px; padding: 0; color: var(--fg-muted); font-size: 12px; }

  .field {
    box-sizing: border-box;
    width: 100%;
    padding: 7px 10px;
    background: var(--bg);
    border: 1px solid var(--border);
    border-radius: 6px;
    color: var(--fg);
    font: inherit;
  }

  .field:focus-visible { outline: 2px solid var(--accent-glow); border-color: var(--accent); }
  fieldset { margin: 14px 0 0; padding: 0; border: 0; min-width: 0; }
  ul { margin: 0; padding: 0; max-height: min(240px, 40vh); overflow-y: auto; list-style: none; }
  li label { display: flex; align-items: center; gap: 8px; padding: 6px 8px; border-radius: 5px; cursor: pointer; }
  li label:hover { background: var(--accent-soft); }
  li input { flex: none; margin: 0; accent-color: var(--accent); }
  .title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  small { flex: none; color: var(--fg-muted); font-size: 11px; }
  .error { margin: 12px 0 0; color: var(--red); }
  .actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px; }
</style>
