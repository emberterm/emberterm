<script lang="ts">
  import { tick } from "svelte";
  import { Btn } from "@emberterm/ui";
  import ConfirmDialog from "../chrome/ConfirmDialog.svelte";
  import { focusCurrentPane } from "../session/copyLast.js";
  import { activeTheme, allThemes } from "../theme/store.js";
  import type { Profile } from "../ipc/client.js";
  import { trapFocus } from "../utils/trapFocus.js";
  import AboutSettings from "./AboutSettings.svelte";
  import ProfileEditor from "./ProfileEditor.svelte";
  import SettingGroups from "./SettingGroups.svelte";
  import { PAGES, buildItems, pageLabel, searchItems, type Page } from "./items.js";
  import { createProfileSettings } from "./profileSettings.svelte.js";

  interface Props {
    open: boolean;
    onClose: () => void;
    /** Called when the user clicks Test in the profile editor. Receives the profile id. */
    onTestProfile?: (profileId: string) => void;
  }

  let { open, onClose, onTestProfile }: Props = $props();

  const profiles = createProfileSettings();

  let page = $state<Page>("appearance");
  let query = $state("");
  /** The profile editor, when it is open; no profile means a new one. */
  let editing = $state<{ profile?: Profile } | null>(null);
  let editor = $state<ReturnType<typeof ProfileEditor>>();
  /** What to do once the user agrees to drop unsaved edits. */
  let pendingLeave = $state<{ go: () => void; focused: Element | null } | null>(null);

  let panelEl = $state<HTMLElement>();
  let searchEl = $state<HTMLInputElement>();

  const items = $derived(buildItems({ themes: $allThemes.map((t) => t.name), profiles: profiles.list, shells: profiles.shells }));
  const search = $derived(query.trim());
  const results = $derived(searchItems(items, search));
  const shown = $derived(search ? results : items.filter((i) => i.page === page));
  /** Shortcuts have no control to tab to, so the list itself takes focus: arrow keys can then scroll it. */
  const readOnly = $derived(shown.length > 0 && shown.every((i) => i.kind === "shortcut"));
  const title = $derived.by(() => {
    if (search) return `${results.length || "No"} result${results.length === 1 ? "" : "s"} for “${search}”`;
    if (editing) return editing.profile ? "Edit profile" : "New profile";
    return pageLabel(page);
  });

  $effect(() => { if (open) profiles.load(); });
  $effect(() => searchEl?.focus()); // it exists only while Settings is open

  /** Runs `go`, after asking when it would drop unsaved edits. */
  function leave(go: () => void) {
    if (editing && editor?.isDirty()) pendingLeave = { go, focused: document.activeElement };
    else go();
  }

  /** Escape and Tab only work while focus is inside, so take it back when the focused control is gone. */
  async function keepFocus(preferred?: HTMLElement) {
    await tick();
    if (panelEl && !panelEl.contains(document.activeElement)) (preferred ?? panelEl).focus();
  }

  function showPage(id: Page) {
    leave(() => { page = id; query = ""; editing = null; keepFocus(); });
  }

  function edit(profile?: Profile) {
    leave(() => { page = "profiles"; query = ""; editing = { profile }; keepFocus(); });
  }

  function closeEditor() {
    editing = null;
    keepFocus();
  }

  function clearSearch() {
    query = "";
    keepFocus(searchEl);
  }

  function close() {
    leave(() => { query = ""; editing = null; onClose(); });
  }

  async function keepEditing() {
    const focused = pendingLeave?.focused;
    pendingLeave = null;
    await tick(); // the question holds focus until it is gone
    if (focused instanceof HTMLElement) focused.focus();
    await keepFocus();
  }

  function onKeydown(e: KeyboardEvent) {
    if (e.key !== "Escape") return;
    e.preventDefault();
    if (query) clearSearch();
    else if (editing) leave(closeEditor);
    else close();
  }
</script>

