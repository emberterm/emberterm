import { describe, it, expect } from "vitest";
import { startSavedTabs } from "./restore.js";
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
