<script lang="ts">
  import { ratioAt, rectStyle, type PlacedDivider } from "./paneLayout.js";

  interface Props {
    divider: PlacedDivider;
    /** The element that holds all panes of the tab. */
    container?: HTMLElement;
    onRatio: (ratio: number) => void;
  }

  let { divider, container, onRatio }: Props = $props();

  let dragging = $state(false);
  const sideBySide = $derived(divider.direction === "horizontal");

  function onMousedown(e: MouseEvent) {
    e.preventDefault();
    dragging = true;
    const move = (m: MouseEvent) => {
      if (container) onRatio(ratioAt(divider, container.getBoundingClientRect(), m.clientX, m.clientY));
    };
    const up = () => {
      dragging = false;
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  }

  function onKeydown(e: KeyboardEvent) {
    const back = e.key === "ArrowLeft" || e.key === "ArrowUp";
    if (!back && e.key !== "ArrowRight" && e.key !== "ArrowDown") return;
    e.preventDefault();
    onRatio(divider.ratio + (back ? -0.05 : 0.05));
  }
</script>

<!-- ARIA 1.1: role="separator" with tabindex+aria-valuenow is the interactive splitter pattern. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div
  class="divider"
  class:dragging
  class:side-by-side={sideBySide}
  style={rectStyle(divider.rect)}
  role="separator"
  aria-orientation={sideBySide ? "vertical" : "horizontal"}
  aria-valuenow={Math.round(divider.ratio * 100)}
  aria-valuemin={10}
  aria-valuemax={90}
  aria-label={sideBySide ? "Resize panes horizontally" : "Resize panes vertically"}
  tabindex="0"
  onmousedown={onMousedown}
  onkeydown={onKeydown}
>
  <div class="track"></div>
</div>

<style>
  .divider {
    position: absolute;
    z-index: 5;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: row-resize;
  }

  .track {
    width: 100%;
    height: 1px;
    background: var(--border);
    border-radius: 2px;
    transition: background 0.15s;
  }

  .side-by-side { cursor: col-resize; }
  .side-by-side .track { width: 1px; height: 100%; }
  .divider:hover .track, .dragging .track { background: var(--accent); }
</style>
