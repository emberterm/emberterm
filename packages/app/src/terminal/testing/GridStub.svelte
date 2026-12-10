<script module lang="ts">
  /** Session ids in mount order, and in destroy order: a remount shows up as a destroy. */
  export const gridLog = { mounted: [] as string[], destroyed: [] as string[] };
</script>

<script lang="ts">
  import { onMount } from "svelte";

  interface Props { sessionId: string }

  let { sessionId }: Props = $props();

  onMount(() => {
    const id = sessionId;
    gridLog.mounted.push(id);
    return () => gridLog.destroyed.push(id);
  });
</script>

<div class="grid-stub" data-session={sessionId}></div>
