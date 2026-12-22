<script lang="ts">
  interface Props {
    /** Without the light facet, for sizes under 32px. */
    flat?: boolean;
  }

  let { flat = false }: Props = $props();
</script>

<!-- A coal with the prompt cut through it. The same shape is in app-icon.svg and docs/logo-*.svg. -->
<svg viewBox="0 0 64 64" aria-hidden="true">
  <path fill="currentColor" fill-rule="evenodd" d="M22 4L46 7L61 28L53 54L27 60L5 43L7 19ZM27.3 15.2L46.6 32L27.3 48.8L20.7 41.2L31.4 32L20.7 22.8Z"/>
  {#if !flat}<path fill="#fff" opacity="0.45" d="M22 4L46 7L61 28L40 20Z"/>{/if}
</svg>

<style>
  svg { display: block; width: 100%; height: 100%; }
</style>
