import { describe, it, expect, vi } from "vitest";
import { workspaceItems } from "./workspaceItems.js";
import type { Workspace } from "../ipc/client.js";

const tab = { custom_title: false, pane: {} };
const list: Workspace[] = [
  { id: "payments", name: "payments", tabs: [tab, tab, tab] },
  { id: "solo", name: "solo", tabs: [tab] },
];
const on = () => ({ save: vi.fn(), open: vi.fn(), remove: vi.fn(), search: vi.fn() });

describe("workspaceItems", () => {
  it("offers only saving while there are no workspaces", () => {
    expect(workspaceItems([], on()).map((i) => i.label)).toEqual(["Save tabs as workspace…"]);
  });

  it("opens a workspace and says how many tabs it adds", () => {
    const a = on();
    const items = workspaceItems(list, a);
    expect(items.map((i) => i.label)).toContain("Open workspace: solo (1 tab)");
    items.find((i) => i.label === "Open workspace: payments (3 tabs)")!.action();
    expect(a.open).toHaveBeenCalledWith(list[0]);
  });

  it("keeps the delete entries out of the list until they are searched for", () => {
    const a = on();
    const items = workspaceItems(list, a);
    const entry = items.find((i) => i.label === "Delete workspace: solo…")!;
    expect(entry.searchOnly).toBe(true);
    entry.action();
    expect(a.remove).toHaveBeenCalledWith(list[1]);
    items.find((i) => i.label === "Delete workspace…")!.action();
    expect(a.search).toHaveBeenCalledWith("Delete workspace: ");
  });
});
