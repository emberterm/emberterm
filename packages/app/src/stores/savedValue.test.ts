import { describe, it, expect, vi, beforeEach } from "vitest";
import { get, writable } from "svelte/store";

vi.mock("./app.js", () => ({ pushToast: vi.fn() }));

import { pushToast } from "./app.js";
import { savedValue } from "./savedValue.js";

/** A save the test settles by hand, in any order. */
function manualSave() {
  const calls: { value: number; ok: () => void; fail: (e: unknown) => void }[] = [];
  const save = (value: number) => new Promise<void>((ok, fail) => calls.push({ value, ok, fail }));
  return { calls, save };
}

beforeEach(() => vi.mocked(pushToast).mockClear());

describe("savedValue", () => {
  it("applies a change before it is saved", () => {
    const store = writable(1);
    const { save, calls } = manualSave();
    void savedValue(store, save).update(2);
    expect(get(store)).toBe(2);
    expect(calls.map((c) => c.value)).toEqual([2]);
  });

  it("puts the old value back and says why when saving fails", async () => {
    const store = writable(1);
    const { save, calls } = manualSave();
    const done = savedValue(store, save).update(2);
    calls[0].fail("config.toml has an error");
    await done;
    expect(get(store)).toBe(1);
    expect(pushToast).toHaveBeenCalledExactlyOnceWith("Couldn't save the setting: config.toml has an error");
  });

  it("goes back to the loaded value, not to the store's default", async () => {
    const store = writable(1);
    const { save, calls } = manualSave();
    const value = savedValue(store, save);
    value.load(5);
    const done = value.update(6);
    calls[0].fail("no");
    await done;
    expect(get(store)).toBe(5);
  });

  it("goes back past a whole burst of failed changes, with one message", async () => {
    const store = writable(1);
    const { save, calls } = manualSave();
    const value = savedValue(store, save);
    const done = [value.update(2), value.update(3)];
    calls[0].fail("no");
    calls[1].fail("no");
    await Promise.all(done);
    expect(get(store)).toBe(1);
    expect(pushToast).toHaveBeenCalledTimes(1);
  });

  it("keeps a newer change when an older one fails", async () => {
    const store = writable(1);
    const { save, calls } = manualSave();
    const value = savedValue(store, save);
    const done = [value.update(2), value.update(3)];
    calls[0].fail("no");
    calls[1].ok();
    await Promise.all(done);
    expect(get(store)).toBe(3);
    expect(pushToast).not.toHaveBeenCalled();
  });

  it("goes back to the last change that was saved", async () => {
    const store = writable(1);
    const { save, calls } = manualSave();
    const value = savedValue(store, save);
    const done = [value.update(2), value.update(3)];
    calls[0].ok();
    calls[1].fail("no");
    await Promise.all(done);
    expect(get(store)).toBe(2);
  });
});
