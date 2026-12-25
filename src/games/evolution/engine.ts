import { createRng, type Rng } from "@/lib/rng";
import { Store } from "@/lib/store";
import { isCount, isFields, isNumber, isNumbers, packFloats, unpackFloats, type Fields } from "@/lib/validate";
import { breed, describeBrain, diversity, GENOME_LENGTH, randomGenome, type Genome } from "./genome";
import {
  createWorld,
  dropFood,
  fitnessOf,
  isOver,
  setFood,
  setPredators,
  steerToward,
  STEP,
  stepWorld,
  type Creature,
  type Steering,
  type World,
} from "./world";

export interface Settings {
  population: number;
  mutation: number;
  food: number;
  predators: boolean;
}

export interface Mission {
  id: string;
  title: string;
  brief: string;
  food: number;
  predators: boolean;
  /** Average fitness one generation must reach. */
  target: number;
  /** Generations allowed. */
  limit: number;
}

export const MISSIONS: Mission[] = [
  {
    id: "foragers",
    title: "First Foragers",
    brief: "Plenty of food, no predators",
    food: 45,
    predators: false,
    target: 130,
    limit: 15,
  },
  {
    id: "hunted",
    title: "Hunted",
    brief: "Three predators join the arena",
    food: 45,
    predators: true,
    target: 95,
    limit: 15,
  },
  {
    id: "lean",
    title: "Lean Times",
    brief: "Predators, and barely half the food",
    food: 25,
    predators: true,
    target: 68,
    limit: 18,
  },
];

/** Finds a mission by id. The daily mission is Hunted under a name taken from its seed. */
export function missionById(id: unknown, seed: string): Mission | null {
  if (id === "daily") return { ...MISSIONS[1], id: "daily", title: `Daily challenge ${seed.replace("daily-", "")}` };
  return MISSIONS.find((m) => m.id === id) ?? null;
}

/** The mission after this one, if there is one. */
export const nextMission = (id: string): Mission | undefined => {
  const index = MISSIONS.findIndex((m) => m.id === id);
  return index < 0 ? undefined : MISSIONS[index + 1];
};

export const DEFAULTS: Settings = { population: 60, mutation: 0.08, food: 45, predators: false };
export const DEFAULT_SEED = "darwin";
export const GENERATION_SECONDS = 20;
export const DUEL_SECONDS = 30;
export const DROPS_PER_GENERATION = 5;
/** Simulation time allowed per frame, leaving room to draw at 60 per second. */
const FRAME_BUDGET_MS = 10;
export const SPEEDS = [1, 4, 16, 64];

export type Phase = "title" | "evolve" | "won" | "lost" | "duel" | "duelOver";

export interface Champion {
  genome: Genome;
  fitness: number;
  food: number;
  age: number;
  generation: number;
}

interface CreatureView {
  fitness: number;
  food: number;
  age: number;
  energy: number;
  status: string;
}

export interface Snapshot {
  /** Counts runs, so the page can tell a new one from the last. */
  run: number;
  phase: Phase;
  paused: boolean;
  /** True while something moves, so the page must keep drawing. */
  active: boolean;
  skipping: boolean;
  seed: string;
  speed: number;
  settings: Settings;
  mission: Mission | null;
  generation: number;
  time: number;
  alive: number;
  population: number;
  liveAverage: number;
  best: readonly number[];
  average: readonly number[];
  diversity: number;
  drops: number;
  /** Food dropped by the player in the whole run. */
  dropsUsed: number;
  champion: (Champion & ReturnType<typeof describeBrain>) | null;
  watched: CreatureView | null;
  watchingLeader: boolean;
  score: number;
  duel: { player: CreatureView; rival: CreatureView; left: number; waiting: boolean } | null;
  duelWins: number;
}

/** A run as it stood when the current generation began. */
export interface SavedRun {
  mission: string | null;
  seed: string;
  settings: Settings;
  speed: number;
  generation: number;
  best: number[];
  average: number[];
  champion: (Omit<Champion, "genome"> & { genome: string }) | null;
  /** All genomes end to end, as packed 64-bit floats. */
  genomes: string;
  rng: number;
  dropsUsed: number;
  duelWins: number;
}

function parseSettings(v: unknown): Settings | null {
  if (!isFields(v) || !isNumber(v.mutation, 0, 1) || !isCount(v.population, 120) || v.population < 10) return null;
  if (!isCount(v.food, 100) || typeof v.predators !== "boolean") return null;
  return { population: v.population, mutation: v.mutation, food: v.food, predators: v.predators };
}

const validChampion = (c: Fields) =>
  [c.fitness, c.food, c.age, c.generation].every((n) => isNumber(n, 0)) &&
  unpackFloats(c.genome)?.length === GENOME_LENGTH;

