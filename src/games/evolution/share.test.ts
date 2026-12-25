import { describe, expect, it } from "vitest";
import { ACHIEVEMENTS } from "./achievements";
import { DEFAULTS, EvolutionEngine, missionById, MISSIONS, nextMission, parseSavedRun } from "./engine";
import { dailyChallenge, decodeChallenge, encodeChallenge } from "./share";

describe("shared challenges", () => {
  it("round-trips missions, the sandbox, and the daily challenge", () => {
    const settings = { population: 85, mutation: 0.13, food: 45, predators: true };
    const cases = [
      { mission: MISSIONS[1], seed: "a b&c=1#é", settings },
      { mission: null, seed: "x", settings: { ...settings, food: 10, predators: false } },
      dailyChallenge("2026-12-25"),
    ];
    for (const challenge of cases) expect(decodeChallenge(encodeChallenge(challenge))).toEqual(challenge);
  });
  it("ignores links without a seed and repairs bad values", () => {
    expect(decodeChallenge("")).toBeNull();
    expect(decodeChallenge("?seed=%20")).toBeNull();
    const odd = decodeChallenge(`?seed=${"z".repeat(99)}&mission=nope&population=1e9&mutation=abc&food=-4`)!;
    expect(odd).toEqual({ mission: null, seed: "z".repeat(24), settings: DEFAULTS });
  });
  it("cannot loosen a mission's rules through a link", () => {
    const c = decodeChallenge("?seed=x&mission=lean&food=100&predators=0")!;
    expect(c.settings).toMatchObject({ food: 25, predators: true });
  });
  it("replays the same run from a link", () => {
    const [a, b] = [new EvolutionEngine(), new EvolutionEngine()];
    a.start(null, "shared", { ...DEFAULTS, population: 20 });
    const c = decodeChallenge(encodeChallenge(a.getSnapshot()))!;
    b.start(c.mission, c.seed, c.settings);
    for (let i = 0; i < 2; i++) [a, b].forEach((e) => e.stepGeneration());
    expect(b.getSnapshot().average).toEqual(a.getSnapshot().average);
  });
  it("has no mission after the last one or after a daily challenge", () => {
    expect(nextMission("foragers")?.id).toBe("hunted");
    expect(nextMission("lean")).toBeUndefined();
    expect(nextMission("daily")).toBeUndefined();
    expect(missionById("daily", "daily-2026-01-02")?.title).toBe("Daily challenge 2026-01-02");
  });
});

describe("saved runs", () => {
  const played = () => {
    const engine = new EvolutionEngine();
    engine.start(MISSIONS[2], "keep", { ...DEFAULTS, population: 20 });
    engine.drop(50, 50);
    engine.stepGeneration();
    engine.stepGeneration();
    return engine;
  };
  it("continue exactly as if never interrupted", () => {
    const original = played();
    const run = parseSavedRun(JSON.parse(JSON.stringify(original.save())))!;
    const resumed = new EvolutionEngine();
    resumed.restore(run);
    expect(resumed.getSnapshot()).toMatchObject({ generation: 3, paused: true, dropsUsed: 1, mission: { id: "lean" } });
    for (let i = 0; i < 2; i++) [original, resumed].forEach((e) => e.stepGeneration());
    expect(resumed.getSnapshot().average).toEqual(original.getSnapshot().average);
    expect(resumed.getSnapshot().champion).toEqual(original.getSnapshot().champion);
  });
  it("do not exist on the title screen", () => {
    expect(new EvolutionEngine().save()).toBeNull();
  });
  it("are rejected when damaged", () => {
    const good = played().save()!;
    expect(parseSavedRun(good)).not.toBeNull();
    const damage = [
      { seed: 5 },
      { mission: "nope" },
      { generation: 9 },
      { genomes: good.genomes.slice(0, 400) },
      { best: [1, null] },
      { rng: "x" },
      { speed: 1000 },
      { settings: { ...good.settings, population: 1e9 } },
      { champion: { ...good.champion, genome: "" } },
    ];
    for (const change of damage) expect(parseSavedRun({ ...good, ...change })).toBeNull();
    expect(parseSavedRun(null)).toBeNull();
  });
});

describe("achievements", () => {
  const base = new EvolutionEngine().getSnapshot();
  const earned = (change: object) => ACHIEVEMENTS.filter((a) => a.earned({ ...base, ...change })).map((a) => a.id);
  it("are earned by winning, not by playing", () => {
    expect(earned({})).toEqual([]);
    expect(earned({ phase: "evolve", mission: MISSIONS[1] })).toEqual([]);
    expect(earned({ phase: "lost", mission: MISSIONS[1] })).toEqual([]);
    expect(earned({ phase: "won", mission: MISSIONS[1], generation: 14, dropsUsed: 3 })).toEqual(["first", "hunted"]);
    expect(earned({ phase: "won", mission: MISSIONS[0], generation: 10, dropsUsed: 0 })).toEqual([
      "first",
      "early",
      "wild",
    ]);
  });
  it("need a real duel win", () => {
    const duel = (player: number, rival: number) => ({
      phase: "duelOver",
      duel: { player: { food: player }, rival: { food: rival } },
    });
    expect(earned(duel(3, 3))).toEqual([]);
    expect(earned(duel(4, 3))).toEqual(["duel"]);
  });
});
