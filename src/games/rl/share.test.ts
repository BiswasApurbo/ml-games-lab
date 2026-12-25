import { describe, expect, it } from "vitest";
import { ACHIEVEMENTS } from "./achievements";
import { DEFAULTS, RescueEngine, rescueScore, thriftPoints } from "./engine";
import { mazeProblem, mazeRows, MISSIONS, nextMission, parseMaze, shortestPath } from "./maze";
import { MAX_SAVED_MAZES, missionById, parseSavedMazes, parseTraining } from "./save";
import { dailyMission, decodeMaze, decodeSetup, encodeMaze, encodeSetup, randomMaze } from "./share";

const mazes = MISSIONS.map((m) => parseMaze(m.rows));

describe("maze links", () => {
  it("round-trip every mission maze and its settings", () => {
    for (const maze of mazes) {
      expect(decodeMaze(encodeMaze(maze))).toEqual(maze);
      expect(parseMaze(mazeRows(maze))).toEqual(maze);
      const setup = { maze, settings: { alpha: 0.45, gamma: 0.9, epsilonDecay: 0.985 } };
      expect(decodeSetup(encodeSetup(setup))).toEqual(setup);
    }
  });
  it("reject codes that are not a full, legal maze", () => {
    const bad = [
      null,
      "",
      "hello",
      "116e",
      "118e",
      "999999e",
      "2s115e",
      "2g115e",
      "5r112e",
      "117x",
      "<b>",
      "e".repeat(5000),
    ];
    for (const code of bad) expect(decodeMaze(code)).toBeNull();
    expect(decodeSetup("?maze=oops")).toBeNull();
    expect(decodeMaze("117e")).not.toBeNull();
  });
  it("replace settings that are out of range", () => {
    expect(decodeSetup(`?maze=${encodeMaze(mazes[0])}&alpha=50&gamma=x`)!.settings).toEqual(DEFAULTS);
  });
});

describe("generated mazes", () => {
  it("are repeatable, solvable, and have reachable supplies", () => {
    for (let i = 0; i < 100; i++) {
      const maze = randomMaze(`s${i}`);
      expect(maze).toEqual(randomMaze(`s${i}`));
      expect(mazeProblem(maze)).toBeNull();
      expect(shortestPath(maze)).toBeGreaterThanOrEqual(14);
      maze.cells.forEach((c, cell) => c === "reward" && expect(shortestPath(maze, cell)).not.toBeNull());
    }
  });
  it("make daily missions the default settings can solve", () => {
    let solved = 0;
    for (let day = 1; day <= 28; day++) {
      const engine = new RescueEngine(`day${day}`);
      const mission = dailyMission(`2027-02-${String(day).padStart(2, "0")}`);
      engine.startMission(mission);
      // The engine publishes when the last allowed episode ends.
      while (engine.getSnapshot().episode < mission.episodes) engine.trainStep();
      engine.startRescue();
      for (let i = 0; i < 400 && engine.getSnapshot().phase === "rescue"; i++) engine.frame(0.2);
      if (engine.getSnapshot().result?.outcome === "goal") solved++;
    }
    expect(solved).toBeGreaterThanOrEqual(24);
  });
  it("have no next mission", () => {
    expect(nextMission("easy")?.id).toBe("medium");
    expect(nextMission("hard")).toBeUndefined();
    expect(nextMission("daily")).toBeUndefined();
  });
});

describe("saved training", () => {
  const trained = (mission = MISSIONS[1]) => {
    const engine = new RescueEngine("save");
    engine.startMission(mission);
    engine.setSpeed(6000);
    engine.setRunning(true);
    while (engine.getSnapshot().episode < 12) engine.frame(0.02);
    return engine;
  };
  it("restores what the robot learned", () => {
    const original = trained();
    const saved = parseTraining(JSON.parse(JSON.stringify(original.save())))!;
    const resumed = new RescueEngine("other");
    resumed.restore(saved);
    expect(resumed.q.values).toEqual(original.q.values);
    const [a, b] = [original.getSnapshot(), resumed.getSnapshot()];
    for (const key of ["mission", "episode", "epsilon", "successRate", "returns", "averages", "settings"] as const) {
      expect(b[key]).toEqual(a[key]);
    }
    expect(b).toMatchObject({ phase: "train", running: false });
  });
  it("remembers which day a daily maze belongs to", () => {
    const mission = dailyMission("2026-12-25");
    const saved = parseTraining(trained(mission).save())!;
    expect(saved.mission).toBe("daily-2026-12-25");
    expect(missionById(saved.mission)).toEqual(mission);
  });
  it("is absent before training and after the rescue starts", () => {
    const engine = new RescueEngine("x");
    engine.startMission(MISSIONS[0]);
    expect(engine.save()).toBeNull();
    const done = trained();
    done.startRescue();
    expect(done.save()).toBeNull();
  });
  it("is rejected when damaged", () => {
    const good = trained().save()!;
    const damage = [
      { maze: "117e" },
      { mission: "nope" },
      { q: good.q.slice(0, 80) },
      { epsilon: 4 },
      { episode: 0 },
      { returns: "" },
      { speed: 7 },
      { settings: { alpha: "fast" } },
      { outcomes: [1] },
    ];
    for (const change of damage) expect(parseTraining({ ...good, ...change })).toBeNull();
  });
  it("keeps only valid mazes, up to the limit", () => {
    const maze = encodeMaze(mazes[0]);
    expect(parseSavedMazes([{ name: "A", maze }, { name: "B", maze: "?" }, 4])).toEqual([{ name: "A", maze }]);
    expect(parseSavedMazes(Array(20).fill({ name: "A", maze }))).toHaveLength(MAX_SAVED_MAZES);
  });
});

describe("rescue rewards", () => {
  it("explains the score with parts that add up", () => {
    expect(500 + thriftPoints(60, 21) + 150 * 2).toBe(rescueScore(60, 21, 2));
  });
  it("award achievements only for what happened", () => {
    const base = new RescueEngine("a").getSnapshot();
    const result = { outcome: "goal", steps: 14, collected: 1, rewards: 1, score: 900 };
    const earned = (change: object) => ACHIEVEMENTS.filter((a) => a.earned({ ...base, ...change })).map((a) => a.id);
    const win = { phase: "result", mission: MISSIONS[0], episode: 30, shortest: 14, result };
    expect(earned({})).toEqual([]);
    expect(earned(win)).toEqual(["first", "quick", "supplies", "shortest"]);
    expect(earned({ ...win, result: { ...result, outcome: "trap" } })).toEqual([]);
    expect(earned({ ...win, mission: null })).toEqual(["architect"]);
    expect(earned({ ...win, mission: MISSIONS[2], episode: 140, shortest: 9 })).toEqual(["first", "hard", "supplies"]);
  });
});