/** Checks a saved run completely, so that `restore` cannot fail. */
export function parseSavedRun(v: unknown): SavedRun | null {
  if (!isFields(v) || typeof v.seed !== "string" || v.seed.length > 24) return null;
  if (v.mission !== null && !missionById(v.mission, v.seed)) return null;
  if (!parseSettings(v.settings) || !SPEEDS.includes(v.speed as number)) return null;
  if (!isNumbers(v.best) || !isNumbers(v.average) || v.best.length !== v.average.length) return null;
  if (v.generation !== v.best.length + 1 || !isNumber(v.rng) || !isCount(v.dropsUsed) || !isCount(v.duelWins))
    return null;
  if (v.champion !== null && !(isFields(v.champion) && validChampion(v.champion))) return null;
  const weights = unpackFloats(v.genomes);
  const population = (weights?.length ?? 0) / GENOME_LENGTH;
  if (!isCount(population, 120) || population < 10) return null;
  return v as unknown as SavedRun;
}

const view = (c: Creature): CreatureView => ({
  fitness: fitnessOf(c),
  food: c.food,
  age: c.age,
  energy: c.energy,
  status: c.alive ? "alive" : c.cause,
});

/** Winning early is worth more: 1000 points plus 100 per unused generation. */
export const missionScore = (mission: Mission, generationsUsed: number) =>
  1000 + 100 * Math.max(0, mission.limit - generationsUsed);

/** Owns the population, the current world, and the rules of each game mode. */
export class EvolutionEngine extends Store<Snapshot> {
  world: World;
  watched: Creature | null = null;
  private genomes: Genome[] = [];
  private lastFitness: number[] = [];
  private rng: Rng;
  private phase: Phase = "title";
  private run = 0;
  private paused = false;
  /** Set while the rest of a generation is computed at full speed. */
  private skipping = false;
  private speed = 1;
  private seed = DEFAULT_SEED;
  private settings: Settings = { ...DEFAULTS };
  private mission: Mission | null = null;
  private generation = 1;
  private best: number[] = [];
  private average: number[] = [];
  private spread = 0;
  private drops = DROPS_PER_GENERATION;
  private dropsUsed = 0;
  private champion: Champion | null = null;
  private score = 0;
  private duelWins = 0;
  private duelCount = 0;
  /** A duel holds still until the player first steers. */
  private duelWaiting = false;
  private duelReturn: Phase = "evolve";
  private pilotHeading: number | null = null;
  private pending = 0;
  private sincePublish = 0;

  constructor() {
    super();
    this.rng = createRng(this.seed);
    this.world = this.populate();
  }

  /** The creature the inspector follows: the player's pick, or the live leader. */
  get focus(): Creature | null {
    if (this.watched) return this.watched;
    let leader: Creature | null = null;
    for (const c of this.world.creatures) {
      if (!leader || fitnessOf(c) > fitnessOf(leader)) leader = c;
    }
    return leader;
  }

  protected snapshot(): Snapshot {
    const { creatures } = this.world;
    const inDuel = this.phase === "duel" || this.phase === "duelOver";
    return {
      run: this.run,
      phase: this.phase,
      paused: this.paused,
      active: this.skipping || (!this.paused && (this.phase === "evolve" || this.phase === "duel")),
      skipping: this.skipping,
      seed: this.seed,
      speed: this.speed,
      settings: this.settings,
      mission: this.mission,
      generation: this.generation,
      time: this.world.time,
      alive: creatures.filter((c) => c.alive).length,
      population: creatures.length,
      liveAverage: creatures.reduce((sum, c) => sum + fitnessOf(c), 0) / creatures.length,
      best: this.best,
      average: this.average,
      diversity: this.spread,
      drops: this.drops,
      dropsUsed: this.dropsUsed,
      champion: this.champion && { ...this.champion, ...describeBrain(this.champion.genome) },
      watched: this.focus && view(this.focus),
      watchingLeader: this.watched === null,
      score: this.score,
      duel: inDuel
        ? {
            player: view(creatures[0]),
            rival: view(creatures[1]),
            left: Math.max(0, this.world.duration - this.world.time),
            waiting: this.duelWaiting,
          }
        : null,
      duelWins: this.duelWins,
    };
  }

  /** Starts a mission, or the sandbox. A shared challenge also brings its seed and settings. */
  start(mission: Mission | null, seed = this.seed, settings = this.settings) {
    this.mission = mission;
    this.settings = { ...settings };
    if (mission) Object.assign(this.settings, { food: mission.food, predators: mission.predators });
    this.phase = "evolve";
    this.reset(seed);
  }

