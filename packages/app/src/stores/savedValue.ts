import { get, type Writable } from "svelte/store";
import { pushToast } from "./app.js";

/**
 * Pairs a store with where it is saved: a change shows at once, and if saving fails the store goes
 * back to the last value that was saved and a toast says why.
 */
export function savedValue<T>(store: Writable<T>, save: (value: T) => Promise<unknown>) {
  let saved = get(store);
  let latest = 0;
  return {
    /** Takes over a value read from the config file. */
    load(value: T) {
      saved = value;
      store.set(value);
    },
    async update(value: T): Promise<void> {
      const id = ++latest;
      store.set(value);
      try {
        await save(value);
        saved = value;
      } catch (e) {
        // A newer change is still being saved: it carries the whole value, so its result decides.
        if (id !== latest) return;
        store.set(saved);
        pushToast(`Couldn't save the setting: ${e}`);
      }
    },
  };
}
