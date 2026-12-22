<script lang="ts">
  interface Props {
    /** The row's id: its label names the group. */
    id: string;
    value: string;
    options: { value: string; label: string }[];
    onChange: (value: string) => void;
  }

  let { id, value, options, onChange }: Props = $props();
</script>

<div class="segmented" role="group" aria-labelledby="{id}-label">
  {#each options as option (option.value)}
    <button type="button" aria-pressed={value === option.value} onclick={() => onChange(option.value)}>{option.label}</button>
  {/each}
</div>

<style>
  .segmented { display: flex; border: 1px solid var(--border); border-radius: 7px; background: var(--bg); overflow: hidden; }

  button { padding: 6px 13px; border: 0; background: transparent; color: var(--fg-muted); font: inherit; font-size: 13px; cursor: pointer; }
  button + button { border-left: 1px solid var(--border); }
  button:hover { color: var(--fg); }
  button:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
  button[aria-pressed="true"] { background: color-mix(in srgb, var(--accent) 18%, transparent); color: var(--fg); font-weight: 600; }
</style>
