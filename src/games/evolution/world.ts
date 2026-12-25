import { createRng, type Rng } from "@/lib/rng";
import { createActivations, INPUTS, think, type Activations, type Genome } from "./genome";

export const WIDTH = 900;
export const HEIGHT = 560;
/** The simulation always advances in fixed steps, whatever the display rate. */
export const STEP = 1 / 60;
export const CREATURE_RADIUS = 7;
export const FOOD_RADIUS = 4;
export const PREDATOR_RADIUS = 11;
export const PREDATOR_COUNT = 3;
export const MAX_ENERGY = 10;
export const FOOD_FITNESS = 10;

const START_ENERGY = 8;
const FOOD_ENERGY = 3;
const SPEED = 130;
const TURN_RATE = 4.5;
const PREDATOR_SPEED = 100;
const PREDATOR_TURN = 2.4;
const PREDATOR_SIGHT = 170;
const FOOD_SIGHT = 260;
const PREDATOR_SENSE = 200;
const WALL_SENSE = 120;

export interface Food {
  x: number;
  y: number;
  /** Player-dropped food is eaten once; natural food regrows elsewhere. */
  dropped: boolean;
}

export interface Predator {
  x: number;
  y: number;
  heading: number;
}

export interface Creature {
  genome: Genome;
  x: number;
  y: number;
  heading: number;
  energy: number;
  food: number;
  /** Seconds survived. */
  age: number;
  alive: boolean;
  cause: "" | "starved" | "caught";
  senses: Float64Array;
  brain: Activations;
}

/** Turn in [-1, 1] and thrust in [0, 1], from a brain or from the player. */
export interface Steering {
  turn: number;
  thrust: number;
}

