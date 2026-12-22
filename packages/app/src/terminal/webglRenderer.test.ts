import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Terminal } from "@xterm/xterm";

const addons: FakeAddon[] = [];

class FakeAddon {
  disposed = 0;
  lose: () => void = () => {};
  constructor() { addons.push(this); }
  onContextLoss(cb: () => void) { this.lose = cb; }
  dispose() { this.disposed++; }
}

vi.mock("@xterm/addon-webgl", () => ({ WebglAddon: FakeAddon }));

const { attachWebgl } = await import("./webglRenderer.js");

function fakeTerm(loadAddon: (a: unknown) => void = () => {}) {
  return { loadAddon: vi.fn(loadAddon) } as unknown as Terminal;
}

describe("attachWebgl", () => {
  beforeEach(() => { addons.length = 0; });

  it("loads the addon and disposes it on detach", () => {
    const term = fakeTerm();
    const detach = attachWebgl(term);
    expect(term.loadAddon).toHaveBeenCalledWith(addons[0]);
    detach();
    expect(addons[0].disposed).toBe(1);
  });

  it("falls back to the DOM renderer when WebGL cannot start", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const detach = attachWebgl(fakeTerm(() => { throw new Error("no webgl2"); }));
    expect(addons[0].disposed).toBe(1);
    expect(warn).toHaveBeenCalled();
    detach();
    expect(addons[0].disposed).toBe(1);
    warn.mockRestore();
  });

  it("disposes the addon once when the context is lost", () => {
    const detach = attachWebgl(fakeTerm());
    addons[0].lose();
    expect(addons[0].disposed).toBe(1);
    detach();
    expect(addons[0].disposed).toBe(1);
  });
});

const { showWithWebgl, dropWebgl, hideWebgl, KEPT_CONTEXTS } = await import("./webglRenderer.js");

describe("showWithWebgl", () => {
  const live: Terminal[] = [];
  const show = (t: Terminal) => { if (!live.includes(t)) live.push(t); showWithWebgl(t); };
  beforeEach(() => { live.splice(0).forEach(dropWebgl); addons.length = 0; });

  it("reuses a pane's context when it is shown again", () => {
    const term = fakeTerm();
    show(term);
    show(term);
    expect(term.loadAddon).toHaveBeenCalledTimes(1);
    expect(addons[0].disposed).toBe(0);
  });

  it("keeps only the most recently shown panes, giving back the least recently shown", () => {
    const terms = Array.from({ length: KEPT_CONTEXTS }, () => fakeTerm());
    terms.forEach((t) => { show(t); hideWebgl(t); });
    show(terms[0]); // shown again: now the most recent
    show(fakeTerm());
    expect(addons[0].disposed).toBe(0);
    expect(addons[1].disposed).toBe(1);
    expect(addons.filter((a) => a.disposed === 0)).toHaveLength(KEPT_CONTEXTS);
  });

  it("never takes the context of a pane that is on screen", () => {
    const terms = Array.from({ length: KEPT_CONTEXTS + 2 }, () => fakeTerm());
    terms.forEach(show);
    expect(addons).toHaveLength(KEPT_CONTEXTS); // the others stay with the DOM renderer
    expect(addons.some((a) => a.disposed)).toBe(false);
    hideWebgl(terms[0]);
    show(terms.at(-1)!);
    expect(addons.map((a) => a.disposed)).toEqual([1, ...Array(KEPT_CONTEXTS).fill(0)]);
  });

  it("starts a new context after the GPU dropped the old one", () => {
    const term = fakeTerm();
    show(term);
    addons[0].lose();
    show(term);
    expect(term.loadAddon).toHaveBeenCalledTimes(2);
    expect(addons[1].disposed).toBe(0);
  });

  it("tries again on the next show when WebGL could not start", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const term = fakeTerm(() => { throw new Error("no webgl2"); });
    show(term);
    show(term);
    expect(term.loadAddon).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });

  it("gives the context back when the pane goes away", () => {
    const term = fakeTerm();
    show(term);
    dropWebgl(term);
    expect(addons[0].disposed).toBe(1);
  });
});
