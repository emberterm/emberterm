<script lang="ts">
  import Mark from "./Mark.svelte";
</script>

<!-- The mark and the name. The letters are drawn, so they look the same with any installed font. -->
<span class="logo" role="img" aria-label="EmberTerm">
  <span class="mark"><Mark /></span>
  <svg class="name" viewBox="0 -10.5 211 33" fill="none" stroke-width="5" aria-hidden="true">
    <path class="ember" d="M3 11H17V6L13 2H7L3 6V16L7 20H16M26 22.5V2M26 6L30 2H34L38 6V22.5M38 6L42 2H46L50 6V22.5M59 -8V20H69L73 16V6L69 2H59M82 11H96V6L92 2H86L82 6V16L86 20H95M105 22.5V2M105 7L110 2H116"/>
    <path class="term" d="M125 -5V16L129 20H134M119 2H134M141 11H155V6L151 2H145L141 6V16L145 20H154M164 22.5V2M164 7L169 2H175M181 22.5V2M181 6L185 2H189L193 6V22.5M193 6L197 2H201L205 6V22.5"/>
  </svg>
</span>

<style>
  .logo { display: inline-flex; align-items: center; gap: 14px; }
  .mark { width: 52px; height: 52px; flex-shrink: 0; color: var(--accent); }
  .name { height: 34px; }
  .ember { stroke: var(--fg); }
  .term { stroke: var(--fg-muted); }
</style>
