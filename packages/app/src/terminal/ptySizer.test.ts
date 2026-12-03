import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createPtySizer } from "./ptySizer.js";

const send = vi.fn();
beforeEach(() => { vi.useFakeTimers(); send.mockReset(); send.mockResolvedValue(undefined); });
afterEach(() => { vi.useRealTimers(); });

describe("flush", () => {
  it("sends the first size, and not a size that was already sent", () => {
    const s = createPtySizer(send);
    s.flush(80, 24);
    s.flush(80, 24);
    s.flush(100, 24);
    expect(send.mock.calls).toEqual([[80, 24], [100, 24]]);
  });

  it("sends a size again after a failed send", async () => {
    send.mockRejectedValueOnce(new Error("closed"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const s = createPtySizer(send);
    s.flush(80, 24);
    await vi.advanceTimersByTimeAsync(0);
    s.flush(80, 24);
    expect(send).toHaveBeenCalledTimes(2);
  });
});

describe("push", () => {
  it("sends the first change at once, then at most one size per interval, ending on the last", () => {
    const s = createPtySizer(send, 100);
    s.push(80, 24);
    for (let w = 81; w <= 89; w++) { vi.advanceTimersByTime(10); s.push(w, 24); }
    expect(send.mock.calls).toEqual([[80, 24]]);
    vi.advanceTimersByTime(100);
    expect(send.mock.calls).toEqual([[80, 24], [89, 24]]);
  });

  it("sends nothing when a drag ends on the size already sent", () => {
    const s = createPtySizer(send, 100);
    s.push(80, 24);
    vi.advanceTimersByTime(10); s.push(90, 24);
    vi.advanceTimersByTime(10); s.push(80, 24);
    vi.advanceTimersByTime(500);
    expect(send.mock.calls).toEqual([[80, 24]]);
  });

  it("an immediate flush replaces a waiting size", () => {
    const s = createPtySizer(send, 100);
    s.push(80, 24);
    vi.advanceTimersByTime(10); s.push(90, 24);
    s.flush(95, 30);
    vi.advanceTimersByTime(500);
    expect(send.mock.calls).toEqual([[80, 24], [95, 30]]);
  });

  it("cancel drops a waiting size", () => {
    const s = createPtySizer(send, 100);
    s.push(80, 24);
    vi.advanceTimersByTime(10); s.push(90, 24);
    s.cancel();
    vi.advanceTimersByTime(500);
    expect(send.mock.calls).toEqual([[80, 24]]);
  });
});