export interface World {
  creatures: Creature[];
  food: Food[];
  predators: Predator[];
  time: number;
  duration: number;
  rng: Rng;
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Fitness is always finite and never negative. */
export const fitnessOf = (c: Creature) => c.food * FOOD_FITNESS + c.age;

const randomFood = (rng: Rng): Food => ({
  x: rng.range(20, WIDTH - 20),
  y: rng.range(20, HEIGHT - 20),
  dropped: false,
});

export function createWorld(
  genomes: Genome[],
  options: { seed: string; food: number; predators: boolean; duration: number },
): World {
  const rng = createRng(options.seed);
  const world: World = {
    creatures: genomes.map((genome) => ({
      genome,
      // Creatures start near the middle and predators start at the edge.
      x: rng.range(WIDTH * 0.25, WIDTH * 0.75),
      y: rng.range(HEIGHT * 0.25, HEIGHT * 0.75),
      heading: rng.range(-Math.PI, Math.PI),
      energy: START_ENERGY,
      food: 0,
      age: 0,
      alive: true,
      cause: "",
      senses: new Float64Array(INPUTS),
      brain: createActivations(),
    })),
    food: [],
    predators: [],
    time: 0,
    duration: options.duration,
    rng,
  };
  setFood(world, options.food);
  setPredators(world, options.predators);
  return world;
}

/** Adjusts natural food to `count` pieces without touching player drops. */
export function setFood(world: World, count: number) {
  const natural = world.food.filter((f) => !f.dropped);
  while (natural.length < count) natural.push(randomFood(world.rng));
  world.food = [...natural.slice(0, count), ...world.food.filter((f) => f.dropped)];
}

export function setPredators(world: World, on: boolean) {
  world.predators = Array.from({ length: on ? PREDATOR_COUNT : 0 }, (_, i) => ({
    x: i % 2 === 0 ? 20 : WIDTH - 20,
    y: world.rng.range(20, HEIGHT - 20),
    heading: i % 2 === 0 ? 0 : Math.PI,
  }));
}

export function dropFood(world: World, x: number, y: number) {
  world.food.push({ x: clamp(x, 8, WIDTH - 8), y: clamp(y, 8, HEIGHT - 8), dropped: true });
}

function nearest<T extends { x: number; y: number }>(items: T[], x: number, y: number, range: number) {
  let found: T | null = null;
  let best = range * range;
  for (const item of items) {
    const d = (item.x - x) ** 2 + (item.y - y) ** 2;
    if (d < best) {
      best = d;
      found = item;
    }
  }
  return found && { item: found, distance: Math.sqrt(best) };
}

/** Distance from a point to the arena wall along a direction. */
export function wallDistance(x: number, y: number, angle: number): number {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const tx = dx > 1e-9 ? (WIDTH - x) / dx : dx < -1e-9 ? -x / dx : Infinity;
  const ty = dy > 1e-9 ? (HEIGHT - y) / dy : dy < -1e-9 ? -y / dy : Infinity;
  return Math.max(0, Math.min(tx, ty));
}

/** Fills a creature's senses. Every value lies in [-1, 1]. */
export function sense(world: World, c: Creature) {
  const s = c.senses;
  const cos = Math.cos(c.heading);
  const sin = Math.sin(c.heading);
  const look = (offset: number, target: ReturnType<typeof nearest>, range: number) => {
    if (!target) {
      s[offset] = s[offset + 1] = s[offset + 2] = 0;
      return;
    }
    const d = Math.max(target.distance, 1e-6);
    const dx = (target.item.x - c.x) / d;
    const dy = (target.item.y - c.y) / d;
    s[offset] = clamp(dx * cos + dy * sin, -1, 1);
    s[offset + 1] = clamp(dy * cos - dx * sin, -1, 1);
    s[offset + 2] = 1 - target.distance / range;
  };
  look(0, nearest(world.food, c.x, c.y, FOOD_SIGHT), FOOD_SIGHT);
  look(3, nearest(world.predators, c.x, c.y, PREDATOR_SENSE), PREDATOR_SENSE);
  const wall = (angle: number) => 1 - Math.min(1, wallDistance(c.x, c.y, c.heading + angle) / WALL_SENSE);
  s[6] = wall(0);
  s[7] = wall(-Math.PI / 3);
  s[8] = wall(Math.PI / 3);
  s[9] = c.energy / MAX_ENERGY;
}

function move(o: { x: number; y: number; heading: number }, turn: number, distance: number, radius: number) {
  o.heading = wrap(o.heading + turn);
  o.x = clamp(o.x + Math.cos(o.heading) * distance, radius, WIDTH - radius);
  o.y = clamp(o.y + Math.sin(o.heading) * distance, radius, HEIGHT - radius);
}

export const isOver = (world: World) => world.time >= world.duration || world.creatures.every((c) => !c.alive);

/**
 * Advances the world by one fixed step. `pilot` lets the player steer one
 * creature through the same body, with the same speed and turning limits.
 */
export function stepWorld(world: World, pilot?: { index: number; steering: Steering }) {
  world.creatures.forEach((c, index) => {
    if (!c.alive) return;
    sense(world, c);
    think(c.genome, c.senses, c.brain);
    let turn = c.brain.output[0];
    let thrust = (c.brain.output[1] + 1) / 2;
    if (pilot?.index === index) {
      turn = clamp(pilot.steering.turn, -1, 1);
      thrust = clamp(pilot.steering.thrust, 0, 1);
    }
    move(c, turn * TURN_RATE * STEP, thrust * SPEED * STEP, CREATURE_RADIUS);
    c.age += STEP;
    // Moving costs energy, so standing still is cheap but finds nothing.
    c.energy -= (0.6 + 0.4 * thrust) * STEP;

    const meal = nearest(world.food, c.x, c.y, CREATURE_RADIUS + FOOD_RADIUS + 2);
    if (meal) {
      c.food++;
      c.energy = Math.min(MAX_ENERGY, c.energy + FOOD_ENERGY);
      if (meal.item.dropped) world.food.splice(world.food.indexOf(meal.item), 1);
      else Object.assign(meal.item, randomFood(world.rng));
    }
    if (c.energy <= 0) {
      c.energy = 0;
      c.alive = false;
      c.cause = "starved";
    }
  });

  for (const p of world.predators) {
    const living = world.creatures.filter((c) => c.alive);
    const prey = nearest(living, p.x, p.y, PREDATOR_SIGHT);
    const goal = prey
      ? wrap(Math.atan2(prey.item.y - p.y, prey.item.x - p.x) - p.heading)
      : wallDistance(p.x, p.y, p.heading) < 60
        ? 1
        : world.rng.range(-1, 1);
    const limit = PREDATOR_TURN * STEP;
    move(p, clamp(goal, -limit, limit), (prey ? 1 : 0.6) * PREDATOR_SPEED * STEP, PREDATOR_RADIUS);
    if (prey && Math.hypot(prey.item.x - p.x, prey.item.y - p.y) < PREDATOR_RADIUS + CREATURE_RADIUS) {
      prey.item.alive = false;
      prey.item.cause = "caught";
    }
  }
  world.time += STEP;
}

/** Steering that points a creature at a target heading as fast as its body allows. */
export function steerToward(c: Creature, heading: number): Steering {
  return { turn: clamp(wrap(heading - c.heading) / (TURN_RATE * STEP), -1, 1), thrust: 1 };
}
