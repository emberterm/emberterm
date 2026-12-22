<script lang="ts">
  import Grid from "./Grid.svelte";
  import PaneDivider from "./PaneDivider.svelte";
  import { layoutPanes, rectStyle } from "./paneLayout.js";
  import { previewFromTerminal } from "../session/previewActions.js";
  import type { Tab } from "../stores/app.js";

  interface Props {
    tab: Tab;
    isActive: boolean;
    onPaneExit: (sessionId: string) => void;
    /** Size of the focused pane. */
    onResize?: (cols: number, rows: number) => void;
    onClosePane: (sessionId: string) => void;
    /** A divider moved; `path` is the split it belongs to (see `setRatio`). */
    onRatio: (path: string, ratio: number) => void;
    onPaneCwd: (sessionId: string, cwd: string) => void;
    onPaneCommand: (sessionId: string, cmd: string) => void;
    onPaneTitle: (sessionId: string, title: string) => void;
  }

  let { tab, isActive, onPaneExit, onResize, onClosePane, onRatio, onPaneCwd, onPaneCommand, onPaneTitle }: Props = $props();

  const layout = $derived(layoutPanes(tab.panes));
  const split = $derived(tab.panes.kind === "split");
  let terminalsEl: HTMLDivElement | undefined = $state();
  let paneEl: HTMLDivElement | undefined = $state();
  /** Share of the tab the preview panel takes (kept in memory only). */
  let previewRatio = $state(0.4);
</script>

<div class="tab-pane" class:hidden={!isActive} bind:this={paneEl}>
  <!-- One stable wrapper: the terminals must not remount (and lose their scrollback) when the preview opens or closes. -->
  <div class="terminals" bind:this={terminalsEl}>
    <!-- One flat list, placed by rectangle: nested containers would remount a terminal whenever the tree around it changes. -->
    {#each layout.panes as { pane: { sessionId }, rect } (sessionId)}
      {@const focused = sessionId === tab.focusedId}
      <div class="pane" class:focused={split && focused} style={rectStyle(rect)}>
        <Grid {sessionId} active={isActive} focused={isActive && focused} onExit={() => onPaneExit(sessionId)} onResize={focused ? onResize : undefined}
              onCwd={(c) => onPaneCwd(sessionId, c)} onCommand={(c) => onPaneCommand(sessionId, c)} onTitle={(t) => onPaneTitle(sessionId, t)}
              onPreview={(raw) => previewFromTerminal(sessionId, raw)} />
        {#if split}
          <button class="pane-close" onclick={() => onClosePane(sessionId)} aria-label="Close pane" title="Close pane">✕</button>
        {/if}
      </div>
    {/each}
    {#each layout.dividers as divider (divider.path)}
      <PaneDivider {divider} container={terminalsEl} onRatio={(ratio) => onRatio(divider.path, ratio)} />
    {/each}
  </div>
  {#if tab.preview}
    <!-- Loaded on first use, so the preview code is not part of the startup bundle. -->
    {#await import("../preview/PreviewColumn.svelte") then m}
      <m.default tabId={tab.id} preview={tab.preview} active={isActive} bind:ratio={previewRatio} container={paneEl} />
    {/await}
  {/if}
</div>

<style>
  .tab-pane {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: row;
  }

  .terminals {
    flex: 1;
    min-width: 0;
    min-height: 0;
    position: relative;
    overflow: hidden;
  }

  .pane { position: absolute; overflow: hidden; }

  /* Drawn over the terminal and out of its layout, so moving the focus does not resize the grid. */
  .pane.focused::before {
    content: "";
    position: absolute;
    inset: 0 0 auto;
    height: 2px;
    background: var(--accent);
    pointer-events: none;
    z-index: 4;
  }

  .pane-close {
    position: absolute;
    top: 4px;
    right: 6px;
    z-index: 10;
    background: var(--bg-elev);
    border: 1px solid var(--border);
    border-radius: 4px;
    color: var(--fg-muted);
    font-size: 10px;
    line-height: 1;
    padding: 2px 5px;
    cursor: pointer;
    opacity: 0;
    transition: opacity 0.15s;
  }

  .pane:hover .pane-close { opacity: 1; }

  /* visibility:hidden keeps the element in layout (correct dimensions, no WebGL
     context loss) while hiding it from the user. display:none was causing
     xterm.js's internal ResizeObserver to measure 0-width cells and corrupt
     the TUI layout of running applications (e.g. Claude Code).
     xterm pauses rendering only when its IntersectionObserver says the terminal is off screen, and
     that ignores visibility: moving the pane out of the viewport (a transform, so its layout size
     stays) stops a background tab from redrawing on every frame of output. */
  .tab-pane.hidden { visibility: hidden; pointer-events: none; transform: translateX(-200vw); }
</style>
