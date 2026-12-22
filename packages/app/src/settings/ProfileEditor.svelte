<script lang="ts">
  import { profileUpsert, profileDelete, type Profile } from "../ipc/client.js";
  import { Btn } from "@emberterm/ui";
  import SettingRow from "./SettingRow.svelte";
  import { open } from "@tauri-apps/plugin-dialog";
  import { untrack } from "svelte";

  interface Props {
    profile?: Profile;
    onSave?: (profile: Profile) => void;
    onCancel?: () => void;
    onTest?: (profile: Profile) => void;
    onDelete?: (id: string) => void;
  }

  let { profile, onSave, onCancel, onTest, onDelete }: Props = $props();

  // Deliberate one-time copy: the form is a draft the user edits. SettingsPanel mounts a fresh
  // editor for each Edit/New click, so the prop never changes while one is open.
  const initial = untrack(() => profile);

  let id = $state(initial?.id ?? crypto.randomUUID().slice(0, 8));
  let name = $state(initial?.name ?? "New Profile");
  let shell = $state(initial?.shell ?? "");
  let argsStr = $state((initial?.args ?? []).join(" "));
  let cwd = $state(initial?.cwd ?? "~");
  let envRows = $state<{ key: string; val: string }[]>(
    Object.entries(initial?.env ?? {}).map(([key, val]) => ({ key, val })),
  );

  const draft = () => JSON.stringify([name, shell, argsStr, cwd, envRows]);
  const untouched = draft();

  /** Whether leaving now would lose edits. */
  export function isDirty(): boolean {
    return draft() !== untouched;
  }

  let saving = $state(false);
  let testing = $state(false);
  let deleting = $state(false);
  let confirmDelete = $state(false);
  let error = $state("");

  function buildProfile(): Profile {
    const env: Record<string, string> = {};
    for (const row of envRows) {
      const k = row.key.trim();
      if (k) env[k] = row.val;
    }
    return {
      id,
      name: name.trim(),
      shell: shell.trim(),
      args: argsStr.trim() ? argsStr.trim().split(/\s+/) : [],
      cwd: cwd.trim() || "~",
      env,
    };
  }

  function validate(): boolean {
    if (!name.trim() || !shell.trim()) { error = "Name and shell are required."; return false; }
    error = "";
    return true;
  }

  async function save() {
    if (!validate()) return;
    saving = true;
    try { const p = buildProfile(); await profileUpsert(p); onSave?.(p); }
    catch (e) { error = String(e); } finally { saving = false; }
  }

  async function test() {
    if (!validate()) return;
    testing = true;
    try { const p = buildProfile(); await profileUpsert(p); onTest?.(p); }
    catch (e) { error = String(e); } finally { testing = false; }
  }

  async function doDelete() {
    deleting = true;
    try { await profileDelete(id); onDelete?.(id); }
    catch (e) { error = String(e); deleting = false; confirmDelete = false; }
  }

  async function browseCwd() {
    // `~` paths mean nothing to the OS dialog; let it open at its own default instead.
    const current = cwd.trim();
    try {
      const picked = await open({ directory: true, defaultPath: current && !current.startsWith("~") ? current : undefined });
      if (picked) cwd = picked;
    } catch (e) { error = String(e); }
  }

  function addEnvRow() { envRows = [...envRows, { key: "", val: "" }]; }
  function removeEnvRow(i: number) { envRows = envRows.filter((_, idx) => idx !== i); }
</script>

