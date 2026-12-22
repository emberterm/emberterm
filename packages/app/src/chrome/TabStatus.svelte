<script lang="ts">
  import { attention } from "../stores/attention.js";
  import type { Tab } from "../stores/app.js";
  import { listPanes } from "../terminal/paneTree.js";

  interface Props {
    tab: Tab;
  }

  let { tab }: Props = $props();

  const asks = $derived(listPanes(tab.panes).some((p) => $attention.get(p.sessionId)?.seen === false));
</script>

<!-- Background tabs only, the most important first: a pane asks for you, output is flowing (green pulse),
     output went quiet but has not been looked at yet (blue). -->
{#if !tab.isActive}
  {#if asks}
    <span class="needs">
      <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a6 6 0 0 0-6 6v5l-2 4h16l-2-4V8a6 6 0 0 0-6-6zM9 19a3 3 0 0 0 6 0z"/></svg>
      needs you
    </span>
  {:else if tab.isBusy}
    <span class="dot busy-dot" aria-hidden="true"></span>
  {:else if tab.hasUnread}
    <span class="dot unread-dot" aria-hidden="true"></span>
  {/if}
{/if}

<style>
  .needs {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 1px 7px;
    border: 1px solid var(--yellow);
    border-radius: 9px;
    background: color-mix(in srgb, var(--yellow) 16%, transparent);
    color: var(--fg);
    font-size: 11px;
    flex-shrink: 0;
  }

  .needs svg { color: var(--yellow); }

  .dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    flex-shrink: 0;
  }

  .unread-dot {
    background: var(--blue, #58a6ff);
  }

  .busy-dot {
    background: var(--green, #7ee787);
    animation: busy-pulse 1.4s ease-in-out infinite;
  }

  @keyframes busy-pulse {
    0%, 100% { opacity: 1; transform: scale(1); }
    50% { opacity: 0.5; transform: scale(0.8); }
  }
</style>
