import { describe, expect, it } from "vitest";
import { ACHIEVEMENTS } from "./achievements";
import {
  ClassifierEngine,
  DRAW_LEVELS,
  drawPoints,
  explainDraw,
  explainFool,
  FOOL_LEVELS,
  foolPoints,
  multiplier,
  parseSavedGame,
} from "./engine";

describe("saved games", () => {
  it("resume at the same level with the same score, clock waiting", () => {
    const save = { mode: "draw" as const, level: 2, score: 900, streak: 3, bestStreak: 6, drawn: 9, misses: 1 };
    const engine = new ClassifierEngine();
    engine.restore(parseSavedGame(save)!);
    expect(engine.save()).toEqual(save);
    const { timeLeft } = engine.getSnapshot();
    expect(timeLeft).toBe(DRAW_LEVELS[2].seconds);
    engine.tick(5);
    expect(engine.getSnapshot()).toMatchObject({ timeLeft, waiting: true, active: false });
    engine.penDown({ x: 100, y: 100 });
    engine.tick(5);
    expect(engine.getSnapshot().timeLeft).toBe(timeLeft - 5);
  });
  it("only the first clock waits, and only when asked to", () => {
    const engine = new ClassifierEngine();
    engine.startDraw(true);
    expect(engine.getSnapshot().waiting).toBe(true);
    engine.startDraw();
    expect(engine.getSnapshot().waiting).toBe(false);
  });
  it("reject impossible progress", () => {
    const good = { mode: "fool", level: 7, score: 10, streak: 1, bestStreak: 1, drawn: 0, misses: 0 };
    expect(parseSavedGame(good)).toEqual(good);
    for (const change of [
      { level: 8 },
      { mode: "x" },
      { score: -1 },
      { score: NaN },
      { misses: 3 },
      { mode: "draw", level: 5 },
    ]) {
      expect(parseSavedGame({ ...good, ...change })).toBeNull();
    }
  });
});

describe("explained scores", () => {
  const parts = (text: string) => [...text.matchAll(/([\d.]+) for (?!level)/g)].map((m) => Number(m[1]));
  it("add up to the points awarded", () => {
    for (const streak of [1, 2, 7, 30]) {
      const draw = parts(explainDraw(0.873, 6.4, streak))
        .slice(0, 2)
        .reduce((a, b) => a + b);
      expect(Math.abs(draw * multiplier(streak) - drawPoints(0.873, 6.4, streak))).toBeLessThan(0.7);
      for (const hint of [true, false]) {
        const text = explainFool(3, 0.09, FOOL_LEVELS[3].budget, hint, streak);
        const fool = (400 + parts(text)[0]) * multiplier(streak);
        expect(Math.abs(fool - foolPoints(3, 0.09, FOOL_LEVELS[3].budget, hint, streak))).toBeLessThan(0.7);
        expect(text.includes("hint")).toBe(hint);
      }
    }
  });
});

describe("achievements", () => {
  const base = new ClassifierEngine().getSnapshot();
  const earned = (change: object) => ACHIEVEMENTS.filter((a) => a.earned({ ...base, ...change })).map((a) => a.id);
  it("reward streaks, thrift, and unaided attacks", () => {
    expect(earned({})).toEqual([]);
    expect(earned({ phase: "drawResult", streak: 4 })).toEqual([]);
    expect(earned({ phase: "drawResult", streak: 5 })).toEqual(["legible"]);
    expect(earned({ phase: "drawOver", drawn: 24 })).toEqual(["calligrapher"]);
    expect(earned({ phase: "drawOver", drawn: 23 })).toEqual([]);
    const { budget } = FOOL_LEVELS[3];
    expect(earned({ phase: "fooled", level: 3, cost: budget, hintUsed: true })).toEqual(["first"]);
    expect(earned({ phase: "fooled", level: 3, cost: budget / 2, hintUsed: false })).toEqual([
      "first",
      "thrifty",
      "unaided",
    ]);
  });
});
