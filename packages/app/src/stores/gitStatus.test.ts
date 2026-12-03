import { describe, it, expect, vi, beforeEach } from "vitest";
import { get } from "svelte/store";

const gitStatus = vi.fn();
vi.mock("../ipc/client.js", () => ({ gitStatus: (cwd: string) => gitStatus(cwd) }));

import { gitInfo, refreshGit, followGit } from "./gitStatus.js";
import { markPaneBusy } from "./paneBusy.js";

const status = (branch: string) => ({ branch, dirty: false, insertions: 0, deletions: 0 });

beforeEach(() => { gitStatus.mockReset(); });

describe("refreshGit", () => {
  it("stores the branch for a folder", async () => {
    gitStatus.mockResolvedValue(status("main"));
    await refreshGit("/x");
    expect(get(gitInfo).branch).toBe("main");
  });

  it("clears the info when there is no folder or the lookup fails", async () => {
    gitStatus.mockResolvedValue(status("main"));
    await refreshGit("/x");
    await refreshGit("");
    expect(get(gitInfo).branch).toBe("");
    gitStatus.mockResolvedValue(status("dev"));
    await refreshGit("/y");
    gitStatus.mockImplementation(async () => { throw new Error("not a repo"); });
    await refreshGit("/z");
    expect(get(gitInfo).branch).toBe("");
  });

  it("ignores a slow answer for a folder the user already left", async () => {
    let finishSlow!: (v: unknown) => void;
    gitStatus.mockImplementationOnce(() => new Promise((r) => { finishSlow = r; }));
    const slow = refreshGit("/slow");
    gitStatus.mockResolvedValueOnce(status("fast"));
    await refreshGit("/fast");
    finishSlow(status("stale"));
    await slow;
    expect(get(gitInfo).branch).toBe("fast");
  });

  it("runs one more lookup, not one per request, while one for the same folder is running", async () => {
    let finishFirst!: (v: unknown) => void;
    gitStatus.mockImplementationOnce(() => new Promise((r) => { finishFirst = r; }));
    gitStatus.mockResolvedValue(status("after"));
    const first = refreshGit("/x");
    const burst = [refreshGit("/x"), refreshGit("/x"), refreshGit("/x")];
    expect(gitStatus).toHaveBeenCalledTimes(1);
    finishFirst(status("before"));
    await Promise.all([first, ...burst]);
    expect(gitStatus).toHaveBeenCalledTimes(2);
    expect(get(gitInfo).branch).toBe("after");
  });

  it("does not run a follow-up when nothing else was asked", async () => {
    gitStatus.mockResolvedValue(status("main"));
    await refreshGit("/x");
    await refreshGit("/x");
    expect(gitStatus).toHaveBeenCalledTimes(2);
  });

  it("shows a fresh answer while prompts keep arriving", async () => {
    let finishFirst!: (v: unknown) => void;
    gitStatus.mockImplementationOnce(() => new Promise((r) => { finishFirst = r; }));
    gitStatus.mockResolvedValue(status("second"));
    const first = refreshGit("/x");
    void refreshGit("/x");
    finishFirst(status("first"));
    await first;
    expect(get(gitInfo).branch).toBe("second");
  });
});

describe("followGit", () => {
  const settle = () => new Promise((r) => setTimeout(r, 0));

  it("refreshes for the first look and when a pane of the active tab goes idle", async () => {
    gitStatus.mockResolvedValue(status("main"));
    const stop = followGit("/x", "s1|s2");
    await settle();
    expect(gitStatus).toHaveBeenCalledTimes(1);
    markPaneBusy("s2", false);
    await settle();
    expect(gitStatus).toHaveBeenCalledTimes(2);
    stop();
  });

  it("ignores a pane of another tab, and a pane starting a command", async () => {
    gitStatus.mockResolvedValue(status("main"));
    const stop = followGit("/x", "s1");
    await settle();
    markPaneBusy("elsewhere", false);
    markPaneBusy("s1", true);
    await settle();
    expect(gitStatus).toHaveBeenCalledTimes(1);
    stop();
  });

  it("stops listening when the effect is cleaned up", async () => {
    gitStatus.mockResolvedValue(status("main"));
    const stop = followGit("/x", "s1");
    await settle();
    stop();
    markPaneBusy("s1", false);
    await settle();
    expect(gitStatus).toHaveBeenCalledTimes(1);
  });
});
