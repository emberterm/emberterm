<script lang="ts">
  interface Props {
    id: string;
    checked: boolean;
    describedBy?: string;
    onChange: (checked: boolean) => void;
  }

  let { id, checked, describedBy, onChange }: Props = $props();
</script>

<button {id} type="button" role="switch" aria-checked={checked} aria-labelledby="{id}-label" aria-describedby={describedBy} onclick={() => onChange(!checked)}>
  <span class="knob"></span>
</button>

<style>
  button {
    flex: none;
    width: 36px;
    height: 21px;
    padding: 3px;
    border: 0;
    border-radius: 11px;
    background: color-mix(in srgb, var(--fg-muted) 60%, var(--bg-elev));
    cursor: pointer;
    transition: background 0.15s;
  }

  button:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }

  .knob { display: block; width: 15px; height: 15px; border-radius: 50%; background: var(--bg-elev); transition: transform 0.15s; }

  button[aria-checked="true"] { background: var(--accent); }
  button[aria-checked="true"] .knob { background: var(--accent-fg); transform: translateX(15px); }
</style>