<div class="profile-editor">
  <div class="fields">
    <SettingRow id="profile-name" label="Name" labels>
      <input id="profile-name" bind:value={name} placeholder="My Shell" />
    </SettingRow>
    <SettingRow id="profile-shell" label="Shell" labels>
      <input id="profile-shell" bind:value={shell} placeholder="pwsh.exe, bash, zsh…" spellcheck={false} />
    </SettingRow>
    <SettingRow id="profile-args" label="Arguments" labels>
      <input id="profile-args" bind:value={argsStr} placeholder="-NoLogo" spellcheck={false} />
    </SettingRow>
    <SettingRow id="profile-cwd" label="Working directory" labels>
      <div class="input-with-btn">
        <input id="profile-cwd" bind:value={cwd} placeholder="~" spellcheck={false} />
        <button class="browse-btn" onclick={browseCwd} type="button" aria-label="Browse for folder" title="Browse for folder">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
          </svg>
        </button>
      </div>
    </SettingRow>
    <SettingRow id="profile-env" label="Environment variables">
      <Btn label="Add environment variable" onclick={addEnvRow}>Add</Btn>
      {#if envRows.length > 0}
        <div class="env-rows">
          {#each envRows as row, i}
            <div class="env-row">
              <input class="env-key" bind:value={row.key} placeholder="KEY" aria-label="Name of variable {i + 1}" spellcheck={false} />
              <span class="env-eq" aria-hidden="true">=</span>
              <input class="env-val" bind:value={row.val} placeholder="value" aria-label="Value of variable {i + 1}" spellcheck={false} />
              <button class="env-remove" onclick={() => removeEnvRow(i)} type="button" aria-label="Remove variable {i + 1}">×</button>
            </div>
          {/each}
        </div>
      {/if}
    </SettingRow>
  </div>

  <div class="footer">
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    <div class="actions">
      {#if confirmDelete}
        <span class="confirm-msg">Delete "{name}"?</span>
        <Btn variant="danger" onclick={doDelete} disabled={deleting}>{deleting ? "Deleting…" : "Yes, delete"}</Btn>
        <Btn onclick={() => (confirmDelete = false)} disabled={deleting}>Keep it</Btn>
      {:else}
        <div class="actions-left">
          {#if profile}<Btn variant="danger" onclick={() => (confirmDelete = true)}>Delete</Btn>{/if}
        </div>
        <Btn onclick={onCancel} disabled={saving || testing}>Cancel</Btn>
        {#if onTest}<Btn onclick={test} disabled={saving || testing}>{testing ? "Opening…" : "Test"}</Btn>{/if}
        <Btn variant="primary" onclick={save} disabled={saving || testing}>{saving ? "Saving…" : "Save"}</Btn>
      {/if}
    </div>
  </div>
</div>

<style>
  .profile-editor { flex: 1; min-height: 0; display: flex; flex-direction: column; }
  .fields { flex: 1; min-height: 0; overflow-y: auto; padding: 4px 26px 20px; }

  input { width: 300px; box-sizing: border-box; padding: 6px 10px; border: 1px solid var(--border); border-radius: 7px; background: var(--bg); color: var(--fg); font: inherit; font-size: 13px; }

  .input-with-btn { display: flex; gap: 4px; width: 300px; }
  .input-with-btn input { flex: 1; min-width: 0; }
  .browse-btn { flex: none; display: flex; align-items: center; justify-content: center; width: 32px; border: 1px solid var(--border); border-radius: 7px; background: var(--bg); color: var(--fg-muted); cursor: pointer; }
  .browse-btn:hover { color: var(--fg); }

  .env-rows { flex: 1 0 100%; display: flex; flex-direction: column; gap: 6px; }
  .env-row { display: flex; align-items: center; gap: 6px; }
  .env-key, .env-val { min-width: 0; font-family: var(--font-mono, monospace); }
  .env-key { flex: 0 1 180px; }
  .env-val { flex: 1; }
  .env-eq { color: var(--fg-muted); }
  .env-remove { flex: none; padding: 2px 6px; border: none; background: transparent; color: var(--fg-muted); font-size: 16px; line-height: 1; cursor: pointer; }
  .env-remove:hover { color: var(--red); }

  .footer { padding: 12px 26px; border-top: 1px solid var(--border); }
  .error { margin: 0 0 10px; font-size: 12.5px; color: var(--red); }
  .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  .actions-left { flex: 1; }
  .confirm-msg { flex: 1; font-size: 13px; color: var(--fg); }
</style>
