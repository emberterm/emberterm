<script lang="ts">
  import type { Profile } from "../ipc/client.js";
  import { groupItems, pageLabel, type Item, type ItemGroup } from "./items.js";
  import type { ProfileSettings } from "./profileSettings.svelte.js";
  import SettingItem from "./SettingItem.svelte";

  interface Props {
    items: Item[];
    /** The search these are the results of; empty on a page. */
    query?: string;
    profiles: ProfileSettings;
    onEditProfile: (profile: Profile) => void;
  }

  let { items, query = "", profiles, onEditProfile }: Props = $props();

  // Results come from several pages, so there the title says which one.
  const title = (g: ItemGroup) => (query ? [pageLabel(g.page), g.group].filter(Boolean).join(" › ") : g.group);
</script>

{#each groupItems(items) as group (`${group.page}/${group.group}`)}
  <section>
    {#if title(group)}<h3>{title(group)}</h3>{/if}
    <div>
      {#each group.items as item (item.id)}
        <SettingItem {item} {query} {profiles} {onEditProfile} />
      {/each}
    </div>
  </section>
{/each}

<style>
  h3 { margin: 20px 0 4px; font-size: 13px; font-weight: 600; color: var(--fg-muted); }
  section:first-child h3 { margin-top: 14px; }

  /* Shared with the command palette and the welcome screen, where it is smaller. */
  section :global(.kbd) { font-size: 12px; }
</style>
