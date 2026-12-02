// @vitest-environment jsdom
// Drives a real xterm buffer (no renderer) through the same OSC 133 marks the shell hooks print, so
// the handler order, marker lines and the copy pipeline are checked together.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { Terminal } from "@xterm/xterm";

vi.mock("../ipc/client.js", () => ({ profileList: vi.fn(), sessionBusy: vi.fn() }));

import { profileList, sessionBusy } from "../ipc/client.js";
import { activeTabId, addTab, tabs, toasts } from "../stores/app.js";
import { forgetPane, markPaneBusy } from "../stores/paneBusy.js";
import { copyLastOutput, forgetPaneCapture } from "../session/copyLast.js";
import { setPaneNonce } from "../session/nonces.js";
import { attachPaneCapture } from "./paneCapture.js";

const NONCE = "n0nce";
const ST = "\x1b\\";
const A = `\x1b]133;A${ST}`;
const PWSH = `\x1b]133;ember-prompt${ST}`;
const C = `\x1b]133;C${ST}`;
const E = (cmd: string) => `\x1b]133;E;${NONCE};${encodeURIComponent(cmd)}${ST}`;

const writeText = vi.fn();
let term: Terminal;
const write = (s: string) => new Promise<void>((done) => term.write(s, done));
const copied = () => writeText.mock.calls.at(-1)?.[0] as string;

beforeEach(() => {
  tabs.set([]);
  activeTabId.set(null);
  toasts.set([]);
  forgetPane("s1");
  forgetPaneCapture("s1");
  writeText.mockReset().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  vi.mocked(profileList).mockReset().mockResolvedValue([]);
  vi.mocked(sessionBusy).mockReset().mockResolvedValue(false);
  addTab("s1", "bash", "bash", "git-bash");
  setPaneNonce("s1", NONCE);

  term = new Terminal({ cols: 40, rows: 10, scrollback: 1000, allowProposedApi: true });
  // Grid registers its own handler first and returns true; the capture handler must still see the marks.
  term.parser.registerOscHandler(133, () => true);
  attachPaneCapture(term, "s1");
});

describe("attachPaneCapture with a real xterm buffer", () => {
  it("copies the last command and its output from bash-style marks", async () => {
    await write(`${A}~/api $ cf workers list\r\n${C}Authentication error\r\n  Not logged in\r\n`);
    await write(`${A}${E("cf workers list")}~/api $ `);
    await copyLastOutput("s1", { raw: false });
    expect(copied()).toBe("Shell\n$ cf workers list\nAuthentication error\n  Not logged in");
  });

  it("works with the pwsh prompt mark, which carries no busy state", async () => {
    await write(`${PWSH}PS C:\\api> Get-Thing\r\nboom\r\n`);
    await write(`${PWSH}${E("Get-Thing")}PS C:\\api> `);
    await copyLastOutput("s1", { raw: false });
    expect(copied()).toBe("Shell\n$ Get-Thing\nboom");
  });

  it("skips empty Enter presses and keeps a long wrapped line in one piece", async () => {
    const url = "https://dash.cloudflare.com/login/with/a/really/long/path/that/wraps";
    await write(`${A}~ $ cf login\r\n${url}\r\n`);
    await write(`${A}${E("cf login")}~ $ \r\n${A}~ $ \r\n${A}~ $ `);
    await copyLastOutput("s1", { raw: false });
    expect(copied()).toBe(`Shell\n$ cf login\n${url}`);
  });

  it("skips empty Enter presses under a three-line prompt like Git Bash's default", async () => {
    const prompt = (cmd?: string) => `${A}${cmd ? E(cmd) : ""}\r\n\x1b[32muser@pc MINGW64 ~/api\x1b[0m\r\n$ `;
    await write(`${prompt()}cf login\r\n${C}Opening…\r\n`);
    await write(`${prompt("cf login")}\r\n`);
    await write(`${prompt()}\r\n`);
    await write(`${prompt()}\r\n`);
    await write(prompt());
    await copyLastOutput("s1", { raw: false });
    expect(copied()).toBe("Shell\n$ cf login\nOpening…");
  });

  it("copies from the last prompt while the shell says a command is running", async () => {
    await write(`${A}~ $ cf login\r\n${C}Opening browser…\r\n`);
    markPaneBusy("s1", true);
    await copyLastOutput("s1", { raw: false });
    expect(copied()).toBe("Shell\n~ $ cf login\nOpening browser…");
  });

  it("ignores a command mark that does not carry this session's nonce", async () => {
    await write(`${A}~ $ ls\r\nout\r\n${A}\x1b]133;E;wrong;evil${ST}~ $ `);
    await copyLastOutput("s1", { raw: false });
    expect(copied()).toBe("Shell\n~ $ ls\nout");
  });

  it("falls back to the screen when the shell prints no marks, and tells the user", async () => {
    await write("C:\\api>dir\r\nfile.txt\r\n");
    await copyLastOutput("s1", { raw: false });
    expect(copied()).toBe("Shell\nC:\\api>dir\nfile.txt");
    expect(writeText).toHaveBeenCalledTimes(1);
  });
});
