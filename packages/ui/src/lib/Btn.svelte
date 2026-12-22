<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    variant?: "primary" | "danger" | "ghost";
    size?: "sm" | "md";
    disabled?: boolean;
    type?: "button" | "submit" | "reset";
    /** Accessible name, for a button whose text alone is ambiguous ("Edit" in a list). */
    label?: string;
    onclick?: (e: MouseEvent) => void;
    onfocus?: (e: FocusEvent) => void;
    children: Snippet;
  }

  let {
    variant = "ghost",
    size = "md",
    disabled = false,
    type = "button",
    label,
    onclick,
    onfocus,
    children,
  }: Props = $props();
</script>

<button
  {type}
  {disabled}
  aria-label={label}
  class="btn btn-{variant} btn-{size}"
  onclick={onclick}
  onfocus={onfocus}
>
  {@render children()}
</button>

<style>
  .btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    border-radius: 4px;
    cursor: pointer;
    font-family: inherit;
    font-size: 13px;
    font-weight: 400;
    line-height: 1;
    white-space: nowrap;
    transition: opacity 0.1s, background 0.1s, color 0.1s, border-color 0.1s;
  }

  .btn:disabled { opacity: 0.5; cursor: not-allowed; }

  /* Sizes */
  .btn-md { padding: 6px 16px; }
  .btn-sm { padding: 3px 10px; font-size: 11px; }

  /* Variants */
  .btn-primary {
    background: var(--accent, #FF6B35);
    border: 1px solid transparent;
    color: var(--accent-fg, white);
    font-weight: 500;
  }

  .btn-primary:hover:not(:disabled) { opacity: 0.88; }

  .btn-ghost {
    background: transparent;
    border: 1px solid var(--border, #30363d);
    color: var(--fg, #e6edf3);
  }

  .btn-ghost:hover:not(:disabled) {
    background: color-mix(in srgb, var(--fg, #e6edf3) 8%, transparent);
  }

  .btn-danger {
    background: color-mix(in srgb, var(--red, #f85149) 12%, transparent);
    border: 1px solid color-mix(in srgb, var(--red, #f85149) 35%, transparent);
    color: var(--red, #f85149);
  }

  .btn-danger:hover:not(:disabled) {
    background: color-mix(in srgb, var(--red, #f85149) 22%, transparent);
  }
</style>
