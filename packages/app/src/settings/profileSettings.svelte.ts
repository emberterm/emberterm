import { configGet, configUpdate, detectBuiltinProfiles, profileList, profileUpsert, type BuiltinProfileSpec, type Profile } from "../ipc/client.js";
import { pickProfile } from "../session/profiles.js";
import { pushToast } from "../stores/app.js";

export type ProfileSettings = ReturnType<typeof createProfileSettings>;

/** The profiles, the shells found on this computer and the default profile, as Settings shows them. */
export function createProfileSettings() {
  let list = $state<Profile[]>([]);
  let shells = $state<BuiltinProfileSpec[]>([]);
  let savedDefault = $state("");
  let adding = $state<string | null>(null);

  function put(p: Profile) {
    list = list.some((x) => x.id === p.id) ? list.map((x) => (x.id === p.id ? p : x)) : [...list, p];
  }

  return {
    get list() { return list; },
    get shells() { return shells; },
    /** The profile a new tab gets, also when the saved one is gone. */
    get defaultId() { return pickProfile(list, undefined, savedDefault)?.id; },
    /** Id of the found shell being added. */
    get adding() { return adding; },

    async load() {
      const detected = detectBuiltinProfiles().then((s) => { shells = s; });
      const loaded = Promise.all([profileList(), configGet()]).then(([p, cfg]) => {
        list = p;
        savedDefault = (cfg as { behavior?: { default_profile?: string } })?.behavior?.default_profile ?? "";
      });
      for (const r of await Promise.allSettled([loaded, detected])) {
        if (r.status === "rejected") pushToast(`Couldn't load the profiles: ${r.reason}`);
      }
    },

    async makeDefault(id: string) {
      const before = savedDefault;
      savedDefault = id;
      try {
        await configUpdate({ behavior: { default_profile: id } });
      } catch (e) {
        savedDefault = before;
        pushToast(`Couldn't save the default profile: ${e}`);
      }
    },

    async add(spec: BuiltinProfileSpec) {
      adding = spec.id;
      const profile: Profile = { id: spec.id.replace("builtin-", ""), name: spec.name, shell: spec.shell, args: spec.args, cwd: "~", env: {} };
      try {
        await profileUpsert(profile);
        put(profile);
      } catch (e) {
        pushToast(`Couldn't add ${spec.name}: ${e}`);
      } finally {
        adding = null;
      }
    },

    /** Shows a profile the editor has saved. */
    put,
    remove(id: string) {
      list = list.filter((p) => p.id !== id);
    },
  };
}
