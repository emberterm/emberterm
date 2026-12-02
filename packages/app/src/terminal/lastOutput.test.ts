import { describe, it, expect } from "vitest";
import {
  MAX_LINES,
  MAX_MARKS,
  capLines,
  createPromptMarks,
  formatCopy,
  readLines,
  splitCommand,
  type BufferLike,
  type MarkerLike,
} from "./lastOutput.js";

type Row = string | { text: string; wrapped?: boolean };

/** A minimal buffer: row `y` is `rows[y]`, the cursor is on `cursorLine`. */
function fakeBuffer(rows: Row[], cursorLine = rows.length - 1): BufferLike {
  const norm = rows.map((r) => (typeof r === "string" ? { text: r, wrapped: false } : { text: r.text, wrapped: !!r.wrapped }));
  return {
    length: norm.length,
    baseY: 0,
    cursorY: cursorLine,
    getLine: (y) => {
      const row = norm[y];
      if (!row) return undefined;
      return {
        isWrapped: row.wrapped,
        translateToString: (trimRight, start = 0, end) => {
          const text = row.text.slice(start, end);
          return trimRight ? text.trimEnd() : text;
        },
      };
    },
  };
}

function fakeMarker(line: number): MarkerLike & { line: number; isDisposed: boolean } {
  return {
    line,
    isDisposed: false,
    dispose() {
      this.line = -1;
      this.isDisposed = true;
    },
  };
}

const numbered = (n: number) => Array.from({ length: n }, (_, i) => `r${i}`);

describe("readLines", () => {
  it("returns the rows in [from, to) as lines", () => {
    expect(readLines(fakeBuffer(["a", "b", "c"]), 0, 2)).toEqual(["a", "b"]);
  });

  it("joins a wrapped row to the line before it and trims only the end of the logical line", () => {
    const buf = fakeBuffer(["abc", { text: "def  ", wrapped: true }, "ab ", { text: "cd", wrapped: true }]);
    expect(readLines(buf, 0, 4)).toEqual(["abcdef", "ab cd"]);
  });

  it("drops trailing blank lines and skips rows that do not exist", () => {
    expect(readLines(fakeBuffer(["a", "b", "", "  "]), 0, 10)).toEqual(["a", "b"]);
  });
});

describe("readLines with partial first and last rows", () => {
  it("reads the last row only up to toCol and the first row only from fromCol", () => {
    const buf = fakeBuffer(['{"error":"nope"}u@pc $ ', "x"]);
    expect(readLines(buf, 0, 0, { toCol: 16 })).toEqual(['{"error":"nope"}']);
    expect(readLines(buf, 0, 2, { fromCol: 16 })).toEqual(["u@pc $", "x"]);
  });

  it("joins a wrapped last row to the line above it", () => {
    const buf = fakeBuffer(["a".repeat(10), { text: "bbbu@pc $ ", wrapped: true }]);
    expect(readLines(buf, 0, 1, { toCol: 3 })).toEqual(["a".repeat(10) + "bbb"]);
  });
});

describe("splitCommand", () => {
  it("drops everything up to and including the line that ends with the command", () => {
    const lines = ["~/api main $ cf workers list", "✖ Authentication error"];
    expect(splitCommand(lines, "cf workers list")).toEqual({ command: "cf workers list", output: ["✖ Authentication error"] });
  });

  it("finds the command after a multi-line prompt", () => {
    const lines = ["~/tools main", "$ cf login", "Opening…"];
    expect(splitCommand(lines, "cf login")).toEqual({ command: "cf login", output: ["Opening…"] });
  });

  it("keeps every line and reports no command when it is unknown or not found", () => {
    const lines = ["~/api $ ls", "a"];
    expect(splitCommand(lines, null)).toEqual({ command: null, output: lines });
    expect(splitCommand(lines, "pwd")).toEqual({ command: null, output: lines });
  });
});

