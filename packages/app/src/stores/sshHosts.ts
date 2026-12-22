import { writable } from "svelte/store";
import { sshHosts as fetchHosts, type SshHost } from "../ipc/client.js";

/** Hosts of ~/.ssh/config as of the last time a menu or the palette opened. */
export const sshHosts = writable<SshHost[]>([]);

/** Reads the config again. The list shown until then is the previous one, so a menu never waits. */
export async function refreshSshHosts(): Promise<void> {
  try {
    sshHosts.set(await fetchHosts());
  } catch (e) {
    console.error("ssh hosts", e);
    sshHosts.set([]);
  }
}

/** "deploy@10.0.0.5", or the part the config gives. */
export function hostDetail({ user, address }: SshHost): string {
  return [user, address].filter(Boolean).join("@");
}
