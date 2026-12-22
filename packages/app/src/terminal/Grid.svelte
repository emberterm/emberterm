<script lang="ts">
  import { untrack } from "svelte";
  import { get } from "svelte/store";
  import { Terminal } from "@xterm/xterm";
  import { FitAddon } from "@xterm/addon-fit";
  import { WebLinksAddon } from "@xterm/addon-web-links";
  import { SearchAddon } from "@xterm/addon-search";
  import FindBar from "./FindBar.svelte";
  import TermMenu from "./TermMenu.svelte";
  import { sessionWrite, sessionResize } from "../ipc/client.js";
  import { onSessionExit } from "../ipc/events.js";
  import { activeTheme } from "../theme/store.js";
  import { fontConfig } from "../theme/fontStore.js";
  import { getOutputSink } from "./outputSink.js";
  import { openExternalLink } from "./links.js";
  import { showWithWebgl, hideWebgl, dropWebgl } from "./webglRenderer.js";
  import { createPtySizer, type PtySizer } from "./ptySizer.js";
  import { terminalConfig } from "../stores/terminalConfigStore.js";
  import { terminalPadding } from "../theme/paddingStore.js";
  import { parseOsc7, parseOsc52, parseOsc133, parseOsc133Command } from "../utils/osc.js";
  import { markPaneBusy, forgetPane } from "../stores/paneBusy.js";
  import { getPaneNonce, forgetPaneNonce } from "../session/nonces.js";
  import { connectSshPane, forgetSshPane, isWaiting, keepsPane } from "../session/sshPane.js";
  import { activePaneIds, pushToast } from "../stores/app.js";
  import { isCopyChord, isPasteChord, isFindChord, isShiftEnter, keyGoesToProgram, SHIFT_ENTER, IS_MAC } from "./termKeys.js";
  import { shortcutFor } from "../utils/shortcuts.js";
  import { playBell } from "../utils/bell.js";
  import { registerPreviewLinks } from "./previewLinks.js";
  import { attachPaneCapture } from "./paneCapture.js";
  import { attachPaneNotify } from "./paneNotify.js";
  import { attention } from "../stores/attention.js";
  import { copySelection, pasteClipboard } from "./termClipboard.js";
  import { copyLastOutput, forgetPaneCapture } from "../session/copyLast.js";

  // ── Props ────────────────────────────────────────────────────────────────

  interface Props {
    sessionId: string;
    active: boolean;
    /** This pane has the keyboard: the focused one of the shown tab. */
    focused: boolean;
    onExit?: (code: number) => void;
    onResize?: (cols: number, rows: number) => void;
    onCwd?: (cwd: string) => void;
    onCommand?: (cmd: string) => void;
    onTitle?: (title: string) => void;
    onPreview?: (rawPath: string) => void;
  }

  let { sessionId, active, focused, onExit, onResize, onCwd, onCommand, onTitle, onPreview }: Props = $props();

  // ── Terminal instance ────────────────────────────────────────────────────

  let container: HTMLDivElement;
  // Props resolve through the $tabs each-item, so reading them directly in an effect re-runs it on
  // every tab update. $derived memoises primitives: effects below re-run only on a real change.
  const paneActive = $derived(active);
  const paneFocused = $derived(focused);
  const paneSession = $derived(sessionId);
  let term = $state<Terminal | undefined>(undefined);
  /** Exposed so the font-change effect can call fitAddon.fit() after resize. */
  let fa = $state<FitAddon | undefined>(undefined);
  /** Sends the grid size to the PTY; the font, padding and tab-shown effects below share it. */
  let ptySizer: PtySizer | undefined;
  let searchAddon = $state<SearchAddon | undefined>(undefined);
  // One notice per pane, so a program that keeps asking cannot flood the toasts.
  let osc52Warned = false;
  let findOpen = $state(false);
  let menu = $state<{ x: number; y: number } | null>(null);

  $effect(() => {
    // Read once, untracked: a tracked read here re-ran this effect (tearing the
    // terminal down) on every $tabs update, because props resolve through the store.
    const sid = untrack(() => sessionId);
    let mounted = true;
    let unlistenExit: (() => void) | undefined;
    let resizeObserver: ResizeObserver | undefined;
    const sizer = createPtySizer(async (cols, rows) => { if (!isWaiting(sid)) await sessionResize(sid, cols, rows); });
    ptySizer = sizer;

    (async () => {
      const cfg = get(fontConfig);
      const tc = get(terminalConfig);
      const baseTheme = get(activeTheme).xterm;
      const t = new Terminal({
        allowProposedApi: true,
        allowTransparency: true,
        fontFamily: cfg.fontFamily,
        fontSize: cfg.fontSize,
        lineHeight: cfg.lineHeight,
        cursorBlink: tc.cursorBlink,
        drawBoldTextInBrightColors: tc.boldInBright,
        cursorStyle: tc.cursorStyle as "block" | "bar" | "underline",
        scrollback: tc.scrollbackLines,
        theme: { ...baseTheme },
      });

      const fitAddon = new FitAddon();
      fa = fitAddon;
      t.loadAddon(fitAddon);
      t.loadAddon(new WebLinksAddon(openExternalLink));
      const search = new SearchAddon();
      t.loadAddon(search);
      searchAddon = search;

      t.open(container);
      registerPreviewLinks(t, (raw) => onPreview?.(raw));
      t.parser.registerOscHandler(7, (data) => {
        const cwd = parseOsc7(data);
        if (cwd) onCwd?.(cwd);
        return true;
      });
      t.parser.registerOscHandler(52, (data) => {
        const text = parseOsc52(data);
        if (text === null) return true;
        if (!get(terminalConfig).osc52Clipboard) {
          if (!osc52Warned) pushToast("A program tried to set the clipboard. Allow it in Settings → Terminal.");
          osc52Warned = true;
          return true;
        }
        navigator.clipboard.writeText(text).catch(console.error);
        pushToast(`A program copied ${text.length} characters to the clipboard`);
        return true;
      });
      t.parser.registerOscHandler(133, (data) => {
        const busy = parseOsc133(data);
        if (busy !== null) markPaneBusy(sid, busy);
        const cmd = parseOsc133Command(data, getPaneNonce(sid) ?? "");
        if (cmd !== null) onCommand?.(cmd);
        return true;
      });
      attachPaneCapture(t, sid); // after the 133 handler above: the newest handler runs first
      attachPaneNotify(t, sid);
      t.onTitleChange((title) => onTitle?.(title));
      t.onBell(() => { if (get(terminalConfig).bellSound) playBell(); });
      t.attachCustomKeyEventHandler((e) => {
        // App shortcuts must reach the window handler; xterm would otherwise consume Tab
        // (so Ctrl+Tab never switched tabs) by sending it to the shell.
        const action = shortcutFor(e);
        if (action) return keyGoesToProgram(action, { fullScreen: t.buffer.active.type === "alternate", split: get(activePaneIds).includes("|") });
        // Paste is left to the browser's own paste event, which xterm turns into (bracketed)
        // input; xterm would otherwise send Ctrl+V to the shell as a literal ^V.
        if (isPasteChord(e)) return false;
        if (isFindChord(e, IS_MAC)) { e.preventDefault(); findOpen = true; return false; }
        // Through onData like typed input (scrolls to the bottom); the key-press is swallowed too.
        if (isShiftEnter(e)) {
          if (e.type === "keydown") { e.preventDefault(); t.input(SHIFT_ENTER); }
          return false;
        }
        if (!isCopyChord(e, t.hasSelection(), IS_MAC)) return true;
        if (t.hasSelection()) {
          navigator.clipboard.writeText(t.getSelection()).catch(console.error);
          t.clearSelection();
        }
        return false; // never forward a Ctrl+Shift+C to the shell as input
      });
      fitAddon.fit();

      t.onData((data) => {
        if (isWaiting(sid)) { if (data === "\r") void reconnect(t, sid); return; }
        const bytes = new TextEncoder().encode(data);
        sessionWrite(sid, bytes).catch(console.error);
      });

      t.onBinary((data) => {
        if (isWaiting(sid)) return;
        const bytes = Uint8Array.from(data, (c) => c.charCodeAt(0));
        sessionWrite(sid, bytes).catch(console.error);
      });

      // Replay bytes buffered before this Grid mounted, then stream live.
      getOutputSink(sid)?.attach((bytes, done) => t.write(bytes, done));

      unlistenExit = await onSessionExit((payload) => {
        if (payload.session_id !== sid || keepsPane(sid, payload.code)) return;
        t.writeln("\r\n\x1b[2m[process exited with code " + payload.code + "]\x1b[0m");
        onExit?.(payload.code);
      });

      resizeObserver = new ResizeObserver(() => {
        // A hidden tab keeps its size (xterm's and the PTY's agree) until it is shown: the effects
        // below fit and send then. Hidden tabs stay laid out, so without this each one resized per tick.
        if (!paneActive) return;
        fitAddon!.fit();
        sizer.push(t.cols, t.rows);
        onResize?.(t.cols, t.rows);
      });
      resizeObserver.observe(container);

      sizer.flush(t.cols, t.rows);
      onResize?.(t.cols, t.rows);

      if (!mounted) {
        getOutputSink(sid)?.detach();
        unlistenExit?.();
        resizeObserver.disconnect();
        t.dispose();
        return;
      }

      term = t;
    })();

    return () => {
      mounted = false;
      forgetPane(sid);
      forgetPaneCapture(sid);
      forgetPaneNonce(sid);
      forgetSshPane(sid);
      sizer.cancel();
      ptySizer = undefined;
      fa = undefined;
      searchAddon = undefined;
      getOutputSink(sid)?.detach();
      unlistenExit?.();
      resizeObserver?.disconnect();
      if (term) dropWebgl(term);
      term?.dispose();
      term = undefined;
    };
  });

  // Update xterm theme when the active theme changes.
  $effect(() => {
    const base = $activeTheme.xterm;
    if (term) {
      term.options.theme = { ...base };
    }
  });

  // Live font preview: when fontConfig changes, update the terminal and re-fit.
  $effect(() => {
    const { fontFamily, fontSize, lineHeight } = $fontConfig;
    if (!term || !fa) return;
    term.options.fontFamily = fontFamily;
    term.options.fontSize = fontSize;
    term.options.lineHeight = lineHeight;
    fa.fit();
    // Font changes affect cell dimensions, so update the PTY size.
    ptySizer?.flush(term.cols, term.rows);
    untrack(() => onResize)?.(term.cols, term.rows);
  });

  // Padding changes the usable grid size: re-fit and tell the PTY.
  $effect(() => {
    void $terminalPadding;
    if (!term || !fa) return;
    fa.fit();
    ptySizer?.flush(term.cols, term.rows);
    untrack(() => onResize)?.(term.cols, term.rows);
  });

  // Live terminal config: apply cursor style/blink changes without restart.
  $effect(() => {
    const { cursorStyle, cursorBlink, boldInBright } = $terminalConfig;
    if (!term) return;
    term.options.drawBoldTextInBrightColors = boldInBright;
    term.options.cursorStyle = cursorStyle as "block" | "bar" | "underline";
    term.options.cursorBlink = cursorBlink;
    // scrollback can only be set at construction time in xterm.js — new sessions pick it up.
  });

  // A pre effect: on a tab switch every pane of the old tab must be marked hidden before the first
  // one of the new tab (an ordinary effect) asks for a context.
  $effect.pre(() => {
    const t = term;
    if (paneActive && t) return () => hideWebgl(t);
  });

  // WebGL for the shown tab and the few shown last (see webglRenderer.ts); a hidden tab does not
  // render either way, since TabPane moves it off screen.
  $effect(() => {
    const t = term;
    if (!paneActive || !t || !fa) return;
    showWithWebgl(t);
    // WebGL rounds cells to whole device pixels, so the grid size can change: re-fit, tell the PTY.
    fa.fit();
    ptySizer?.flush(t.cols, t.rows);
  });

  // After the effect above, which fits: the size reported to the status bar is the final one.
  $effect(() => {
    if (!paneFocused || !term) return;
    term.focus();
    untrack(() => onResize)?.(term.cols, term.rows);
  });

  /** The new connection draws on an empty screen from the top, so what is there moves into the scrollback. */
  async function reconnect(t: Terminal, sid: string) {
    t.write(`\x1b[999;1H${"\n".repeat(t.buffer.active.cursorY + 1)}\x1b[H`);
    await connectSshPane(sid);
    if (!isWaiting(sid)) await sessionResize(sid, t.cols, t.rows).catch(console.error); // a new PTY is 80x24
  }

  function openMenu(e: MouseEvent) {
    e.preventDefault();
    menu = { x: e.clientX, y: e.clientY };
  }

  function closeFind() {
    findOpen = false;
    term?.focus();
  }

  function closeMenu() {
    menu = null;
    term?.focus();
  }

