<script lang="ts">
  import { onMount } from "svelte";
  import UpdateView from "./UpdateView.svelte";
  import { updateState, checkForUpdate, installUpdate, dismissUpdate, refreshBusyTabs } from "../stores/update.js";

  // The card's "N tabs have a program running" is read when the section is shown, not kept live.
  onMount(() => { refreshBusyTabs().catch(console.error); });
</script>

<UpdateView state={$updateState} onCheck={checkForUpdate} onInstall={installUpdate} onDismiss={dismissUpdate} />
