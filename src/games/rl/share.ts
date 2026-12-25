import { createRng } from "@/lib/rng";
import { numberParam, today } from "@/lib/validate";
import { DEFAULTS, type Settings } from "./engine";
import {
  HEIGHT,
  MAX_REWARDS,
  mazeRows,
  MISSIONS,
  parseMaze,
  shortestPath,
  WIDTH,
  type Cell,
  type Maze,
  type Mission,
} from "./maze";

const LETTERS: Record<Cell, string> = { empty: "e", wall: "w", start: "s", goal: "g", trap: "t", reward: "r" };
const CELLS = Object.fromEntries(Object.entries(LETTERS).map(([cell, letter]) => [letter, cell])) as Record<
  string,
  Cell
>;

/** Run-length code for links and saves, such as "13es4ew...". */
export function encodeMaze(maze: Maze): string {
  let code = "";
  for (let i = 0; i < maze.cells.length;) {
    let end = i;
    while (maze.cells[end] === maze.cells[i]) end++;
    code += (end - i > 1 ? end - i : "") + LETTERS[maze.cells[i]];
    i = end;
  }
  return code;
}

/** Null unless the code is a full-size maze that the editor could have made. */
export function decodeMaze(code: unknown): Maze | null {
  if (typeof code !== "string" || code.length > 400 || !/^(\d{0,3}[ewsgtr])+$/.test(code)) return null;
  const cells: Cell[] = [];
  for (const [, count, letter] of code.matchAll(/(\d*)([a-z])/g)) {
    for (let i = count === "" ? 1 : Number(count); i > 0; i--) cells.push(CELLS[letter]);
    if (cells.length > WIDTH * HEIGHT) return null;
  }
  const count = (kind: Cell) => cells.filter((c) => c === kind).length;
  if (cells.length !== WIDTH * HEIGHT || count("start") > 1 || count("goal") > 1 || count("reward") > MAX_REWARDS)
    return null;
  return { width: WIDTH, height: HEIGHT, cells };
}

export interface SharedMaze {
  maze: Maze;
  settings: Settings;
}

export function encodeSetup({ maze, settings }: SharedMaze): string {
  const params = new URLSearchParams({
    maze: encodeMaze(maze),
    alpha: String(settings.alpha),
    gamma: String(settings.gamma),
    decay: String(settings.epsilonDecay),
  });
  return `?${params}`;
}

export function decodeSetup(query: string): SharedMaze | null {
  const params = new URLSearchParams(query);
  const maze = decodeMaze(params.get("maze"));
  if (!maze) return null;
  return {
    maze,
    settings: {
      alpha: numberParam(params, "alpha", 0.01, 1, DEFAULTS.alpha),
      gamma: numberParam(params, "gamma", 0.5, 0.99, DEFAULTS.gamma),
      epsilonDecay: numberParam(params, "decay", 0.9, 0.999, DEFAULTS.epsilonDecay),
    },
  };
}

/** A solvable maze from a seed: walls, traps, and two supplies the robot can really reach. */
export function randomMaze(seed: string): Maze {
  const rng = createRng(`maze:${seed}`);
  for (let attempt = 0; attempt < 1000; attempt++) {
    const cells = Array.from({ length: WIDTH * HEIGHT }, (): Cell => (rng.next() < 0.3 ? "wall" : "empty"));
    const place = (kind: Cell, column = rng.int(WIDTH)) => (cells[rng.int(HEIGHT) * WIDTH + column] = kind);
    for (let i = 0; i < 5; i++) place("trap");
    for (let i = 0; i < 2; i++) place("reward");
    place("start", 0);
    place("goal", WIDTH - 1);
    const maze = { width: WIDTH, height: HEIGHT, cells };
    const supplies = cells.flatMap((c, i) => (c === "reward" ? [i] : []));
    const moves = shortestPath(maze);
    if (
      moves !== null &&
      moves >= 14 &&
      supplies.length === 2 &&
      supplies.every((s) => shortestPath(maze, s) !== null)
    ) {
      return maze;
    }
  }
  return parseMaze(MISSIONS[0].rows);
}

/** The same maze for everyone who shares a date. */
export function dailyMission(date = today()): Mission {
  return {
    id: "daily",
    title: `Daily maze ${date}`,
    brief: "A new maze every day, the same for everyone",
    rows: mazeRows(randomMaze(`daily-${date}`)),
    episodes: 150,
  };
}
