<script lang="ts">
  import type { Snippet } from "svelte";
  import Marked from "./Marked.svelte";

  interface Props {
    /** The label gets `<id>-label`, the hint `<id>-hint`. */
    id: string;
    label: string;
    hint?: string;
    badge?: string;
    query?: string;
    /** Set when the control is one labelable element with this row's id: clicking the label uses it. */
    labels?: boolean;
    children?: Snippet;
  }

  let { id, label, hint = "", badge = "", query = "", labels = false, children }: Props = $props();
</script>

<div class="row">
  <div class="text">
    {#if labels}
      <label for={id} id="{id}-label"><Marked text={label} {query} /></label>
    {:else}
      <span id="{id}-label"><Marked text={label} {query} /></span>
    {/if}
    {#if badge}<span class="badge">{badge}</span>{/if}
    {#if hint}<small id="{id}-hint"><Marked text={hint} {query} /></small>{/if}
  </div>
  {@render children?.()}
</div>

<style>
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 10px;
    padding: 11px 0;
    border-bottom: 1px solid var(--border);
    font-size: 13.5px;
    line-height: 1.45;
    color: var(--fg);
  }

  .row:last-child { border-bottom: 0; }

  .text { flex: 1 1 180px; min-width: 0; margin-right: 12px; }

  small { display: block; margin-top: 1px; font-size: 12.5px; color: var(--fg-muted); overflow-wrap: anywhere; }

  .badge {
    margin-left: 8px;
    padding: 0 6px;
    border: 1px solid var(--accent);
    border-radius: 5px;
    font-size: 12px;
  }
</style>
