import { describe, expect, it } from "vitest";
import { createRng } from "@/lib/rng";
import { DROPS_PER_GENERATION, EvolutionEngine, MISSIONS, missionScore } from "./engine";
import {
  breed,
  createActivations,
  crossover,
  describeBrain,
  diversity,
  GENOME_LENGTH,
  HIDDEN,
  INPUTS,
  mutate,
  randomGenome,
  select,
  think,
} from "./genome";
import {
  createWorld,
  CREATURE_RADIUS,
  fitnessOf,
  HEIGHT,
  isOver,
  sense,
  steerToward,
  STEP,
  stepWorld,
  wallDistance,
  WIDTH,
} from "./world";

const population = (n: number, seed = "pop") => {
  const rng = createRng(seed);
  return Array.from({ length: n }, () => randomGenome(rng));
};
const worldOf = (n: number, over = {}) =>
  createWorld(population(n), { seed: "w", food: 30, predators: true, duration: 20, ...over });

describe("neural network", () => {
  it("matches a hand-computed forward pass", () => {
    const g = new Float64Array(GENOME_LENGTH);
    g[0] = 0.5; // input 0 -> hidden 0
    g[INPUTS] = 0.25; // hidden 0 bias
    const out0 = HIDDEN * (INPUTS + 1);
    g[out0] = 2; // hidden 0 -> turn
    g[out0 + HIDDEN] = -0.1; // turn bias
    const input = new Float64Array(INPUTS);
    input[0] = 1;
    const act = createActivations();
    think(g, input, act);
    const h = Math.tanh(0.75);
    expect(act.hidden[0]).toBeCloseTo(h, 12);
    expect(act.output[0]).toBeCloseTo(Math.tanh(2 * h - 0.1), 12);
    expect(act.output[1]).toBe(0);
  });

  it("stays finite with extreme weights", () => {
    const act = createActivations();
    think(new Float64Array(GENOME_LENGTH).fill(6), new Float64Array(INPUTS).fill(1), act);
    expect([...act.hidden, ...act.output].every(Number.isFinite)).toBe(true);
  });
});

describe("genetic operators", () => {
  const [a, b] = population(2);

  it("crossover keeps the genome shape and only uses parent genes", () => {
    const child = crossover(a, b, createRng(1));
    expect(child).toHaveLength(GENOME_LENGTH);
    expect(child.every((w, i) => w === a[i] || w === b[i])).toBe(true);
    expect(child).not.toEqual(a);
    expect(child).not.toEqual(b);
  });

  it("mutation keeps shape, does not touch the parent, and scales with rate", () => {
    const before = a.slice();
    const changed = (rate: number) => {
      const child = mutate(a, rate, createRng(2));
      expect(child).toHaveLength(GENOME_LENGTH);
      return child.filter((w, i) => w !== a[i]).length;
    };
    expect(changed(0)).toBe(0);
    expect(changed(1)).toBe(GENOME_LENGTH);
    expect(changed(0.1)).toBeLessThan(changed(0.5));
    expect(a).toEqual(before);
  });

  it("mutation keeps weights bounded over many rounds", () => {
    const rng = createRng(3);
    let g = a;
    for (let i = 0; i < 500; i++) g = mutate(g, 1, rng);
    expect(g.every((w) => Math.abs(w) <= 6)).toBe(true);
  });

  it("selection favours fitter genomes", () => {
    const rng = createRng(4);
    const picks = Array.from({ length: 2000 }, () => select([1, 2, 3, 4], rng));
    const count = (i: number) => picks.filter((p) => p === i).length;
    expect(count(3)).toBeGreaterThan(count(2));
    expect(count(2)).toBeGreaterThan(count(0));
  });

  it("breeding keeps elites unchanged and hits the requested size", () => {
    const pop = population(10);
    const fitness = pop.map((_, i) => i);
    for (const size of [1, 5, 10, 37]) {
      const next = breed(pop, fitness, size, 0.5, createRng(5));
      expect(next).toHaveLength(size);
      expect(next[0]).toEqual(pop[9]);
      expect(next.every((g) => g.length === GENOME_LENGTH)).toBe(true);
    }
  });

  it("diversity is zero for clones and positive otherwise", () => {
    expect(diversity([a, a, a])).toBeCloseTo(0, 12);
    expect(diversity([a, b])).toBeGreaterThan(0);
    expect(diversity([])).toBe(0);
  });

  it("describes a brain from its weights", () => {
    const g = new Float64Array(GENOME_LENGTH);
    g[1] = -4;
    expect(describeBrain(g)).toEqual({
      weights: GENOME_LENGTH,
      meanWeight: 4 / GENOME_LENGTH,
      strongestInput: "food to side",
    });
  });
});

