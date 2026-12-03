import { describe, it, expect, vi, beforeEach } from "vitest";

const invoke = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...a: unknown[]) => invoke(...a), Channel: class {} }));

import { sessionWrite } from "./client.js";

beforeEach(() => { invoke.mockReset(); invoke.mockResolvedValue(undefined); });

describe("sessionWrite", () => {
  it("sends the bytes as the raw body and the session id as a header", async () => {
    const bytes = new Uint8Array([0, 104, 255]);
    await sessionWrite("session-3", bytes);
    expect(invoke).toHaveBeenCalledTimes(1);
    const [cmd, body, options] = invoke.mock.calls[0];
    expect(cmd).toBe("session_write");
    expect(body).toBe(bytes); // the same buffer, not a copy turned into a number array
    expect(Array.isArray(body)).toBe(false);
    expect(options).toEqual({ headers: { id: "session-3" } });
  });
});