  /** The run as of the start of this generation, or null if there is nothing to resume. */
  save(): SavedRun | null {
    if (this.phase !== "evolve") return null;
    const genomes = new Float64Array(this.genomes.length * GENOME_LENGTH);
    this.genomes.forEach((g, i) => genomes.set(g, i * GENOME_LENGTH));
    return {
      mission: this.mission?.id ?? null,
      seed: this.seed,
      settings: this.settings,
      speed: this.speed,
      generation: this.generation,
      best: this.best,
      average: this.average,
      champion: this.champion && { ...this.champion, genome: packFloats(this.champion.genome) },
      genomes: packFloats(genomes),
      rng: this.rng.state,
      dropsUsed: this.dropsUsed,
      duelWins: this.duelWins,
    };
  }

  /** Continues a run accepted by `parseSavedRun`, paused at the start of its generation. */
  restore(run: SavedRun) {
    this.start(missionById(run.mission, run.seed), run.seed, run.settings);
    this.speed = run.speed;
    this.generation = run.generation;
    this.best = [...run.best];
    this.average = [...run.average];
    this.champion = run.champion && { ...run.champion, genome: unpackFloats(run.champion.genome)! };
    const weights = unpackFloats(run.genomes)!;
    this.genomes = Array.from({ length: weights.length / GENOME_LENGTH }, (_, i) =>
      weights.slice(i * GENOME_LENGTH, (i + 1) * GENOME_LENGTH),
    );
    this.rng.state = run.rng;
    this.world = this.populate();
    this.dropsUsed = run.dropsUsed;
    this.duelWins = run.duelWins;
    this.paused = true;
    this.publish();
  }

  /** Restarts from generation 1. The same seed and settings replay the same run. */
  reset(seed = this.seed) {
    this.run++;
    this.seed = seed.trim() || DEFAULT_SEED;
    this.rng = createRng(this.seed);
    this.generation = 1;
    this.best = [];
    this.average = [];
    this.champion = null;
    this.score = 0;
    this.dropsUsed = 0;
    this.duelWins = 0;
    this.duelCount = 0;
    this.paused = false;
    if (this.phase !== "title") this.phase = "evolve";
    this.genomes = [];
    this.world = this.populate();
    this.publish();
  }

  toTitle() {
    this.phase = "title";
    this.mission = null;
    this.settings = { ...DEFAULTS };
    this.speed = 1;
    this.reset(DEFAULT_SEED);
  }

  setPaused(paused: boolean) {
    this.paused = paused;
    this.publish();
  }

  setSpeed(speed: number) {
    this.speed = speed;
    this.publish();
  }

  /** Food and predators change at once; population and mutation at the next breeding. */
  configure(change: Partial<Settings>) {
    const next = { ...this.settings, ...change };
    if (this.mission) {
      next.food = this.mission.food;
      next.predators = this.mission.predators;
    }
    if (this.phase === "evolve") {
      if (next.food !== this.settings.food) setFood(this.world, next.food);
      if (next.predators !== this.settings.predators) setPredators(this.world, next.predators);
    }
    this.settings = next;
    this.publish();
  }

  /** After a mission ends, keep evolving the same population without a goal. */
  continueFreely() {
    this.mission = null;
    this.phase = "evolve";
    this.nextGeneration();
    this.publish();
  }

  /** Finishes the current generation immediately and breeds the next one. */
  stepGeneration() {
    if (this.phase !== "evolve") return;
    while (!isOver(this.world)) stepWorld(this.world);
    this.finishGeneration();
    this.publish();
  }

  /**
   * The same as stepGeneration, but spread over several frames so the page
   * keeps responding while a large population is computed.
   */
  skipGeneration() {
    if (this.phase !== "evolve") return;
    this.skipping = true;
    this.publish();
  }

  /** How far to draw creatures between their last two steps, from 0 to 1. */
  get blend() {
    const gliding = !this.paused && !this.skipping && (this.phase === "duel" || this.speed <= 4);
    return gliding ? Math.min(1, this.pending / STEP) : 1;
  }

  drop(x: number, y: number) {
    if (this.phase !== "evolve" || this.drops === 0) return;
    this.drops--;
    this.dropsUsed++;
    dropFood(this.world, x, y);
    this.publish();
  }

  /** Watch the creature under a point. Returns false if there is none. */
  watchAt(x: number, y: number): boolean {
    let found: Creature | null = null;
    let best = 16;
    for (const c of this.world.creatures) {
      const d = Math.hypot(c.x - x, c.y - y);
      if (c.alive && d < best) {
        best = d;
        found = c;
      }
    }
    if (found) this.watched = found;
    this.publish();
    return found !== null;
  }

  watchLeader() {
    this.watched = null;
    this.publish();
  }

