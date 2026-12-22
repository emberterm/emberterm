import type { Profile } from "../ipc/client.js";

const SSH_PREFIX = "ssh:";

export const sshProfileId = (host: string): string => SSH_PREFIX + host;

/** The host behind a profile id like "ssh:prod-db"; null for an ordinary shell. */
export function sshHostOf(profileId: string | undefined): string | null {
  return profileId?.startsWith(SSH_PREFIX) ? profileId.slice(SSH_PREFIX.length) : null;
}

/**
 * Requested profile, else the configured default, else the first profile. A saved
 * profile id that no longer exists must land on the user's default, not on
 * whichever file sorts first. An SSH host stands for itself: its pane must never
 * become a local shell because the host left the config.
 */
export function pickProfile(
  profiles: Profile[],
  id: string | undefined,
  defaultId: string,
): Profile | undefined {
  const host = sshHostOf(id);
  if (id && host !== null) return { id, name: host, shell: "ssh", args: [], cwd: "~", env: {} };
  return (
    (id ? profiles.find((p) => p.id === id) : undefined) ??
    (defaultId ? profiles.find((p) => p.id === defaultId) : undefined) ??
    profiles[0]
  );
}

export const shellBasename = (path: string): string => (path.split(/[\\/]/).pop() ?? path).replace(/\.exe$/i, "");

/** What a pane is called until its shell sets a title. */
export function describeProfile(profile: Profile | undefined): { profileId?: string; title: string; shell: string } {
  return { profileId: profile?.id, title: profile?.name || "Shell", shell: profile ? shellBasename(profile.shell) : "" };
}
