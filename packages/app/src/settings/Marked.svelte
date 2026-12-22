<script lang="ts">
  import { highlight } from "./items.js";

  interface Props {
    text: string;
    /** The search, whose matches are marked. */
    query?: string;
  }

  let { text, query = "" }: Props = $props();
</script>

{#each highlight(text, query) as part}{#if part.hit}<mark>{part.text}</mark>{:else}{part.text}{/if}{/each}

<style>
  mark { background: color-mix(in srgb, var(--accent) 32%, transparent); color: inherit; border-radius: 2px; }
</style>
