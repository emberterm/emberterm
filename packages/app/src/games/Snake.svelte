<script lang="ts">
  import { onMount } from "svelte";
  import { get } from "svelte/store";
  import { Btn, Kbd } from "@emberterm/ui";
  import { focusCurrentPane } from "../session/copyLast.js";
  import { paneContext, tabNames } from "../stores/app.js";
  import { onCommandDone, type CommandDone } from "../stores/commandDone.js";
  import { onPaneAsks } from "../stores/paneAsks.js";
  import { finishedText } from "../utils/notifyText.js";
  import { trapFocus } from "../utils/trapFocus.js";
  import { COLS, ROWS, newGame, scoreOf, step, stepMs, turn, type Dir } from "./snake.js";

  interface Props {
    onClose: () => void;
  }

  let { onClose }: Props = $props();

  const BEST_KEY = "ember.snake.best";
  const KEYS: Record<string, Dir> = {
    ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", w: "up", s: "down", a: "left", d: "right",
  };
  const TITLES = { ready: "Ready?", paused: "Paused", over: "Game over", won: "You filled the board!" };
  const ACTIONS = { ready: "start", paused: "go on", over: "play again", won: "play again" };

  let game = $state.raw(newGame());
  let best = $state(Number(localStorage.getItem(BEST_KEY)) || 0);
  /** What happened in the terminals behind the game. */
  let notice = $state<string | null>(null);
  let board: HTMLDivElement;

  const score = $derived(scoreOf(game));
  const playing = $derived(game.status === "playing");

  onMount(() => {
    board.focus();
    const stops = [onCommandDone(commandDone), onPaneAsks(tell)];
    return () => stops.forEach((stop) => stop());
  });

  // Depends only on `playing`: a key press changes the game too, and must not restart the timer.
  $effect(() => {
    if (!playing) return;
    let timer: ReturnType<typeof setTimeout>;
    const next = () => { timer = setTimeout(() => { advance(); next(); }, stepMs(scoreOf(game))); };
    // Out of the effect, so that reading the speed does not make it depend on the game.
    queueMicrotask(next);
    return () => clearTimeout(timer);
  });

  function advance() {
    game = step(game);
    if (score > best) {
      best = score;
      localStorage.setItem(BEST_KEY, String(best));
    }
  }

  function pause() {
    if (game.status === "playing") game = { ...game, status: "paused", turns: [] };
  }

  function tell(sessionId: string, text: string) {
    const ctx = paneContext(sessionId);
    const name = ctx && get(tabNames).get(ctx.tabId);
    notice = name ? `${name}: ${text}` : text;
    pause();
  }

  function commandDone({ sessionId, exitCode, durationMs }: CommandDone) {
    tell(sessionId, durationMs === null ? `Command ended (exit ${exitCode})` : finishedText(exitCode, durationMs));
  }

  function start() {
    notice = null;
    const from = game.status === "over" || game.status === "won" ? newGame() : game;
    game = { ...from, status: "playing" };
    board.focus();
  }

  function onKeydown(e: KeyboardEvent) {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.key === "Escape") { e.preventDefault(); onClose(); return; }
    const dir = KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (dir) {
      e.preventDefault();
      // Only Space goes on after a pause: arrow keys are still being pressed when the game pauses itself.
      if (playing) game = turn(game, dir);
    } else if (e.key === " " && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault();
      if (e.repeat) return;
      if (playing) pause(); else start();
    }
  }
</script>

<svelte:window onblur={pause} />

<div use:trapFocus={focusCurrentPane}>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="overlay" onkeydown={onKeydown}>
    <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="snake-title">
      <header>
        <h2 id="snake-title">Snake</h2>
        <span>Score <b>{score}</b></span>
        <span>Best <b>{best}</b></span>
      </header>
      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <div class="board" bind:this={board} tabindex="0" role="application" aria-label="Snake board. Arrow keys steer, Space pauses.">
        <svg viewBox="0 0 {COLS} {ROWS}" aria-hidden="true">
          {#if game.food}<circle class="food" cx={game.food.x + 0.5} cy={game.food.y + 0.5} r="0.38" />{/if}
          {#each game.body as cell, i}
            <rect class="snake" class:head={i === 0} class:dead={game.status === "over"} x={cell.x + 0.05} y={cell.y + 0.05} width="0.9" height="0.9" rx="0.22" />
          {/each}
        </svg>
        {#if game.status !== "playing"}
          <div class="message">
            <strong>{TITLES[game.status]}</strong>
            {#if notice}<p>{notice}</p>{/if}
            <span><Kbd>Space</Kbd> to {ACTIONS[game.status]}</span>
          </div>
        {/if}
      </div>
      <p class="sr-only" role="status">{playing ? "" : `${TITLES[game.status as keyof typeof TITLES]} ${notice ?? ""} Score ${score}`}</p>
      <footer>
        <span class="keys"><Kbd>Arrows</Kbd> or <Kbd>WASD</Kbd> steer · <Kbd>Space</Kbd> pause · <Kbd>Esc</Kbd> back to the terminal</span>
        <Btn size="sm" onclick={onClose}>Close</Btn>
      </footer>
    </div>
  </div>
</div>

<style>
  .overlay {
    position: fixed;
    inset: 0;
    z-index: 900;
    display: grid;
    place-items: center;
    background: rgba(0, 0, 0, 0.45);
  }

  /* The board keeps its 3:2 shape, so a low window limits the width. */
  .dialog {
    box-sizing: border-box;
    width: min(640px, calc(100vw - 32px), calc((100vh - 150px) * 1.5));
    min-width: 260px;
    padding: 14px 16px;
    background: var(--bg-elev-2);
    border: 1px solid var(--border);
    border-radius: 10px;
    color: var(--fg);
    font-size: 13px;
    box-shadow: 0 12px 40px rgba(0, 0, 0, 0.4);
  }

  header { display: flex; align-items: baseline; gap: 16px; margin-bottom: 10px; color: var(--fg-muted); font-variant-numeric: tabular-nums; }
  h2 { flex: 1; margin: 0; color: var(--fg); font-size: 14px; font-weight: 600; }
  b { color: var(--fg); }

  .board { position: relative; background: var(--bg); border: 1px solid var(--border); border-radius: 6px; overflow: hidden; }
  .board:focus-visible { outline: none; border-color: var(--accent); }
  svg { display: block; width: 100%; }
  .food { fill: var(--accent); }
  .snake { fill: var(--green); opacity: 0.75; }
  .snake.head { opacity: 1; }
  .snake.dead { fill: var(--red); }

  .message {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    padding: 12px;
    background: color-mix(in srgb, var(--bg) 78%, transparent);
    text-align: center;
  }
  .message strong { font-size: 18px; }
  .message p { margin: 0; max-width: 100%; color: var(--accent); overflow-wrap: anywhere; }

  footer { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 10px; }
  .keys { color: var(--fg-muted); font-size: 12px; }
  .sr-only { position: absolute; width: 1px; height: 1px; margin: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
</style>
