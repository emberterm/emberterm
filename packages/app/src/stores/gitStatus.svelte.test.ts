// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { flushSync } from "svelte";
import { writable, fromStore } from "svelte/store";

const gitStatus = vi.fn();
vi.mock("../ipc/client.js", () => ({ gitStatus: (cwd: string) => gitStatus(cwd) }));

import { followGit } from "./gitStatus.js";
import { markPaneBusy } from "./paneBusy.js";

beforeEach(() => { gitStatus.mockReset(); gitStatus.mockResolvedValue({ branch: "main", dirty: false, insertions: 0, deletions: 0 }); });

describe("followGit in an effect, as App.svelte runs it", () => {
  it("looks up only the new folder after cd (OSC 7 and the idle mark arrive together)", async () => {
    const cwd = writable("/old");
    const current = fromStore(cwd);
    const stop = $effect.root(() => {
      $effect(() => followGit(current.current, "s1"));
    });
    flushSync();
    await new Promise((r) => setTimeout(r, 0));
    expect(gitStatus.mock.calls.map((c) => c[0])).toEqual(["/old"]);
    gitStatus.mockClear();

    // What Grid does for one prompt: the folder first, then the idle mark, in the same tick.
    cwd.set("/new");
    markPaneBusy("s1", false);
    await new Promise((r) => setTimeout(r, 0));

    expect(gitStatus.mock.calls.map((c) => c[0])).toEqual(["/new"]);
    stop();
  });
});