describe("world", () => {
  it("keeps every creature inside, finite, and with non-negative fitness", () => {
    const world = worldOf(40);
    while (!isOver(world)) {
      stepWorld(world);
      for (const c of world.creatures) {
        expect(c.x >= CREATURE_RADIUS && c.x <= WIDTH - CREATURE_RADIUS).toBe(true);
        expect(c.y >= CREATURE_RADIUS && c.y <= HEIGHT - CREATURE_RADIUS).toBe(true);
        expect(Number.isFinite(fitnessOf(c)) && fitnessOf(c) >= 0).toBe(true);
      }
    }
    expect(world.creatures.some((c) => !c.alive)).toBe(true);
  });

  it("produces senses within [-1, 1]", () => {
    const world = worldOf(20);
    for (let i = 0; i < 200; i++) stepWorld(world);
    for (const c of world.creatures) {
      sense(world, c);
      expect(c.senses.every((s) => s >= -1 && s <= 1)).toBe(true);
    }
  });

  it("reports food direction relative to heading", () => {
    const world = worldOf(1, { food: 1, predators: false });
    const c = world.creatures[0];
    Object.assign(c, { x: 400, y: 300, heading: 0 });
    Object.assign(world.food[0], { x: 400, y: 400 }); // directly to the right (+y)
    sense(world, c);
    expect(c.senses[0]).toBeCloseTo(0);
    expect(c.senses[1]).toBeCloseTo(1);
    expect([c.senses[3], c.senses[4], c.senses[5]]).toEqual([0, 0, 0]);
  });

  it("measures wall distance", () => {
    expect(wallDistance(100, 100, 0)).toBeCloseTo(WIDTH - 100);
    expect(wallDistance(100, 100, Math.PI)).toBeCloseTo(100);
    expect(wallDistance(100, 100, -Math.PI / 2)).toBeCloseTo(100);
  });

  it("starves a creature that never eats", () => {
    const world = worldOf(1, { food: 0, predators: false });
    while (!isOver(world)) stepWorld(world);
    expect(world.creatures[0]).toMatchObject({ alive: false, cause: "starved", food: 0 });
  });

  it("feeds a creature on top of food and regrows natural food", () => {
    const world = worldOf(1, { food: 1, predators: false });
    const c = world.creatures[0];
    Object.assign(world.food[0], { x: c.x, y: c.y });
    stepWorld(world);
    expect(c.food).toBe(1);
    expect(world.food).toHaveLength(1);
    expect(fitnessOf(c)).toBeCloseTo(10 + STEP);
  });

  it("steers a piloted creature toward a heading", () => {
    const world = worldOf(1, { food: 0, predators: false });
    for (let i = 0; i < 90; i++) {
      stepWorld(world, { index: 0, steering: steerToward(world.creatures[0], 1) });
    }
    expect(world.creatures[0].heading).toBeCloseTo(1, 1);
  });
});

