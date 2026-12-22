<script lang="ts">
  import { onMount } from "svelte";
  import { getVersion } from "@tauri-apps/api/app";
  import { openUrl } from "@tauri-apps/plugin-opener";
  import Logo from "../brand/Logo.svelte";
  import UpdateSection from "./UpdateSection.svelte";
  import { ISSUES_URL, REPO_URL } from "./links.js";

  let version = $state("");

  onMount(async () => {
    try { version = await getVersion(); } catch { /* shown without a version */ }
  });

  // The webview would navigate away from the app; hand the link to the system browser instead.
  function open(e: MouseEvent, url: string) {
    e.preventDefault();
    openUrl(url).catch(console.error);
  }
</script>

<div class="about">
  <header>
    <h3><Logo /></h3>
    <p class="sub">A light terminal for Windows and macOS{#if version}{" "}· v{version}{/if}</p>
  </header>

  <p class="body">
    EmberTerm opens fast, gives every tab its own shell, and puts everything back the way you left it:
    tabs, splits, folders and your last commands. No account, no telemetry.
  </p>

  <section class="section">
    <h4>Updates</h4>
    <UpdateSection />
  </section>

  <section class="section">
    <h4>Links</h4>
    <ul class="links">
      <li><a href={REPO_URL} onclick={(e) => open(e, REPO_URL)}>Source code on GitHub</a></li>
      <li><a href={ISSUES_URL} onclick={(e) => open(e, ISSUES_URL)}>Report a problem or request a feature</a></li>
    </ul>
  </section>

  <section class="section">
    <h4>Credits</h4>
    <p class="body">
      Built with Tauri, Svelte, xterm.js and portable-pty. Released under the MIT license.
    </p>
  </section>
</div>

<style>
  .about { display: flex; flex-direction: column; gap: 20px; max-width: 560px; padding-top: 16px; }

  h3 { margin: 0; }
  .sub { margin: 10px 0 0; font-size: 13px; color: var(--fg-muted); }

  .section { display: flex; flex-direction: column; gap: 8px; }

  h4 {
    margin: 0;
    font-size: 13px;
    font-weight: 600;
    color: var(--fg-muted);
  }

  .body { margin: 0; font-size: 13px; line-height: 1.6; color: var(--fg); }

  .links { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 6px; }

  a { color: var(--accent); text-decoration: none; font-size: 13px; }
  a:hover { text-decoration: underline; }
</style>
