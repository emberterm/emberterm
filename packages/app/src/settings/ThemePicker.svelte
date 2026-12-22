<script lang="ts">
  import { activeThemeId, allThemes, setTheme } from "../theme/store.js";
  import type { EmberTheme } from "../theme/vscode-import.js";
  import { matchesQuery } from "./items.js";
  import Marked from "./Marked.svelte";

  interface Props {
    query?: string;
  }

  let { query = "" }: Props = $props();

  const FEW = 4;
  let showAll = $state(false);

  /** The first few, and always the one in use. */
  function firstFew(themes: EmberTheme[], activeId: string): EmberTheme[] {
    const few = themes.slice(0, FEW);
    const active = themes.find((t) => t.id === activeId);
    return !active || few.includes(active) ? few : [...few.slice(0, -1), active];
  }

  // A search for a theme's name shows that theme, not the usual few.
  const named = $derived(query.trim() ? $allThemes.filter((t) => matchesQuery(t.name, query)) : []);
  const shown = $derived(named.length ? named : showAll ? $allThemes : firstFew($allThemes, $activeThemeId));
</script>

<div class="themes">
  <!-- No key: an imported theme can carry the name, and so the id, of a built-in one. -->
  {#each shown as theme}
    {@const active = $activeThemeId === theme.id}
    <button type="button" class="card" aria-pressed={active} onclick={() => setTheme(theme.id)}>
      <span class="sample" aria-hidden="true" style:background={theme.xterm.background} style:color={theme.xterm.foreground}>
        <span><span style:color={theme.xterm.green}>~/code</span> <span style:color={theme.xterm.blue}>main</span></span>
        <span>$ cargo test</span>
      </span>
      <span class="name"><span class="label"><Marked text={theme.name} {query} /></span>{#if active}<span class="check" aria-hidden="true">✓</span>{/if}</span>
    </button>
  {/each}
</div>
{#if !named.length && $allThemes.length > FEW}
  <button type="button" class="more" aria-expanded={showAll} onclick={() => (showAll = !showAll)}>{showAll ? "Show fewer themes" : `Show all ${$allThemes.length} themes`}</button>
{/if}

<style>
  .themes { display: grid; grid-template-columns: repeat(auto-fill, minmax(130px, 1fr)); gap: 11px; margin: 10px 0 4px; }

  .card { display: flex; flex-direction: column; padding: 0; border: 1px solid var(--border); border-radius: 8px; background: transparent; color: var(--fg); font: inherit; text-align: left; overflow: hidden; cursor: pointer; }
  .card:hover { border-color: var(--fg-muted); }
  .card[aria-pressed="true"] { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent); font-weight: 600; }

  .sample { display: flex; flex-direction: column; padding: 8px 10px; font: 12px/1.5 var(--font-mono, monospace); white-space: nowrap; overflow: hidden; }
  .name { display: flex; justify-content: space-between; gap: 6px; padding: 5px 10px; border-top: 1px solid var(--border); font-size: 12.5px; }
  .label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .check { color: var(--accent); }

  .more { margin: 6px 0 4px; padding: 2px 0; border: 0; background: transparent; color: var(--fg); font: inherit; font-size: 13px; text-decoration: underline; text-decoration-color: var(--accent); text-underline-offset: 3px; cursor: pointer; }
</style>
