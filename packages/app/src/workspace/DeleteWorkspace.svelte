<script lang="ts">
  import ConfirmDialog from "../chrome/ConfirmDialog.svelte";
  import { workspaceDelete, type Workspace } from "../ipc/client.js";
  import { focusCurrentPane } from "../session/copyLast.js";
  import { pushToast } from "../stores/app.js";
  import { trapFocus } from "../utils/trapFocus.js";

  interface Props {
    workspace: Workspace;
    onClose: () => void;
  }

  let { workspace, onClose }: Props = $props();

  async function remove() {
    const { id, name } = workspace;
    onClose();
    try {
      await workspaceDelete(id);
      pushToast(`Deleted workspace ${name}`);
    } catch (e) {
      pushToast(`Could not delete the workspace: ${e}`);
    }
  }
</script>

<div use:trapFocus={focusCurrentPane}>
  <ConfirmDialog
    title="Delete this workspace?"
    message={`${workspace.name} will be deleted. Open tabs stay as they are.`}
    confirmLabel="Delete"
    onCancel={onClose}
    onConfirm={() => void remove()}
  />
</div>