describe("capLines", () => {
  it("leaves up to 300 lines alone", () => {
    expect(capLines(numbered(300))).toEqual(numbered(300));
  });

  it("keeps the first 40 and last 260, with a marker between", () => {
    const out = capLines(numbered(301));
    expect(out).toHaveLength(MAX_LINES + 1);
    expect(out.slice(0, 40)).toEqual(numbered(301).slice(0, 40));
    expect(out[40]).toBe("… 1 line omitted …");
    expect(out.slice(41)).toEqual(numbered(301).slice(41));
  });

  it("cuts a line longer than 4000 characters and says how much was left out", () => {
    expect(capLines(["x".repeat(4001)])).toEqual(["x".repeat(4000) + "… (1 more character)"]);
    expect(capLines(["y".repeat(5000)])[0].endsWith("… (1000 more characters)")).toBe(true);
  });

  it("counts the omitted lines", () => {
    expect(capLines(numbered(500))[40]).toBe("… 200 lines omitted …");
  });
});

describe("formatCopy", () => {
  it("writes the header, the command, then the output", () => {
    expect(formatCopy("Git Bash · ~/api", "cf workers list", ["x", "y"])).toBe("Git Bash · ~/api\n$ cf workers list\nx\ny");
  });

  it("has no command line when the command is unknown, and no trailing newline without output", () => {
    expect(formatCopy("h", null, ["x"])).toBe("h\nx");
    expect(formatCopy("h", "ls", [])).toBe("h\n$ ls");
  });
});