describe("engine", () => {
  const run = (seed: string, generations: number, change = {}) => {
    const engine = new EvolutionEngine();
    engine.start(null);
    engine.configure(change);
    engine.reset(seed);
    for (let i = 0; i < generations; i++) engine.stepGeneration();
    return engine.getSnapshot();
  };

  it("average fitness clearly improves under default settings", () => {
    const { average } = run("darwin", 12);
    const early = (average[0] + average[1]) / 2;
    const late = (average[10] + average[11]) / 2;
    expect(late).toBeGreaterThan(early * 2);
  });

  it("replays exactly from the same seed and differs for another", () => {
    const small = { population: 20 };
    expect(run("a", 3, small).average).toEqual(run("a", 3, small).average);
    expect(run("a", 3, small).average).not.toEqual(run("b", 3, small).average);
  });

  it("higher mutation keeps more diversity", () => {
    const small = { population: 30 };
    expect(run("a", 15, { ...small, mutation: 0.8 }).diversity).toBeGreaterThan(
      2 * run("a", 15, { ...small, mutation: 0 }).diversity,
    );
  });

  it("applies population changes at the next generation", () => {
    const engine = new EvolutionEngine();
    engine.start(null);
    engine.configure({ population: 15 });
    expect(engine.getSnapshot().population).toBe(60);
    engine.stepGeneration();
    expect(engine.getSnapshot().population).toBe(15);
  });

  it("applies food and predator changes at once, unless a mission fixes them", () => {
    const engine = new EvolutionEngine();
    engine.start(null);
    engine.configure({ food: 10, predators: true });
    expect(engine.world.food).toHaveLength(10);
    expect(engine.world.predators).toHaveLength(3);
    engine.start(MISSIONS[0]);
    engine.configure({ food: 80, predators: true });
    expect(engine.world.food).toHaveLength(MISSIONS[0].food);
    expect(engine.world.predators).toHaveLength(0);
  });

  it("pauses, resumes, and resets", () => {
    const engine = new EvolutionEngine();
    engine.start(null);
    engine.frame(0.05);
    const t = engine.world.time;
    expect(t).toBeGreaterThan(0);
    engine.setPaused(true);
    engine.frame(0.05);
    expect(engine.world.time).toBe(t);
    engine.stepGeneration();
    expect(engine.getSnapshot()).toMatchObject({ generation: 2, paused: true });
    engine.reset();
    expect(engine.getSnapshot()).toMatchObject({ generation: 1, best: [], champion: null, paused: false, time: 0 });
  });

  it("skipping over several frames gives exactly the same result as stepping at once", () => {
    const [a, b] = [new EvolutionEngine(), new EvolutionEngine()];
    a.start(null);
    b.start(null);
    b.setPaused(true);
    a.stepGeneration();
    b.skipGeneration();
    expect(b.getSnapshot().active).toBe(true);
    for (let i = 0; i < 10000 && b.getSnapshot().skipping; i++) b.frame(0.016);
    expect(b.getSnapshot().average).toEqual(a.getSnapshot().average);
    expect(b.getSnapshot()).toMatchObject({ generation: 2, paused: true, active: false });
  });

  it("limits food drops per generation", () => {
    const engine = new EvolutionEngine();
    engine.start(null);
    const before = engine.world.food.length;
    for (let i = 0; i < DROPS_PER_GENERATION + 3; i++) engine.drop(100, 100);
    expect(engine.world.food.length).toBe(before + DROPS_PER_GENERATION);
    expect(engine.getSnapshot().drops).toBe(0);
  });

  it("loses a mission at the generation limit and wins at the target", () => {
    const engine = new EvolutionEngine();
    engine.configure({ population: 10 });
    engine.start({ ...MISSIONS[0], limit: 2, target: 1e6 });
    engine.stepGeneration();
    expect(engine.getSnapshot().phase).toBe("evolve");
    engine.stepGeneration();
    expect(engine.getSnapshot()).toMatchObject({ phase: "lost", score: 0 });
    engine.start({ ...MISSIONS[0], limit: 5, target: 1 });
    engine.stepGeneration();
    expect(engine.getSnapshot()).toMatchObject({ phase: "won", score: missionScore({ ...MISSIONS[0], limit: 5 }, 1) });
  });

  it("runs a duel to a result and returns to evolution", () => {
    const engine = new EvolutionEngine();
    engine.configure({ population: 10 });
    engine.start(null);
    engine.startDuel();
    expect(engine.getSnapshot().phase).toBe("evolve"); // no champion yet
    engine.stepGeneration();
    engine.startDuel();
    expect(engine.getSnapshot().duel).not.toBeNull();
    engine.frame(0.05);
    expect(engine.world.time).toBe(0); // waits for the player to move
    engine.setPilot(0);
    for (let i = 0; i < 2000 && engine.getSnapshot().phase === "duel"; i++) engine.frame(0.05);
    expect(engine.getSnapshot().phase).toBe("duelOver");
    engine.endDuel();
    expect(engine.getSnapshot()).toMatchObject({ phase: "evolve", generation: 2, population: 10, duel: null });
  });

  it("keeps breeding from real fitness after a win, even with a duel in between", () => {
    const engine = new EvolutionEngine();
    engine.configure({ population: 10 });
    engine.start({ ...MISSIONS[0], target: 1 });
    engine.stepGeneration();
    engine.startDuel();
    engine.endDuel();
    engine.continueFreely();
    const snap = engine.getSnapshot();
    expect(snap).toMatchObject({ phase: "evolve", generation: 2, mission: null });
    // The champion survives as an elite in slot 0.
    expect(engine.world.creatures[0].genome).toEqual(snap.champion?.genome);
  });
});
