import { describe, it, expect, beforeEach } from "vitest";
import { createCommandTracker } from "./commandTracker.js";

const N = "n0nce";
let t = 0;
let feed: (data: string) => ReturnType<ReturnType<typeof createCommandTracker>>;

beforeEach(() => {
  t = 1000;
  const track = createCommandTracker(() => t);
  feed = (data) => track(data, N);
});

describe("createCommandTracker", () => {
  it("measures from the start mark and pairs the command with its exit code", () => {
    expect(feed("C")).toBeNull();
    t += 2500;
    expect(feed("A")).toBeNull();
    expect(feed(`E;${N};pnpm%20build`)).toBeNull();
    expect(feed(`ember-done;${N};1`)).toEqual({ exitCode: 1, durationMs: 2500, command: "pnpm build" });
  });

  it("uses the duration the shell sends (pwsh)", () => {
    feed(`E;${N};ls`);
    expect(feed(`ember-done;${N};0;1234`)).toEqual({ exitCode: 0, durationMs: 1234, command: "ls" });
  });

  it("carries nothing over to the next command", () => {
    feed("C");
    feed(`E;${N};one`);
    feed(`ember-done;${N};0`);
    expect(feed(`ember-done;${N};0`)).toEqual({ exitCode: 0, durationMs: null, command: null });
  });

  it("times the outer command when a shell inside it prints its own marks", () => {
    feed("C"); // bash
    t += 1000;
    for (const inner of ["A", "C", "A"]) feed(inner);
    t += 1000;
    expect(feed(`ember-done;${N};0`)?.durationMs).toBe(2000);
  });

  it("is not fooled by a mark without this session's nonce", () => {
    feed("C");
    t += 500;
    expect(feed("ember-done;wrong;0")).toBeNull();
    expect(feed("ember-done;0")).toBeNull();
    expect(feed("D;0")).toBeNull();
    expect(feed(`ember-done;${N};3`)?.durationMs).toBe(500);
  });
});
