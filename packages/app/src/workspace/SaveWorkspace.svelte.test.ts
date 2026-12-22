// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { flushSync, mount, unmount } from "svelte";
import { get } from "svelte/store";

const save = vi.hoisted(() => vi.fn());
vi.mock("../ipc/client.js", () => ({ workspaceSave: save, profileList: vi.fn(async () => []), sessionBusy: vi.fn() }));

import { addTab, setPaneCwd, addPane, setFocusedPane, tabs, toasts } from "../stores/app.js";
import SaveWorkspace from "./SaveWorkspace.svelte";

let host: HTMLElement;
let app: ReturnType<typeof mount>;
const onClose = vi.fn();
const tick = () => new Promise((r) => setTimeout(r));
const button = (name: string) => [...host.querySelectorAll("button")].find((b) => b.textContent!.trim() === name)!;
const boxes = () => [...host.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')];
function typeName(name: string) {
  const input = host.querySelector<HTMLInputElement>("#workspace-name")!;
  input.value = name;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  flushSync();
}

beforeEach(() => {
  save.mockReset().mockResolvedValue(true);
  onClose.mockReset();
  toasts.set([]);
  tabs.set([]);
  const id = addTab("s1", "bash", "bash", "gitbash");
  setPaneCwd("s1", "/d/payments-api");
  addPane("s1", "vertical", { sessionId: "s2", profileId: "pwsh" });
  setFocusedPane("s1");
  addTab("s3", "claude", "bash", "gitbash");
  host = document.body.appendChild(document.createElement("div"));
  app = mount(SaveWorkspace, { target: host, props: { onClose } });
  flushSync();
});
afterEach(async () => { await unmount(app); document.body.replaceChildren(); });

describe("SaveWorkspace", () => {
  it("lists the tabs as the tab strip names them, all chosen, and starts in the name", () => {
    expect(document.activeElement?.id).toBe("workspace-name");
    expect([...host.querySelectorAll("li")].map((l) => l.textContent!.replace(/\s+/g, " ").trim())).toEqual(["payments-api 2 panes", "claude"]);
    expect(boxes().every((b) => b.checked)).toBe(true);
    expect(button("Save workspace").disabled).toBe(true); // no name yet
  });

  it("saves only the chosen tabs", async () => {
    boxes()[1].click();
    typeName("payments");
    button("Save workspace").click();
    await tick();
    const [first, second] = [{ profile_id: "gitbash", cwd: "/d/payments-api" }, { profile_id: "pwsh" }];
    expect(save).toHaveBeenCalledWith("payments", [{
      custom_title: false, pane: first, split: { direction: "vertical", pane: second },
      layout: { split: { direction: "vertical", ratio: 0.5, first: { pane: first }, second: { pane: second } } },
    }], false);
    expect(onClose).toHaveBeenCalled();
    expect(get(toasts)[0].message).toBe("Saved workspace payments (1 tab)");
  });

  it("cannot save without a tab", () => {
    typeName("payments");
    boxes().forEach((b) => b.click());
    flushSync();
    expect(button("Save workspace").disabled).toBe(true);
  });

  it("asks before it replaces a workspace", async () => {
    save.mockResolvedValueOnce(false);
    typeName("payments");
    button("Save workspace").click();
    await tick();
    expect(onClose).not.toHaveBeenCalled();
    expect(host.querySelector('[role="alertdialog"]')!.textContent).toContain("payments");
    button("Replace").click();
    await tick();
    expect(save).toHaveBeenLastCalledWith("payments", expect.anything(), true);
    expect(onClose).toHaveBeenCalled();
  });

  it("stays open and says why when saving fails", async () => {
    save.mockRejectedValueOnce("disk full");
    typeName("payments");
    button("Save workspace").click();
    await tick();
    expect(host.querySelector('[role="alert"]')!.textContent).toContain("disk full");
    expect(onClose).not.toHaveBeenCalled();
  });
});
