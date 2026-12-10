import { describe, it, expect } from "vitest";
import { HISTORY_MAX, appendCommand, shouldRecord } from "./history.js";

describe("shouldRecord", () => {
  it("accepts an ordinary command", () => {
    expect(shouldRecord("ls")).toBe(true);
    expect(shouldRecord("echo token")).toBe(true);
  });
  it("rejects empty, leading-space, multi-line and oversize commands", () => {
    for (const c of ["", "   ", " ls", "a\nb", "x".repeat(1001)]) expect(shouldRecord(c)).toBe(false);
  });
  it("accepts a command at the length limit", () => {
    expect(shouldRecord("x".repeat(1000))).toBe(true);
  });
  it("rejects commands that look like they carry a secret", () => {
    for (const c of [
      "export TOKEN=abc",
      "curl -H 'Authorization: Bearer x'",
      "PASSWORD=1 ./run",
      "set api_key=1",
      "echo secret: 1",
    ]) expect(shouldRecord(c)).toBe(false);
  });
  it("rejects common secret shapes the keyword check alone missed (#87)", () => {
    for (const c of [
      "export AWS_SECRET_ACCESS_KEY=abcd1234",
      "export GITHUB_TOKEN_RW=x",
      "git clone https://user:hunter22@example.com/repo.git",
      "curl -u user:hunter22 https://example.com",
      "curl --user=user:hunter22 https://example.com",
      "mysql --password hunter22",
      'ConvertTo-SecureString "hunter22" -AsPlainText -Force',
      "export KEY=AbCdEfGhIjKlMnOpQrStUvWxYz0123456789",
    ]) expect(shouldRecord(c), c).toBe(false);
  });
  it("still records ordinary commands with hashes, long paths and flags", () => {
    for (const c of [
      "git show 3f2a9c1d4e5b6a7c8d9e0f1a2b3c4d5e6f7a8b9c",
      "git push -u origin main",
      "docker run -u 1000:1000 -p 8080:80 nginx",
      "ssh -p 2222 me@example.com",
      "cd /d/code/projects/emberterm/packages/desktop/src/terminal/a_really_long_folder_name_for_fixtures",
      "curl https://example.com/api?page=2",
      "mysql -u root",
    ]) expect(shouldRecord(c), c).toBe(true);
  });
});

describe("appendCommand", () => {
  it("appends the newest last", () => {
    expect(appendCommand(["a"], "b")).toEqual(["a", "b"]);
  });
  it("drops a consecutive duplicate but keeps a later repeat", () => {
    expect(appendCommand(["a", "b"], "b")).toEqual(["a", "b"]);
    expect(appendCommand(["a", "b"], "a")).toEqual(["a", "b", "a"]);
  });
  it("keeps only the newest max entries", () => {
    const full = Array.from({ length: HISTORY_MAX }, (_, i) => `c${i}`);
    const next = appendCommand(full, "new");
    expect(next).toHaveLength(HISTORY_MAX);
    expect(next[0]).toBe("c1");
    expect(next.at(-1)).toBe("new");
  });
  it("trims an over-long input list", () => {
    const long = Array.from({ length: 15 }, (_, i) => `c${i}`);
    expect(appendCommand(long, "new")).toHaveLength(HISTORY_MAX);
  });
});
