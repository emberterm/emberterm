import { describe, it, expect } from "vitest";
import { COLS, ROWS, newGame, scoreOf, step, stepMs, turn, type Cell, type Game } from "./snake.js";

const first = () => 0;
const playing = (patch: Partial<Game> = {}): Game => ({ ...newGame(first), status: "playing", ...patch });

describe("snake", () => {
  it("stands still until the game is played", () => {
    const game = newGame(first);
    expect(step(game)).toBe(game);
    const paused = playing({ status: "paused" });
    expect(step(paused)).toBe(paused);
  });

  it("moves one cell and keeps its length", () => {
    const next = step(playing());
    expect(next.body).toEqual([{ x: 7, y: 8 }, { x: 6, y: 8 }, { x: 5, y: 8 }]);
    expect(scoreOf(next)).toBe(0);
  });

  it("grows when it eats, and the next food is not on the snake", () => {
    const next = step(playing({ food: { x: 7, y: 8 } }), first);
    expect(next.body).toHaveLength(4);
    expect(scoreOf(next)).toBe(1);
    for (const r of [0, 0.3, 0.6, 0.999]) {
      const { body, food } = step(playing({ food: { x: 7, y: 8 } }), () => r);
      expect(body).not.toContainEqual(food);
    }
  });

  it("cannot turn back into itself", () => {
    const game = playing();
    expect(turn(game, "left")).toBe(game);
    // Also not with a second key in the same step: up, then down.
    const up = turn(game, "up");
    expect(turn(up, "down")).toBe(up);
  });

  it("makes two quick turns in two steps, and drops a third", () => {
    let game = turn(turn(turn(playing(), "up"), "left"), "down");
    game = step(step(game));
    expect(game.body[0]).toEqual({ x: 5, y: 7 });
    expect(game.turns).toEqual([]);
  });

  it("ends at every wall", () => {
    const at = (x: number, y: number, dir: Game["dir"]) => step(playing({ body: [{ x, y }], dir, food: { x: 5, y: 5 } })).status;
    expect([at(COLS - 1, 3, "right"), at(0, 3, "left"), at(3, 0, "up"), at(3, ROWS - 1, "down")]).toEqual(["over", "over", "over", "over"]);
  });

  it("ends when it bites itself, but may follow its own tail", () => {
    const square: Cell[] = [{ x: 1, y: 1 }, { x: 1, y: 2 }, { x: 2, y: 2 }, { x: 2, y: 1 }];
    const food = { x: 9, y: 9 };
    expect(step(playing({ body: square, dir: "right", food })).status).toBe("playing");
    expect(step(playing({ body: [...square, { x: 3, y: 1 }], dir: "right", food })).status).toBe("over");
  });

  it("is won when the board is full", () => {
    const cells = Array.from({ length: COLS * ROWS }, (_, i) => ({ x: i % COLS, y: Math.floor(i / COLS) }));
    const [food, ...body] = cells;
    expect(step(playing({ body, dir: "left", food }))).toMatchObject({ status: "won", food: null });
  });

  it("gets faster, to a limit", () => {
    expect(stepMs(10)).toBeLessThan(stepMs(0));
    expect(stepMs(500)).toBe(60);
  });
});
