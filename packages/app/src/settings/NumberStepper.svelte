<script lang="ts">
  interface Props {
    /** The row's id: its label names the number, and its hint describes it. */
    id: string;
    /** Used in the names of the buttons. */
    label: string;
    value: number;
    min: number;
    max: number;
    step?: number;
    /** Digits kept after the decimal point (also trims float noise like 1.2000000476). */
    decimals?: number;
    suffix?: string;
    describedBy?: string;
    onChange: (value: number) => void;
  }

  let { id, label, value, min, max, step = 1, decimals = 0, suffix = "", describedBy, onChange }: Props = $props();

  const round = (n: number) => Number(n.toFixed(decimals));
  const clamp = (n: number) => Math.min(max, Math.max(min, n));

  function set(n: number) {
    if (!Number.isFinite(n)) return;
    const next = round(clamp(n));
    if (next !== round(value)) onChange(next);
  }

  function onInput(e: Event) {
    const raw = (e.currentTarget as HTMLInputElement).value;
    // Ignore half-typed values; commit only numbers that are already in range.
    const n = parseFloat(raw);
    if (Number.isFinite(n) && n >= min && n <= max) set(n);
  }

  function onBlur(e: Event) {
    // Snap an out-of-range or empty entry back to the current value.
    (e.currentTarget as HTMLInputElement).value = String(round(value));
  }
</script>

<div class="control">
  <button type="button" aria-label="Decrease {label}" disabled={value <= min} onclick={() => set(value - step)}>−</button>
  <input {id} type="number" {min} {max} {step} value={round(value)} oninput={onInput} onblur={onBlur} aria-describedby={describedBy} />
  {#if suffix}<span class="suffix">{suffix}</span>{/if}
  <button type="button" aria-label="Increase {label}" disabled={value >= max} onclick={() => set(value + step)}>+</button>
</div>

<style>
  .control { display: flex; align-items: stretch; border: 1px solid var(--border); border-radius: 7px; background: var(--bg); overflow: hidden; }

  .control:has(input:focus-visible) { outline: 2px solid var(--accent); outline-offset: 2px; }

  button { width: 32px; border: none; background: transparent; color: var(--fg-muted); font-size: 16px; line-height: 1; cursor: pointer; }
  button:first-child { border-right: 1px solid var(--border); }
  button:last-child { border-left: 1px solid var(--border); }
  button:hover:not(:disabled) { background: color-mix(in srgb, var(--fg) 8%, transparent); color: var(--fg); }
  button:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
  button:disabled { opacity: 0.35; cursor: default; }

  input {
    width: 60px;
    border: none;
    background: transparent;
    color: var(--fg);
    font: inherit;
    font-size: 13px;
    font-variant-numeric: tabular-nums;
    text-align: center;
    padding: 6px 4px;
    outline: none; /* drawn around the whole control */
    appearance: textfield;
    -moz-appearance: textfield;
  }

  input::-webkit-outer-spin-button,
  input::-webkit-inner-spin-button { appearance: none; margin: 0; }

  .suffix { align-self: center; padding-right: 10px; font-size: 13px; color: var(--fg-muted); }
</style>
