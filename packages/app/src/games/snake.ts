// The rules of Snake, without a clock or a screen: Snake.svelte calls `step` on a timer and draws the result.
export type Dir = "up" | "down" | "left" | "right";

export interface Cell {
  x: number;
  y: number;
}

export interface Game {
  /** Head first. */
  body: Cell[];
  dir: Dir;
  /** Turns not made yet, one per step: two quick keys make a U-turn around a cell instead of losing one. */
  turns: Dir[];
  /** Null once the board is full. */
  food: Cell | null;
  status: "ready" | "playing" | "paused" | "over" | "won";
}

export const COLS = 24;
export const ROWS = 16;
const START_LENGTH = 3;
const MAX_TURNS = 2;

const MOVES: Record<Dir, Cell> = { up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } };

const same = (a: Cell, b: Cell) => a.x === b.x && a.y === b.y;
const sameAxis = (a: Dir, b: Dir) => (MOVES[a].x === 0) === (MOVES[b].x === 0);

function placeFood(body: Cell[], random: () => number): Cell | null {
  const free: Cell[] = [];
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) if (!body.some((c) => same(c, { x, y }))) free.push({ x, y });
  }
  return free[Math.floor(random() * free.length)] ?? null;
}

export function newGame(random: () => number = Math.random): Game {
  const y = Math.floor(ROWS / 2);
  const body = Array.from({ length: START_LENGTH }, (_, i) => ({ x: 6 - i, y }));
  return { body, dir: "right", turns: [], food: placeFood(body, random), status: "ready" };
}

export const scoreOf = (game: Game): number => game.body.length - START_LENGTH;

/** Faster with every bite, down to a speed that can still be played. */
export const stepMs = (score: number): number => Math.max(60, 130 - score * 2);

/** Queues a turn. One along the current axis (straight on, or back into the neck) is ignored. */
export function turn(game: Game, dir: Dir): Game {
  if (game.turns.length >= MAX_TURNS || sameAxis(game.turns.at(-1) ?? game.dir, dir)) return game;
  return { ...game, turns: [...game.turns, dir] };
}

/** Moves the snake one cell. Does nothing unless the game is being played. */
export function step(game: Game, random: () => number = Math.random): Game {
  if (game.status !== "playing") return game;
  const [dir = game.dir, ...turns] = game.turns;
  const head = { x: game.body[0].x + MOVES[dir].x, y: game.body[0].y + MOVES[dir].y };
  const eats = game.food !== null && same(head, game.food);
  // The tail moves away in this step, so the head may take its cell.
  const rest = eats ? game.body : game.body.slice(0, -1);
  const hitsWall = head.x < 0 || head.y < 0 || head.x >= COLS || head.y >= ROWS;
  if (hitsWall || rest.some((c) => same(c, head))) return { ...game, dir, turns: [], status: "over" };
  const body = [head, ...rest];
  if (!eats) return { ...game, body, dir, turns };
  const food = placeFood(body, random);
  return { body, dir, turns, food, status: food ? "playing" : "won" };
}
