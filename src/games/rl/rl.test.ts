import { describe, expect, it } from "vitest";
import { createRng } from "@/lib/rng";
import { rescueScore, RescueEngine, WINDOW } from "./engine";
import { ACTIONS, MAX_REWARDS, mazeProblem, MISSIONS, paintCell, parseMaze, shortestPath, step } from "./maze";
import { decayEpsilon, Environment, EPSILON_MIN, QTable, qUpdate, REWARD } from "./qlearning";

const UP = 0;
const RIGHT = 1;
const LEFT = 3;

describe("maze", () => {
  it("blocks walls and edges", () => {
    const maze = parseMaze(["S#.", "..G"]);
    expect(step(maze, 0, RIGHT)).toBe(0);
    expect(step(maze, 0, UP)).toBe(0);
    expect(step(maze, 0, LEFT)).toBe(0);
    expect(step(maze, 3, RIGHT)).toBe(4);
    expect(step(maze, 2, RIGHT)).toBe(2); // does not wrap to the next row
  });

  it("finds the shortest safe path", () => {
    expect(shortestPath(parseMaze(["S.G"]))).toBe(2);
    expect(shortestPath(parseMaze(["SXG", "..."]))).toBe(4);
    expect(shortestPath(parseMaze(["S#G"]))).toBeNull();
    expect(shortestPath(parseMaze(["SXG"]))).toBeNull();
  });

  it("explains why a maze cannot be trained on", () => {
    expect(mazeProblem(parseMaze(["..G"]))).toMatch(/start/);
    expect(mazeProblem(parseMaze(["S.."]))).toMatch(/survivor/);
    expect(mazeProblem(parseMaze(["S#G"]))).toMatch(/cannot be reached/);
    expect(mazeProblem(parseMaze(["S.G"]))).toBeNull();
  });

  it.each(MISSIONS)("preset $id is well formed and solvable", ({ rows }) => {
    const maze = parseMaze(rows);
    expect(maze.cells).toHaveLength(13 * 9);
    expect(maze.cells.every(Boolean)).toBe(true);
    expect(maze.cells.filter((c) => c === "reward").length).toBeLessThanOrEqual(MAX_REWARDS);
    expect(mazeProblem(maze)).toBeNull();
  });

  it("keeps one start and one goal and caps rewards", () => {
    let maze = parseMaze(["S....", "....G"]);
    maze = paintCell(maze, 3, "start")!;
    expect(maze.cells.filter((c) => c === "start")).toHaveLength(1);
    expect(maze.cells[0]).toBe("empty");
    for (const i of [0, 1, 2, 5]) maze = paintCell(maze, i, "reward")!;
    expect(paintCell(maze, 6, "reward")).toBeNull();
    expect(paintCell(maze, 0, "reward")).toBeNull();
  });
});

