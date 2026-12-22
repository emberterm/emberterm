// @vitest-environment jsdom
// Drives a real xterm buffer (no renderer) through the same OSC 133 marks the shell hooks print, so
// the handler order, marker lines and the copy pipeline are checked together.
import { describe, it, expect, vi, beforeEach, type MockInstance } from "vitest";
import { get } from "svelte/store";
import { Terminal } from "@xterm/xterm";

vi.mock("../ipc/client.js", () => ({ profileList: vi.fn(), sessionBusy: vi.fn() }));

import { profileList, sessionBusy } from "../ipc/client.js";
import { activeTabId, addTab, tabs, toasts } from "../stores/app.js";
import { forgetPane, markPaneBusy } from "../stores/paneBusy.js";
import { copyLastOutput, forgetPaneCapture, jumpPrompt } from "../session/copyLast.js";
import { setPaneNonce } from "../session/nonces.js";
import { onCommandDone, type CommandDone } from "../stores/commandDone.js";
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

  it("keeps output that has no final newline, under a three-line and a one-line prompt", async () => {
    const body = '{"error":"unauthorized"}';
    await write(`${A}~ $ curl -s x\r\n${C}${body}`);
    await write(`${A}${E("curl -s x")}\r\nuser@pc ~\r\n$ `);
    await copyLastOutput("s1", { raw: false });
    expect(copied()).toBe(`Shell\n$ curl -s x\n${body}`);

    await write(`curl -s x\r\n${C}${body}${A}${E("curl -s x")}~ $ `);
    await copyLastOutput("s1", { raw: false });
    expect(copied()).toBe(`Shell\n$ curl -s x\n${body}`);
  });

  it("keeps a long unterminated body that wrapped over two rows", async () => {
    const body = '{"error":"unauthorized","message":"' + "x".repeat(40) + '"}';
    await write(`${A}~ $ curl -s x\r\n${C}${body}`);
    await write(`${A}${E("curl -s x")}\r\nuser@pc ~\r\n$ `);
    await copyLastOutput("s1", { raw: false });
    expect(copied()).toBe(`Shell\n$ curl -s x\n${body}`);
  });

  it("returns the newest run of a repeated command that the shell did not report", async () => {
    await write(`${A}~ $ cf w\r\n${C}FIRST\r\n`);
    await write(`${A}${E("cf w")}~ $ cf w\r\n${C}SECOND\r\n`);
    await write(`${A}~ $ `);
    await copyLastOutput("s1", { raw: false });
    expect(copied()).toBe("Shell\n~ $ cf w\nSECOND");
  });

  it("still finds the command after thirty empty Enters", async () => {
    const prompt = (cmd?: string) => `${A}${cmd ? E(cmd) : ""}\r\n\x1b[32muser@pc ~/api\x1b[0m\r\n$ `;
    await write(`${prompt()}cf login\r\n${C}Opening…\r\n${prompt("cf login")}`);
    for (let i = 0; i < 30; i++) await write(`\r\n${prompt()}`);
    await copyLastOutput("s1", { raw: false });
    expect(copied()).toBe("Shell\n$ cf login\nOpening…");
  });

  it("copies the screen, and says so, on a fresh pane where only Enter was pressed", async () => {
    const prompt = `${A}\r\nuser@pc ~\r\n$ `;
    await write(`${prompt}\r\n${prompt}`);
    await copyLastOutput("s1", { raw: false });
    expect(get(toasts)[0].message.startsWith("No command marks here")).toBe(true);
  });

  it("copies from the last prompt while the shell says a command is running", async () => {
    await write(`${A}~ $ cf login\r\n${C}Opening browser…\r\n`);
    markPaneBusy("s1", true);
    await copyLastOutput("s1", { raw: false });
    expect(copied()).toBe("Shell\n~ $ cf login\nOpening browser…");
  });

  it("ignores a command mark that does not carry this session's nonce", async () => {
    await write(`${A}~ $ ls\r\n${C}out\r\n${A}\x1b]133;E;wrong;evil${ST}~ $ `);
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

describe("finished commands", () => {
  it("are reported once per command, with the pane, and not for a forged mark", async () => {
    const seen: CommandDone[] = [];
    const off = onCommandDone((d) => seen.push(d));
    await write(`${A}~ $ false\r\n${C}\x1b]133;ember-done;wrong;0${ST}`);
    await write(`${A}${E("false")}\x1b]133;ember-done;${NONCE};1${ST}~ $ \r\n${A}~ $ `);
    off();
    expect(seen).toEqual([{ sessionId: "s1", exitCode: 1, durationMs: expect.any(Number), command: "false" }]);
  });
});

describe("failed commands", () => {
  const D = (code: number) => `\x1b]133;ember-done;${NONCE};${code}${ST}`;
  const run = (cmd: string, code: number, out = "out") => write(`${cmd}\r\n${C}${out}\r\n${A}${E(cmd)}${D(code)}~ $ `);
  /** The rows that carry a mark. */
  const marked = () => decorate.mock.calls.map(([o]) => o.marker.line).filter((l) => l >= 0);
  let decorate: MockInstance<Terminal["registerDecoration"]>;

  beforeEach(async () => {
    decorate = vi.spyOn(term, "registerDecoration");
    await write(`${A}~ $ `);
  });

  it("are marked on the row they were typed on, and only they are", async () => {
    await run("true", 0);
    await run("false", 1);
    await run("sleep 9", 130); // Ctrl+C
    expect(marked()).toEqual([2]);
    expect(term.buffer.active.getLine(2)?.translateToString(true)).toBe("~ $ false");
  });

  it("keep their mark on the same command after the pane is resized", async () => {
    await write("\r\n".repeat(3) + `${A}~ $ `);
    await run("echo a long command that has to wrap when narrow; false", 1);
    await run("exit 3", 3);
    term.resize(20, 10);
    const rows = marked().map((l) => term.buffer.active.getLine(l)?.translateToString(true));
    expect(rows).toEqual(["~ $ echo a long comm", "~ $ exit 3"]);
  });

  it("lose it when the screen is cleared", async () => {
    await run("false", 1);
    await write(`\x1b[H\x1b[2J\x1b[3J${A}~ $ `);
    expect(marked()).toEqual([]);
  });
});

describe("jumping between prompts", () => {
  const block = (cmd: string) => `${cmd}\r\n${C}${"line\r\n".repeat(12)}${A}${E(cmd)}~ $ `;
  const top = () => term.buffer.active.getLine(term.buffer.active.viewportY)?.translateToString(true);

  beforeEach(async () => {
    // An unopened terminal has no viewport to scroll, so move the buffer's view directly.
    const { buffer } = (term as unknown as { _core: { _bufferService: { buffer: { ydisp: number; ybase: number } } } })._core._bufferService;
    vi.spyOn(term, "scrollToLine").mockImplementation((line) => { buffer.ydisp = Math.min(line, buffer.ybase); });
    vi.spyOn(term, "scrollToBottom").mockImplementation(() => { buffer.ydisp = buffer.ybase; });
    await write(`${A}~ $ ${block("one")}${block("two")}${block("three")}`);
  });

  it("scrolls to the previous and the next one", () => {
    jumpPrompt("prev");
    expect(top()).toBe("~ $ three");
    jumpPrompt("prev");
    expect(top()).toBe("~ $ two");
    jumpPrompt("next");
    expect(top()).toBe("~ $ three");
  });

  it("returns to the end after the last one", () => {
    jumpPrompt("prev");
    jumpPrompt("next");
    jumpPrompt("next");
    expect(term.buffer.active.viewportY).toBe(term.buffer.active.baseY);
  });

  it("does nothing in a full-screen program", async () => {
    await write("\x1b[?1049h");
    const decorate = vi.spyOn(term, "registerDecoration");
    jumpPrompt("prev");
    expect(decorate).not.toHaveBeenCalled();
  });

  it("says so once when the shell marks no prompts", async () => {
    await write("\x1bc");
    jumpPrompt("prev");
    jumpPrompt("prev"); // a held key repeats
    expect(get(toasts).map((t) => t.message)).toEqual(["No prompts to jump to here"]);
  });
});
