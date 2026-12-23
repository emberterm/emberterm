// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { flushSync, mount, unmount } from "svelte";

vi.mock("../ipc/client.js", () => ({ notificationShow: vi.fn(), sessionBusy: vi.fn(async () => true), configGet: vi.fn(), configUpdate: vi.fn(), profileList: vi.fn(async () => []) }));

import { bellRang, programAsks } from "../session/notify.js";
import { addTab, setFocusedPane, tabs } from "../stores/app.js";
import { reportCommandDone } from "../stores/commandDone.js";
import Snake from "./Snake.svelte";

let host: HTMLElement;
let app: ReturnType<typeof mount>;
const onClose = vi.fn();

const text = () => host.querySelector(".message")?.textContent?.replace(/\s+/g, " ").trim() ?? null;
const headX = () => Number(host.querySelector(".head")!.getAttribute("x"));
function press(key: string) {
  document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  flushSync();
}
async function wait(ms: number) {
  await vi.advanceTimersByTimeAsync(ms);
  flushSync();
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
  vi.spyOn(Math, "random").mockReturnValue(0); // food in the top left corner, off the snake's way
  localStorage.clear();
  onClose.mockClear();
  tabs.set([]);
  addTab("s1", "build");
  setFocusedPane("s1");
  host = document.body.appendChild(document.createElement("div"));
  app = mount(Snake, { target: host, props: { onClose } });
  flushSync();
});
afterEach(async () => { await unmount(app); document.body.replaceChildren(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe("Snake", () => {
  it("waits for Space, then moves", async () => {
    const x = headX();
    await wait(500);
    expect(headX()).toBe(x);
    press(" ");
    await wait(135);
    expect(headX()).toBe(x + 1);
    expect(text()).toBeNull();
  });

  it("keeps its pace while keys are pressed", async () => {
    press(" ");
    await wait(100);
    press("ArrowUp");
    await wait(35);
    expect(Number(host.querySelector(".head")!.getAttribute("y"))).toBeCloseTo(7.05);
  });

  it("pauses when a command ends, and an arrow key does not go on", async () => {
    press(" ");
    reportCommandDone({ sessionId: "s1", exitCode: 1, durationMs: 134_000, command: "make" });
    flushSync();
    expect(text()).toContain("Paused build: Failed (exit 1) after 2 m 14 s");
    const x = headX();
    press("ArrowUp");
    await wait(500);
    expect(headX()).toBe(x);
    press(" ");
    expect(text()).toBeNull();
  });

  it("pauses when a program asks, also in the pane it covers", async () => {
    press(" ");
    programAsks("s1", "Allow this?");
    flushSync();
    expect(text()).toContain("build: Allow this?");
    press(" ");
    await bellRang("s1");
    flushSync();
    expect(text()).toContain("build: Needs your attention");
  });

  it("pauses when the window loses focus", () => {
    press(" ");
    window.dispatchEvent(new Event("blur"));
    flushSync();
    expect(text()).toContain("Paused");
  });

  it("ends at the wall and starts again", async () => {
    press(" ");
    await wait(5000);
    expect(text()).toContain("Game over");
    press(" ");
    expect(text()).toBeNull();
    expect(headX()).toBeCloseTo(6.05);
  });

  it("closes on Escape", () => {
    press("Escape");
    expect(onClose).toHaveBeenCalledOnce();
  });
});