  startDuel() {
    if (!this.champion) return;
    if (this.phase !== "duelOver" && this.phase !== "duel") this.duelReturn = this.phase;
    this.phase = "duel";
    this.paused = false;
    this.watched = null;
    this.pilotHeading = null;
    this.duelWaiting = true;
    this.skipping = false;
    this.pending = 0;
    this.duelCount++;
    const { genome } = this.champion;
    this.world = createWorld([genome, genome], {
      seed: `${this.seed}:duel:${this.duelCount}`,
      food: 20,
      predators: this.settings.predators,
      duration: DUEL_SECONDS,
    });
    this.publish();
  }

  /** Leaves the duel and returns to evolving, replaying the interrupted generation. */
  endDuel() {
    this.phase = this.duelReturn;
    this.world = this.populate();
    this.publish();
  }

  /** The direction the player wants to go in a duel, or null to coast. */
  setPilot(heading: number | null) {
    this.pilotHeading = heading;
  }

  frame(dt: number) {
    if (this.skipping) {
      const deadline = performance.now() + FRAME_BUDGET_MS;
      while (this.skipping && performance.now() < deadline) this.advance();
      this.publishSometimes(dt);
      return;
    }
    const running = (this.phase === "evolve" || this.phase === "duel") && !this.paused;
    if (!running) return;
    if (this.phase === "duel" && this.duelWaiting) {
      if (this.pilotHeading === null) return;
      this.duelWaiting = false;
    }
    const speed = this.phase === "duel" ? 1 : this.speed;
    this.pending += dt * speed;
    // Never let simulation work eat the whole frame; drop time instead.
    const deadline = performance.now() + FRAME_BUDGET_MS;
    while (this.pending >= STEP) {
      this.pending -= STEP;
      this.advance();
      if (this.phase !== "evolve" && this.phase !== "duel") {
        this.pending = 0;
        return;
      }
      if (performance.now() > deadline) this.pending = Math.min(this.pending, STEP);
    }
    this.publishSometimes(dt);
  }

  /** The numbers on screen refresh about 8 times a second, not every frame. */
  private publishSometimes(dt: number) {
    this.sincePublish += dt;
    if (this.sincePublish > 0.12) {
      this.sincePublish = 0;
      this.publish();
    }
  }

  private advance() {
    if (this.phase === "duel") {
      const me = this.world.creatures[0];
      const steering: Steering =
        this.pilotHeading === null ? { turn: 0, thrust: 0 } : steerToward(me, this.pilotHeading);
      stepWorld(this.world, { index: 0, steering });
      const rival = this.world.creatures[1];
      if (isOver(this.world) || (!me.alive && rival.food > me.food) || (!rival.alive && me.food > rival.food)) {
        this.phase = "duelOver";
        if (me.food > rival.food) this.duelWins++;
        this.publish();
      }
      return;
    }
    stepWorld(this.world);
    if (isOver(this.world)) {
      this.finishGeneration();
      this.publish();
    }
  }

  private finishGeneration() {
    const { creatures } = this.world;
    this.skipping = false;
    const fitness = creatures.map(fitnessOf);
    this.lastFitness = fitness;
    const top = fitness.indexOf(Math.max(...fitness));
    const average = fitness.reduce((a, b) => a + b, 0) / fitness.length;
    // New arrays, so React sees a changed reference and redraws the chart.
    this.best = [...this.best, fitness[top]];
    this.average = [...this.average, average];
    if (!this.champion || fitness[top] > this.champion.fitness) {
      this.champion = {
        genome: creatures[top].genome.slice(),
        fitness: fitness[top],
        food: creatures[top].food,
        age: creatures[top].age,
        generation: this.generation,
      };
    }
    if (this.mission && average >= this.mission.target) {
      this.phase = "won";
      this.score = missionScore(this.mission, this.generation);
    } else if (this.mission && this.generation >= this.mission.limit) {
      this.phase = "lost";
    } else {
      this.nextGeneration();
    }
  }

  private nextGeneration() {
    this.genomes = breed(this.genomes, this.lastFitness, this.settings.population, this.settings.mutation, this.rng);
    this.generation++;
    this.world = this.populate();
  }

  /** Creates the world for the current generation, seeding genomes if there are none. */
  private populate(): World {
    if (this.genomes.length === 0) {
      this.genomes = Array.from({ length: this.settings.population }, () => randomGenome(this.rng));
    }
    this.spread = diversity(this.genomes);
    this.watched = null;
    this.skipping = false;
    this.pending = 0;
    this.drops = DROPS_PER_GENERATION;
    return createWorld(this.genomes, {
      seed: `${this.seed}:${this.generation}`,
      food: this.settings.food,
      predators: this.settings.predators,
      duration: GENERATION_SECONDS,
    });
  }
}