describe("Q-learning", () => {
  it("matches hand-computed updates", () => {
    // 2 + 0.5 * (1 + 0.9 * 4 - 2) = 3.3
    expect(qUpdate(2, 1, 4, 0.5, 0.9)).toBeCloseTo(3.3, 12);
    expect(qUpdate(2, 1, 4, 0, 0.9)).toBe(2);
    expect(qUpdate(2, 1, 4, 1, 0)).toBe(1);
  });

  it("learns into the right table entry and ignores the future at an ending", () => {
    const q = new QTable(3);
    q.values.set([1, 5, 2, 0], 1 * ACTIONS);
    q.learn(0, RIGHT, -0.1, 1, 0.5, 0.9); // 0.5 * (-0.1 + 0.9 * 5)
    expect(q.values[RIGHT]).toBeCloseTo(2.2, 12);
    q.learn(2, UP, 10, null, 0.5, 0.9);
    expect(q.values[2 * ACTIONS + UP]).toBe(5);
    expect(q.best(1)).toBe(5);
  });

  it("chooses greedily at epsilon 0, randomly at 1, and breaks ties fairly", () => {
    const rng = createRng("choose");
    const q = new QTable(2);
    q.values[2] = 1;
    const picks = (state: number, eps: number) => new Set(Array.from({ length: 200 }, () => q.choose(state, eps, rng)));
    expect([...picks(0, 0)]).toEqual([2]);
    expect(picks(0, 1).size).toBe(ACTIONS);
    expect(picks(1, 0).size).toBe(ACTIONS);
  });

  it("keeps epsilon within [0, 1] and never raises it", () => {
    let eps = 1;
    for (let i = 0; i < 2000; i++) {
      const next = decayEpsilon(eps, 0.97);
      expect(next).toBeLessThanOrEqual(eps);
      expect(next).toBeGreaterThanOrEqual(EPSILON_MIN);
      eps = next;
    }
    expect(eps).toBe(EPSILON_MIN);
    expect(decayEpsilon(5, 1)).toBe(1);
  });

  it("pays each reward once and treats collection as a different state", () => {
    const env = new Environment(parseMaze(["So.G"]));
    expect(env.states).toBe(8);
    const first = env.act(0, 0, RIGHT);
    expect(first).toMatchObject({ cell: 1, collected: 1, end: null });
    expect(first.reward).toBeCloseTo(REWARD.move + REWARD.reward);
    expect(env.act(2, 1, LEFT).reward).toBeCloseTo(REWARD.move);
    expect(env.state(1, 0)).not.toBe(env.state(1, 1));
    expect(env.isCollected(1, 1)).toBe(true);
    expect(env.isCollected(1, 0)).toBe(false);
  });

  it("ends at goals and traps", () => {
    const env = new Environment(parseMaze(["XSG"]));
    expect(env.act(1, 0, RIGHT)).toMatchObject({ end: "goal" });
    expect(env.act(1, 0, LEFT)).toMatchObject({ end: "trap" });
  });
});

/** Trains without rendering until the episode count is reached. */
function train(engine: RescueEngine, episodes: number) {
  engine.setRunning(true);
  let previous = engine.cell;
  while (engine.getSnapshot().episode < episodes) {
    engine.trainStep();
    if (engine.maze.cells[engine.cell] === "wall") throw new Error("walked into a wall");
    const jump = Math.abs(engine.cell - previous);
    if (engine.cell !== engine.env.start && ![0, 1, 13].includes(jump)) throw new Error("teleported");
    previous = engine.cell;
    engine.setHeatmap(true); // publishes, so the snapshot is fresh
  }
  return engine.getSnapshot();
}