</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="grid-wrap" class:asks={$attention.has(paneSession)} oncontextmenu={openMenu}>
  <div bind:this={container} class="grid-container"></div>
  {#if findOpen && searchAddon}
    <FindBar search={searchAddon} onClose={closeFind} />
  {/if}
</div>

{#if menu && term}
  <TermMenu x={menu.x} y={menu.y} canCopy={term.hasSelection()} onCopy={() => term && copySelection(term)}
            onPaste={() => term && pasteClipboard(term)} onSelectAll={() => term?.selectAll()}
            onCopyLast={() => copyLastOutput(paneSession, { raw: false })}
            onCopyLastRaw={() => copyLastOutput(paneSession, { raw: true })}
            onFind={() => (findOpen = true)} onClose={closeMenu} />
{/if}

<style>
  .grid-wrap {
    position: relative;
    width: 100%;
    height: 100%;
    flex: 1;
    min-height: 0;
  }

  /* Drawn over the terminal and out of its layout, so the grid is not resized. */
  .grid-wrap.asks::after {
    content: "";
    position: absolute;
    inset: 0;
    border: 2px solid var(--yellow);
    pointer-events: none;
    z-index: 5;
  }

  .grid-container {
    width: 100%;
    height: 100%;
    overflow: hidden;
  }

  :global(.xterm) {
    height: 100%;
    padding: var(--term-pad, 8px);
  }

  :global(.xterm-viewport) {
    overflow-y: auto !important;
  }
</style>
