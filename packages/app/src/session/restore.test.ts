import { describe, it, expect, vi, beforeEach } from "vitest";

const calls: string[] = [];
let placed: PaneNode | undefined;
vi.mock("../ipc/client.js", () => ({ sessionClose: async (id: string) => { calls.push(`close ${id}`); } }));
vi.mock("../terminal/outputSink.js", () => ({ removeOutputSink: (id: string) => calls.push(`sink ${id}`) }));
vi.mock("./nonces.js", () => ({ forgetPaneNonce: (id: string) => calls.push(`nonce ${id}`) }));
vi.mock("./sshPane.js", () => ({ forgetSshPane: () => {} }));
vi.mock("../stores/app.js", () => ({
  pushToast: (m: string) => calls.push(`toast ${m}`),
  restoreCustomTitle: (tab: string, title: string) => calls.push(`title ${tab} ${title}`),
  setTabPanes: (tab: string, panes: PaneNode) => { calls.push(`panes ${tab}`); placed = panes; },
}));

import { startSavedTabs, addStartedTab } from "./restore.js";
import type { SavedNode, SavedPane, SavedTab } from "../stores/sessionSnapshot.js";
import type { PaneNode } from "../terminal/paneTree.js";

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
    expect(started.map((s) => s.panes)).toEqual([
      [{ ok: true, id: "id/a" }, { ok: true, id: "id/a2" }], [{ ok: true, id: "id/b" }], [{ ok: true, id: "id/c" }],
    ]);
  });

  it("reports a pane that failed without losing the others", async () => {
    const { spawn, pending } = manualSpawn();
    const done = startSavedTabs([tab("/a", "/a2"), tab("/b")], spawn);
    const boom = new Error("no shell");
    pending.get("/a")!.fail(boom);
    pending.get("/a2")!.ok("id/a2");
    pending.get("/b")!.ok("id/b");
    const [a, b] = await done;
    expect(a.panes).toEqual([{ ok: false, error: boom }, { ok: true, id: "id/a2" }]);
    expect(b.panes).toEqual([{ ok: true, id: "id/b" }]);
  });
});

describe("addStartedTab", () => {
  beforeEach(() => { calls.length = 0; placed = undefined; });
  const open = (sid: string, profile?: string) => { calls.push(`open ${sid} ${profile}`); return "tab-1"; };
  const describePane = (saved?: string) => ({ profileId: `resolved-${saved}`, title: "Shell", shell: "sh" });
  const ok = (id: string) => ({ ok: true as const, id });
  const failed = (error: string) => ({ ok: false as const, error });
  const saved: SavedTab = {
    custom_title: true, title: "Logs", pane: { profile_id: "bash", history: ["ls"] },
    split: { direction: "vertical", pane: { profile_id: "pwsh", history: ["dir"] } },
  };
  const s1 = { kind: "pane", sessionId: "s1", profileId: "resolved-bash", title: "Shell", shell: "sh", history: ["ls"] };
  const s2 = { kind: "pane", sessionId: "s2", profileId: "resolved-pwsh", title: "Shell", shell: "sh", history: ["dir"] };

  it("adds the tab with its split, custom title and history", () => {
    const id = addStartedTab({ tab: saved, panes: [ok("s1"), ok("s2")] }, open, describePane);
    expect(id).toBe("tab-1");
    expect(calls).toEqual(["open s1 bash", "title tab-1 Logs", "panes tab-1"]);
    expect(placed).toEqual({ kind: "split", direction: "vertical", ratio: 0.5, first: s1, second: s2 });
  });

  it("keeps the other panes when the first one failed", () => {
    expect(addStartedTab({ tab: saved, panes: [failed("no shell"), ok("s2")] }, open, describePane)).toBe("tab-1");
    expect(calls).toEqual(["open s2 pwsh", "title tab-1 Logs", "toast Failed to open pane: no shell", "panes tab-1"]);
    expect(placed).toEqual(s2);
  });

  it("opens no tab when every pane failed", () => {
    expect(addStartedTab({ tab: saved, panes: [failed("no shell"), failed("x")] }, open, describePane)).toBeNull();
    expect(calls).toEqual(["toast Failed to open tab: no shell"]);
  });

  it("keeps the tab and reports a split that failed", () => {
    addStartedTab({ tab: saved, panes: [ok("s1"), failed("boom")] }, open, describePane);
    expect(calls).toContain("toast Failed to open pane: boom");
    expect(placed).toEqual(s1);
  });

  it("restores a layout, with a hand-edited divider kept on screen and history trimmed", () => {
    const long = Array.from({ length: 15 }, (_, i) => `c${i}`);
    const leaf = (cwd: string, history?: string[]): SavedNode => ({ pane: { cwd, history } });
    const layout: SavedNode = { split: { direction: "horizontal", ratio: 7, first: leaf("/a", long),
      second: { split: { direction: "vertical", ratio: 0.3, first: leaf("/b"), second: leaf("/c") } } } };
    addStartedTab({ tab: { ...saved, layout }, panes: [ok("a"), failed("x"), ok("c")] }, open, describePane);
    expect(placed).toMatchObject({ ratio: 0.9, first: { sessionId: "a", history: long.slice(-10) }, second: { kind: "pane", sessionId: "c" } });
  });
});
