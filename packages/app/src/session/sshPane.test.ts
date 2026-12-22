import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const create = vi.hoisted(() => vi.fn());
const close = vi.hoisted(() => vi.fn());
vi.mock("../ipc/client.js", () => ({ sessionCreate: create, sessionClose: close, sessionAck: vi.fn(async () => {}) }));

import { getOutputSink } from "../terminal/outputSink.js";
import { connectSshPane, forgetSshPane, isWaiting, keepsPane, spawnSshPane, sshExited } from "./sshPane.js";

let text = "";
/** Attaches a fake terminal, which gets what the pane already holds. */
function show(id: string) {
  text = "";
  getOutputSink(id)?.attach((b, done) => { text += new TextDecoder().decode(b); done(); });
}
const PROMPT = "prod-db is not connected. Press Enter to connect.";

beforeEach(() => {
  vi.useFakeTimers();
  create.mockReset().mockImplementation(async (o: { id: string }) => o.id);
  close.mockReset().mockResolvedValue(undefined);
});
afterEach(() => vi.useRealTimers());

describe("an SSH pane", () => {
  it("connects at once when the user opens it", async () => {
    const id = await spawnSshPane("prod-db", true);
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ id, profileId: "ssh:prod-db" }));
    expect(isWaiting(id)).toBe(false);
  });

  it("waits for Enter after a restore", async () => {
    const id = await spawnSshPane("prod-db", false);
    show(id);
    expect(create).not.toHaveBeenCalled();
    expect(isWaiting(id)).toBe(true);
    expect(text).toContain(PROMPT);
    await connectSshPane(id);
    expect(create).toHaveBeenCalledTimes(1);
    expect(isWaiting(id)).toBe(false);
  });

  it("starts one connection for a double Enter", async () => {
    const id = await spawnSshPane("prod-db", false);
    await Promise.all([connectSshPane(id), connectSshPane(id)]);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("stays after a drop, resets the screen and connects again under the same id", async () => {
    const id = await spawnSshPane("prod-db", true);
    show(id);
    expect(keepsPane(id, 255)).toBe(true);
    expect(keepsPane(id, -1)).toBe(true); // a drop on Windows
    sshExited({ session_id: id, code: 255 });
    expect(isWaiting(id)).toBe(true);
    // ssh's own last line may still be on its way.
    getOutputSink(id)?.push(new TextEncoder().encode("Connection reset"));
    vi.runAllTimers();
    expect(text.indexOf("Connection reset")).toBeLessThan(text.indexOf(PROMPT));
    expect(text).toContain("\x1b[?1049l");
    await connectSshPane(id);
    expect(create.mock.calls.map(([o]) => o.id)).toEqual([id, id]);
  });

  it("closes after a normal exit, whatever the last remote command returned", async () => {
    const id = await spawnSshPane("prod-db", true);
    for (const code of [0, 1, 130, 0xc000013a | 0]) expect(keepsPane(id, code)).toBe(false);
  });

  it("does not print the prompt when Enter came first", async () => {
    const id = await spawnSshPane("prod-db", true);
    show(id);
    sshExited({ session_id: id, code: 255 });
    await connectSshPane(id);
    vi.runAllTimers();
    expect(text).not.toContain(PROMPT);
  });

  it("shows why ssh could not start, and waits", async () => {
    create.mockRejectedValue("prod-db is not in ~/.ssh/config");
    const id = await spawnSshPane("prod-db", true);
    show(id);
    expect(text).toContain("prod-db is not in ~/.ssh/config");
    expect(text).toContain(PROMPT);
    expect(isWaiting(id)).toBe(true);
  });

  it("does not leave ssh running when the pane closed while it started", async () => {
    let ready = () => {};
    create.mockImplementation((o: { id: string }) => new Promise((r) => { ready = () => r(o.id); }));
    const id = await spawnSshPane("prod-db", false);
    const connecting = connectSshPane(id);
    forgetSshPane(id);
    ready();
    await connecting;
    expect(close).toHaveBeenCalledWith(id);
  });

  it("prints a saved name without its control characters", async () => {
    const id = await spawnSshPane("a\x1b]0;x\x07b", false);
    show(id);
    expect(text).not.toContain("\x1b]0");
  });

  it("leaves other panes alone", () => {
    expect(isWaiting("session-1")).toBe(false);
    expect(keepsPane("session-1", 255)).toBe(false);
    sshExited({ session_id: "session-1", code: 255 });
  });
});
