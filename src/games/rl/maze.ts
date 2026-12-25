export type Cell = "empty" | "wall" | "start" | "goal" | "trap" | "reward";

export interface Maze {
  width: number;
  height: number;
  cells: Cell[];
}

/** Collected rewards are part of the agent's state, which doubles per reward. */
export const MAX_REWARDS = 4;
export const WIDTH = 13;
export const HEIGHT = 9;

const SYMBOLS: Record<string, Cell> = { ".": "empty", "#": "wall", S: "start", G: "goal", X: "trap", o: "reward" };

export function parseMaze(rows: string[]): Maze {
  return { width: rows[0].length, height: rows.length, cells: rows.flatMap((row) => [...row].map((c) => SYMBOLS[c])) };
}

/** The inverse of parseMaze. */
export function mazeRows(maze: Maze): string[] {
  const symbol = (cell: Cell) => Object.keys(SYMBOLS).find((s) => SYMBOLS[s] === cell)!;
  return Array.from({ length: maze.height }, (_, y) =>
    maze.cells
      .slice(y * maze.width, (y + 1) * maze.width)
      .map(symbol)
      .join(""),
  );
}

export interface Mission {
  id: string;
  title: string;
  brief: string;
  rows: string[];
  /** Training episodes allowed before the rescue run. */
  episodes: number;
}

export const MISSIONS: Mission[] = [
  {
    id: "easy",
    title: "Easy: Side Street",
    brief: "Few walls and one trap",
    episodes: 60,
    rows: [
      ".............",
      ".S...#.......",
      ".....#..o....",
      ".....#.......",
      ".....#...#...",
      ".........#...",
      "...X.....#...",
      ".........#.G.",
      ".............",
    ],
  },
  {
    id: "medium",
    title: "Medium: Collapsed Block",
    brief: "Winding corridors with traps at the corners",
    episodes: 90,
    rows: [
      "S..#.....#...",
      ".#.#.###.#.#.",
      ".#...#X..#.#.",
      ".######..#.#.",
      ".....#..o..#G",
      "####.#######X",
      "o..#.....#...",
      ".#.#####.#.#.",
      ".#.......X.#.",
    ],
  },
  {
    id: "hard",
    title: "Hard: The Long Way Round",
    brief: "Traps beside the route and tempting side trips",
    episodes: 140,
    rows: [
      "S.X.....X...G",
      ".#.X.X.X.##.#",
      ".#.......#...",
      ".####.####.#.",
      "....#.#o...#.",
      ".##.#.####.#.",
      ".#..#....#.#.",
      ".#.####.##.#.",
      "o#.........#o",
    ],
  },
];

/** Up, right, down, left. */
export const MOVES = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
] as const;
export const ACTIONS = MOVES.length;

/** The cell reached by an action. Walls and the edge leave the agent in place. */
export function step(maze: Maze, cell: number, action: number): number {
  const x = (cell % maze.width) + MOVES[action][0];
  const y = Math.floor(cell / maze.width) + MOVES[action][1];
  if (x < 0 || y < 0 || x >= maze.width || y >= maze.height) return cell;
  const next = y * maze.width + x;
  return maze.cells[next] === "wall" ? cell : next;
}

/**
 * Fewest moves from the start to a cell (the goal by default) without touching a
 * wall or trap, or null. Reaching the goal ends an episode, so no path leads through it.
 */
export function shortestPath(maze: Maze, target = maze.cells.indexOf("goal")): number | null {
  const start = maze.cells.indexOf("start");
  if (start < 0 || target < 0) return null;
  const distance = new Map([[start, 0]]);
  const queue = [start];
  for (const cell of queue) {
    const d = distance.get(cell)!;
    if (cell === target) return d;
    if (maze.cells[cell] === "goal") continue;
    for (let a = 0; a < ACTIONS; a++) {
      const next = step(maze, cell, a);
      if (!distance.has(next) && maze.cells[next] !== "trap") {
        distance.set(next, d + 1);
        queue.push(next);
      }
    }
  }
  return null;
}

/** The mission after this one, if there is one. */
export const nextMission = (id: string): Mission | undefined => {
  const index = MISSIONS.findIndex((m) => m.id === id);
  return index < 0 ? undefined : MISSIONS[index + 1];
};

/** Why this maze cannot be trained on, or null if it is fine. */
export function mazeProblem(maze: Maze): string | null {
  if (!maze.cells.includes("start")) return "Place a start so the robot has somewhere to begin.";
  if (!maze.cells.includes("goal")) return "Place a survivor so the robot has someone to rescue.";
  if (shortestPath(maze) === null) return "The survivor cannot be reached. Open a path that avoids walls and traps.";
  return null;
}

/** Returns an edited copy, or null if the edit is not allowed or changes nothing. */
export function paintCell(maze: Maze, index: number, value: Cell): Maze | null {
  if (maze.cells[index] === value) return null;
  if (value === "reward" && maze.cells.filter((c) => c === "reward").length >= MAX_REWARDS) return null;
  const cells = [...maze.cells];
  // There is exactly one start and one goal, so placing one moves it.
  if (value === "start" || value === "goal") {
    const old = cells.indexOf(value);
    if (old >= 0) cells[old] = "empty";
  }
  cells[index] = value;
  return { ...maze, cells };
}