{#if open}
  <div use:trapFocus={focusCurrentPane}>
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="settings-overlay" onclick={close} onkeydown={onKeydown}>
      <div class="settings-panel" style:color-scheme={$activeTheme.kind} bind:this={panelEl} onclick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" tabindex="-1" aria-label="Settings">
        <nav aria-label="Settings pages">
          <div class="search">
            <input bind:this={searchEl} bind:value={query} placeholder="Search settings" aria-label="Search settings" autocomplete="off" spellcheck={false} />
            {#if query}<button type="button" class="icon-btn" aria-label="Clear search" onclick={clearSearch}>×</button>{/if}
          </div>
          {#each PAGES as p (p.id)}
            <button type="button" class="nav-item" aria-current={!search && page === p.id ? "page" : undefined} onclick={() => showPage(p.id)}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d={p.icon} /></svg>
              {p.label}
            </button>
          {/each}
        </nav>

        <div class="main">
          <header>
            {#if editing && !search}<button type="button" class="icon-btn" aria-label="Back to profiles" onclick={() => leave(closeEditor)}>←</button>{/if}
            <h2 aria-live="polite">{title}</h2>
            <button type="button" class="icon-btn" aria-label="Close settings" onclick={close}>×</button>
          </header>

          {#if editing}
            <!-- Hidden, not removed, while a search is shown: the half-edited profile must survive it. -->
            <div class="editor-host" hidden={!!search}>
              {#key editing}
                <ProfileEditor
                  bind:this={editor}
                  profile={editing.profile}
                  onSave={(p) => { profiles.put(p); closeEditor(); }}
                  onCancel={() => leave(closeEditor)}
                  onTest={(p) => { editing = null; onClose(); onTestProfile?.(p.id); }}
                  onDelete={(id) => { profiles.remove(id); closeEditor(); }}
                />
              {/key}
            </div>
          {/if}
          {#if search || !editing}
            <!-- UpdateView's sticky footer relies on the 20px bottom padding. -->
            {#key search ? "search" : page}
              <div class="content" {...(readOnly ? { role: "region", tabindex: 0, "aria-label": title } : {})}>
                {#if search}
                  <SettingGroups items={shown} query={search} {profiles} onEditProfile={edit} />
                {:else if page === "about"}
                  <AboutSettings />
                {:else}
                  <SettingGroups items={shown} {profiles} onEditProfile={edit} />
                  {#if page === "profiles"}
                    <div class="new-profile"><Btn variant="primary" onclick={() => edit()}>New profile</Btn></div>
                  {:else if page === "keyboard"}
                    <p class="note">On macOS, use Cmd in place of Ctrl.</p>
                  {/if}
                {/if}
              </div>
            {/key}
          {/if}
        </div>
      </div>
    </div>
    {#if pendingLeave}
      <ConfirmDialog
        title="Discard your changes?"
        message="This profile has edits that are not saved."
        confirmLabel="Discard"
        cancelLabel="Keep editing"
        onCancel={keepEditing}
        onConfirm={() => { const p = pendingLeave; pendingLeave = null; p?.go(); }}
      />
    {/if}
  </div>
{/if}

<style>
  .settings-overlay {
    /* Themes may draw borders in almost the background color; Settings needs its lines to show. */
    --line: color-mix(in srgb, var(--border), color-mix(in srgb, var(--fg) 35%, var(--bg-elev)));
    position: fixed;
    inset: 0;
    z-index: 900;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(0, 0, 0, 0.4);
    animation: fade-in 120ms ease;
  }

  @keyframes fade-in { from { opacity: 0; } }

  .settings-panel {
    --border: var(--line);
    display: flex;
    width: 880px;
    max-width: calc(100vw - 48px);
    height: 640px;
    max-height: calc(100vh - 64px);
    background: var(--bg-elev);
    color: var(--fg);
    border: 1px solid var(--border);
    border-radius: 11px;
    box-shadow: 0 24px 64px rgba(0, 0, 0, 0.5);
    overflow: hidden;
  }
  .settings-panel:focus { outline: none; }

  nav { display: flex; flex-direction: column; gap: 2px; width: 204px; flex: none; box-sizing: border-box; padding: 14px 10px; border-right: 1px solid var(--border); overflow-y: auto; }

  .search { position: relative; margin-bottom: 12px; }
  .search input { width: 100%; box-sizing: border-box; padding: 6px 28px 6px 10px; border: 1px solid var(--border); border-radius: 7px; background: var(--bg); color: var(--fg); font: inherit; font-size: 13px; }
  .search input::placeholder { color: var(--fg-muted); opacity: 1; }
  .search input:focus-visible { outline-offset: 0; }
  .search .icon-btn { position: absolute; right: 4px; top: 50%; transform: translateY(-50%); font-size: 16px; }

  .nav-item { display: flex; align-items: center; gap: 10px; flex: none; padding: 7px 10px; border: 0; border-radius: 7px; background: transparent; color: var(--fg-muted); font: inherit; font-size: 13.5px; text-align: left; cursor: pointer; }
  .nav-item:last-child { margin-top: auto; }
  .nav-item:hover { color: var(--fg); background: color-mix(in srgb, var(--fg) 6%, transparent); }
  .nav-item[aria-current] { color: var(--fg); background: color-mix(in srgb, var(--accent) 16%, transparent); font-weight: 600; }
  .nav-item:focus-visible { outline-offset: -2px; }
  .nav-item svg { flex: none; width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
  .nav-item[aria-current] svg { color: var(--accent); }

  .main { flex: 1; min-width: 0; display: flex; flex-direction: column; }

  header { flex: none; display: flex; align-items: center; gap: 8px; padding: 13px 20px 12px 26px; border-bottom: 1px solid var(--border); }
  h2 { flex: 1; min-width: 0; margin: 0; font-size: 17px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

  .icon-btn { flex: none; width: 26px; height: 26px; padding: 0; border: 0; border-radius: 6px; background: transparent; color: var(--fg-muted); font: inherit; font-size: 19px; line-height: 1; cursor: pointer; }
  .icon-btn:hover { color: var(--fg); background: color-mix(in srgb, var(--fg) 8%, transparent); }

  .editor-host { flex: 1; min-height: 0; display: flex; }
  .editor-host[hidden] { display: none; }

  .content:focus-visible { outline-offset: -2px; }
  .content { flex: 1; min-height: 0; overflow-y: auto; padding: 0 26px 20px; }
  .new-profile { margin-top: 16px; }
  .note { margin: 14px 0 0; font-size: 12.5px; color: var(--fg-muted); }
</style>
