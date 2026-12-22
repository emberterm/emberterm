import { describe, it, expect, vi, beforeEach } from "vitest";

const calls: string[] = [];
vi.mock("../ipc/client.js", () => ({ sessionClose: async (id: string) => { calls.push(`close ${id}`); } }));
vi.mock("../terminal/outputSink.js", () => ({ removeOutputSink: (id: string) => calls.push(`sink ${id}`) }));
vi.mock("./nonces.js", () => ({ forgetPaneNonce: (id: string) => calls.push(`nonce ${id}`) }));
vi.mock("./sshPane.js", () => ({ forgetSshPane: () => {} }));
vi.mock("../stores/app.js", () => ({
  pushToast: (m: string) => calls.push(`toast ${m}`),
  restoreCustomTitle: (tab: string, title: string) => calls.push(`title ${tab} ${title}`),
  restoreTabHistory: (tab: string, h?: string[], sh?: string[]) => calls.push(`history ${tab} ${h ?? "-"} ${sh ?? "-"}`),
  setTabSplit: (tab: string, sid: string, dir: string, profile?: string) => calls.push(`split ${tab} ${sid} ${dir} ${profile}`),
}));

import { startSavedTabs, addStartedTab } from "./restore.js";
import type { SavedPane, SavedTab } from "../stores/sessionSnapshot.js";

const tab = (cwd: string, splitCwd?: string): SavedTab => ({
  custom_title: false,
  pane: { cwd },
  ...(splitCwd ? { split: { direction: "vertical" as const, pane: { cwd: splitCwd } } } : {}),
});

/** A spawn whose shells come up only when the test says so, in any order. */
function manualSpawn() {
  const pending = new Map<string, { ok: (id: string) => void; fail: (e: Error) => void }>();
  const spawn = (p: SavedPane) => new Promise<string>((ok, fail) => { pending.set(p.cwd!, { ok, fail }); });
  return { spawn, pending };
}

describe("startSavedTabs", () => {
  it("starts every pane before any has come up", () => {
    const { spawn, pending } = manualSpawn();
    void startSavedTabs([tab("/a", "/a2"), tab("/b"), tab("/c")], spawn);
    expect([...pending.keys()]).toEqual(["/a", "/a2", "/b", "/c"]);
  });

  it("keeps the saved order when the shells come up in another order", async () => {
    const { spawn, pending } = manualSpawn();
    const done = startSavedTabs([tab("/a", "/a2"), tab("/b"), tab("/c")], spawn);
    for (const cwd of ["/c", "/a2", "/b", "/a"]) pending.get(cwd)!.ok(`id${cwd}`);
    const started = await done;
    expect(started.map((s) => s.tab.pane.cwd)).toEqual(["/a", "/b", "/c"]);
    expect(started.map((s) => s.main)).toEqual([{ ok: true, id: "id/a" }, { ok: true, id: "id/b" }, { ok: true, id: "id/c" }]);
    expect(started[0].split).toEqual({ ok: true, id: "id/a2" });
    expect(started[1].split).toBeUndefined();
  });

  it("reports a pane that failed without losing the others", async () => {
    const { spawn, pending } = manualSpawn();
    const done = startSavedTabs([tab("/a", "/a2"), tab("/b")], spawn);
    const boom = new Error("no shell");
    pending.get("/a")!.fail(boom);
    pending.get("/a2")!.ok("id/a2");
    pending.get("/b")!.ok("id/b");
    const [a, b] = await done;
    expect(a.main).toEqual({ ok: false, error: boom });
    expect(a.split).toEqual({ ok: true, id: "id/a2" });
    expect(b.main).toEqual({ ok: true, id: "id/b" });
  });
});

describe("addStartedTab", () => {
  beforeEach(() => { calls.length = 0; });
  const open = (sid: string, profile?: string) => { calls.push(`open ${sid} ${profile}`); return "tab-1"; };
  const resolve = (saved?: string) => `resolved-${saved}`;
  const saved: SavedTab = {
    custom_title: true, title: "Logs", pane: { profile_id: "bash", history: ["ls"] },
    split: { direction: "vertical", pane: { profile_id: "pwsh", history: ["dir"] } },
  };

  it("adds the tab with its split, custom title and history", () => {
    const id = addStartedTab({ tab: saved, main: { ok: true, id: "s1" }, split: { ok: true, id: "s2" } }, open, resolve);
    expect(id).toBe("tab-1");
    expect(calls).toEqual(["open s1 bash", "title tab-1 Logs", "split tab-1 s2 vertical resolved-pwsh", "history tab-1 ls dir"]);
  });

  it("closes a started split whose main pane failed, and forgets everything about it", () => {
    const id = addStartedTab({ tab: saved, main: { ok: false, error: "no shell" }, split: { ok: true, id: "s2" } }, open, resolve);
    expect(id).toBeNull();
    expect(calls).toEqual(["toast Failed to open tab: no shell", "close s2", "sink s2", "nonce s2"]);
  });

  it("keeps the tab and reports a split that failed", () => {
    addStartedTab({ tab: saved, main: { ok: true, id: "s1" }, split: { ok: false, error: "boom" } }, open, resolve);
    expect(calls).toContain("toast Failed to split pane: boom");
    expect(calls.some((c) => c.startsWith("split"))).toBe(false);
  });
});