describe("createPromptMarks().capture", () => {
  const rows = ["old", "old2", "~/api $ cf workers list", "✖ err", "  not logged in", "  req id", "~/api $ "];

  it("returns the span between the last two prompt marks with the command the shell reported", () => {
    const marks = createPromptMarks();
    marks.add(fakeMarker(2));
    marks.add(fakeMarker(6));
    marks.setCommand("cf workers list");
    expect(marks.capture(fakeBuffer(rows), false)).toEqual({
      mode: "marks",
      command: "cf workers list",
      lines: ["~/api $ cf workers list", "✖ err", "  not logged in", "  req id"],
    });
  });

  it("skips prompts where Enter was pressed on an empty line", () => {
    const marks = createPromptMarks();
    marks.add(fakeMarker(2));
    marks.add(fakeMarker(6));
    marks.setCommand("cf workers list");
    marks.add(fakeMarker(7));
    marks.add(fakeMarker(8));
    const buf = fakeBuffer([...rows, "~/api $ ", "~/api $ "]);
    const got = marks.capture(buf, false);
    expect(got.mode).toBe("marks");
    expect(got.command).toBe("cf workers list");
    expect(got.lines).toHaveLength(4);
  });

  it("skips empty prompts that are several lines tall once the shell has reported a command", () => {
    const marks = createPromptMarks();
    marks.add(fakeMarker(0));
    marks.add(fakeMarker(4)); // span 0..3 is "cf login" and its output
    marks.setCommand("cf login");
    marks.add(fakeMarker(7)); // empty Enter under a three-line prompt: no command reported
    marks.add(fakeMarker(10));
    const rows = ["", "u@pc ~", "$ cf login", "out", "", "u@pc ~", "$ ", "", "u@pc ~", "$ ", "", "u@pc ~", "$ "];
    const got = marks.capture(fakeBuffer(rows), false);
    expect(got.command).toBe("cf login");
    expect(got.lines).toEqual(["", "u@pc ~", "$ cf login", "out"]);
  });

  it("returns the span of a command the shell ran but did not report (repeat ignored by HISTCONTROL)", () => {
    const marks = createPromptMarks();
    marks.add(fakeMarker(0));
    marks.noteRan(); // the shell printed 133;C: something ran in the span that follows
    marks.add(fakeMarker(3));
    marks.add(fakeMarker(6)); // an empty Enter: nothing ran
    const got = marks.capture(fakeBuffer(["$ ls", "a", "b", "$ ", "x", "y", "$ "]), false);
    expect(got).toEqual({ mode: "marks", command: null, lines: ["$ ls", "a", "b"] });
  });

  it("falls back when no span ran a command, however tall the prompts are", () => {
    const marks = createPromptMarks();
    marks.add(fakeMarker(0));
    marks.add(fakeMarker(3));
    expect(marks.capture(fakeBuffer(["", "u@pc ~", "$ ", "", "u@pc ~", "$ "]), false).mode).toBe("fallback");
  });

  it("still finds the command after more empty Enters than there are marks kept elsewhere", () => {
    const marks = createPromptMarks();
    marks.add(fakeMarker(0));
    marks.add(fakeMarker(2));
    marks.setCommand("ls");
    for (let i = 0; i < 40; i++) marks.add(fakeMarker(3 + i));
    const rows = ["$ ls", "a", ...Array.from({ length: 41 }, () => "$ ")];
    expect(marks.capture(fakeBuffer(rows), false).command).toBe("ls");
  });

  it("keeps output that was not ended by a newline (the next prompt starts on the same row)", () => {
    const marks = createPromptMarks();
    marks.add(fakeMarker(0));
    marks.add(fakeMarker(1), 16); // the cursor was at column 16 when the prompt mark arrived
    marks.setCommand("curl x");
    const buf = fakeBuffer(["u@pc $ curl x", '{"error":"nope"}u@pc $ ']);
    expect(marks.capture(buf, false).lines).toEqual(["u@pc $ curl x", '{"error":"nope"}']);
  });

  it("starts the running span after the output that came before the prompt on the same row", () => {
    const marks = createPromptMarks();
    marks.add(fakeMarker(0));
    marks.add(fakeMarker(1), 16);
    const buf = fakeBuffer(["u@pc $ curl x", '{"error":"nope"}u@pc $ sleep 5'], 1);
    expect(marks.capture(buf, true).lines).toEqual(["u@pc $ sleep 5"]);
  });

  it("keeps a one-line span when the shell reported its command (cd has no output)", () => {
    const marks = createPromptMarks();
    marks.add(fakeMarker(0));
    marks.add(fakeMarker(1));
    marks.setCommand("cd api");
    expect(marks.capture(fakeBuffer(["~ $ cd api", "~/api $ "]), false)).toEqual({ mode: "marks", command: "cd api", lines: ["~ $ cd api"] });
  });

  it("joins a wrapped row inside the span into one line", () => {
    const marks = createPromptMarks();
    marks.add(fakeMarker(0));
    marks.add(fakeMarker(3));
    marks.setCommand("cmd");
    const buf = fakeBuffer(["~ $ cmd", "https://a", { text: "b/c", wrapped: true }, "~ $ "]);
    expect(marks.capture(buf, false).lines).toEqual(["~ $ cmd", "https://ab/c"]);
  });

  it("falls back to the last 300 rows up to the cursor with no markers", () => {
    const got = createPromptMarks().capture(fakeBuffer(numbered(400)), false);
    expect(got.mode).toBe("fallback");
    expect(got.command).toBeNull();
    expect(got.lines).toEqual(numbered(400).slice(100));
  });

  it("falls back with one marker, with only disposed markers, and ignores add(undefined)", () => {
    const one = createPromptMarks();
    one.add(fakeMarker(1));
    one.add(undefined);
    expect(one.capture(fakeBuffer(["a", "b", "c"]), false).mode).toBe("fallback");

    const gone = createPromptMarks();
    const m1 = fakeMarker(0);
    const m2 = fakeMarker(2);
    gone.add(m1);
    gone.add(m2);
    m1.dispose();
    m2.dispose();
    expect(gone.capture(fakeBuffer(["a", "b", "c"]), false).mode).toBe("fallback");
  });

  it("ignores a disposed marker in the middle and uses the nearest two live ones", () => {
    const marks = createPromptMarks();
    const middle = fakeMarker(4);
    marks.add(fakeMarker(1));
    marks.add(middle);
    marks.add(fakeMarker(7));
    marks.setCommand("x");
    middle.dispose();
    const got = marks.capture(fakeBuffer(numbered(8)), false);
    expect(got.mode).toBe("marks");
    expect(got.command).toBe("x");
    expect(got.lines).toEqual(numbered(8).slice(1, 7));
  });

  it("while a command runs, copies from the newest prompt to the cursor row, inclusive", () => {
    const marks = createPromptMarks();
    marks.add(fakeMarker(3));
    marks.add(fakeMarker(9));
    expect(marks.capture(fakeBuffer(numbered(15), 14), true)).toEqual({
      mode: "marks",
      command: null,
      lines: numbered(15).slice(9, 15),
    });
  });

  it("disposes the oldest marker past the limit", () => {
    const marks = createPromptMarks();
    const all = Array.from({ length: MAX_MARKS + 1 }, (_, i) => fakeMarker(i));
    all.forEach((m) => marks.add(m));
    expect(all[0].isDisposed).toBe(true);
    expect(all[1].isDisposed).toBe(false);
  });
});