describe("engine", () => {
  it.each(MISSIONS)("success rate rises with training on $id", (mission) => {
    const engine = new RescueEngine(`rise:${mission.id}`);
    engine.startMission({ ...mission, episodes: 400 });
    const early = train(engine, WINDOW).successRate;
    const late = train(engine, 250).successRate;
    expect(early).toBeLessThan(0.5);
    expect(late).toBeGreaterThanOrEqual(0.85);
  });

  it("a tiny learning rate learns more slowly", () => {
    const rate = (alpha: number) => {
      const engine = new RescueEngine("alpha");
      engine.configure({ alpha });
      engine.startMission(MISSIONS[1]);
      return train(engine, 90).successRate;
    };
    expect(rate(0.5)).toBeGreaterThan(rate(0.01) + 0.3);
  });

  it("slower epsilon decay keeps exploring", () => {
    const epsilon = (epsilonDecay: number) => {
      const engine = new RescueEngine("eps");
      engine.configure({ epsilonDecay });
      engine.startMission(MISSIONS[0]);
      return train(engine, 30).epsilon;
    };
    expect(epsilon(0.999)).toBeGreaterThan(0.9);
    expect(epsilon(0.9)).toBeLessThan(0.1);
  });

  it("stops at the episode limit", () => {
    const engine = new RescueEngine("limit");
    engine.startMission({ ...MISSIONS[0], episodes: 5 });
    expect(train(engine, 5)).toMatchObject({ running: false, episodesLeft: 0 });
    engine.setRunning(true);
    expect(engine.getSnapshot().running).toBe(false);
  });

  it("editing the maze clears everything learned", () => {
    const engine = new RescueEngine("edit");
    engine.startMission(MISSIONS[0]);
    train(engine, 10);
    expect(engine.q.values.some((v) => v !== 0)).toBe(true);
    engine.paint(0, "wall"); // ignored outside the editor
    expect(engine.maze.cells[0]).toBe("empty");
    engine.edit(true);
    engine.paint(0, "wall");
    expect(engine.q.values.every((v) => v === 0)).toBe(true);
    expect(engine.getSnapshot()).toMatchObject({ episode: 0, epsilon: 1, returns: [], successRate: 0, mission: null });
  });

  it("refuses to train an unreachable maze and says why", () => {
    const engine = new RescueEngine("blocked");
    engine.edit();
    for (let y = 0; y < 9; y++) engine.paint(y * 13 + 6, "wall");
    expect(engine.getSnapshot().problem).toMatch(/cannot be reached/);
    engine.finishEditing();
    engine.setRunning(true);
    expect(engine.getSnapshot()).toMatchObject({ phase: "edit", running: false });
    engine.paint(6, "empty");
    engine.finishEditing();
    engine.setRunning(true);
    expect(engine.getSnapshot()).toMatchObject({ phase: "train", running: true, problem: null });
  });

  it("the rescue run neither learns nor explores, and scores from the result", () => {
    const engine = new RescueEngine("rescue-run");
    engine.startMission({ ...MISSIONS[1], episodes: 200 });
    engine.startRescue();
    expect(engine.getSnapshot().phase).toBe("train"); // needs some training first
    train(engine, 150);
    const before = engine.q.values.slice();
    engine.startRescue();
    for (let i = 0; i < 2000 && engine.getSnapshot().phase === "rescue"; i++) engine.frame(0.1);
    const { result } = engine.getSnapshot();
    expect(engine.q.values).toEqual(before);
    expect(result?.outcome).toBe("goal");
    expect(result?.score).toBe(rescueScore(200, 150, result!.collected));
    expect(engine.trail).toHaveLength(result!.steps + 1);
  });

  it("ends a rescue that is certain to repeat itself, but not one still choosing at random", () => {
    const walk = (prepare: (engine: RescueEngine, start: number) => void) => {
      const engine = new RescueEngine("stuck");
      engine.startMission(MISSIONS[0]);
      train(engine, 1);
      engine.q.values.fill(0);
      prepare(engine, engine.cell);
      engine.startRescue();
      for (let i = 0; i < 2000 && engine.getSnapshot().phase === "rescue"; i++) engine.frame(0.1);
      return engine.getSnapshot().result!;
    };
    // Its best moves lead to an empty cell next to the start and straight back.
    const stuck = walk((engine, start) => {
      const go = (cell: number, action: number) => engine.env.act(cell, 0, action).cell;
      const out = [0, 1, 2, 3].find((action) => engine.maze.cells[go(start, action)] === "empty")!;
      const next = go(start, out);
      const back = [0, 1, 2, 3].find((action) => go(next, action) === start)!;
      engine.q.values[start * 4 + out] = 1;
      engine.q.values[next * 4 + back] = 1;
    });
    expect(stuck).toMatchObject({ outcome: "timeout", stuck: true, steps: 2, score: 0 });
    // With every move equally good it wanders, and crosses its own path without being stopped for it.
    const wandering = walk(() => {});
    expect(wandering.stuck).toBe(false);
    expect(wandering.steps).toBeGreaterThan(1);
  });

  it("pauses and resumes", () => {
    const engine = new RescueEngine("pause");
    engine.startMission(MISSIONS[0]);
    engine.setSpeed(600);
    engine.setRunning(true);
    engine.frame(0.05);
    engine.setRunning(false);
    const { cell } = engine;
    const { episode } = engine.getSnapshot();
    engine.frame(0.5);
    expect(engine.cell).toBe(cell);
    expect(engine.getSnapshot().episode).toBe(episode);
  });

  it("scores unused training and collected rewards", () => {
    expect(rescueScore(100, 100, 0)).toBe(500);
    expect(rescueScore(100, 50, 2)).toBe(1050);
  });
});
