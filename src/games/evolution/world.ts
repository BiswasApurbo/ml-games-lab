import { atan2, cos, sin, wrapAngle } from "@/lib/dmath";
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

/** How close a creature's centre must come to eat. */
const BITE = CREATURE_RADIUS + FOOD_RADIUS + 2;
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
  px: number;
  py: number;
}

export interface Creature {
  genome: Genome;
  x: number;
  y: number;
  heading: number;
  /** Position before the latest step, so drawing can glide between steps. */
  px: number;
  py: number;
  energy: number;
  food: number;
  /** World time of the last meal, for the eating effect. */
  fedAt: number;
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

/** Fitness is always finite and never negative. */
export const fitnessOf = (c: Creature) => c.food * FOOD_FITNESS + c.age;

const at = (x: number, y: number) => ({ x, y, px: x, py: y });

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
      ...at(rng.range(WIDTH * 0.25, WIDTH * 0.75), rng.range(HEIGHT * 0.25, HEIGHT * 0.75)),
      heading: rng.range(-Math.PI, Math.PI),
      energy: START_ENERGY,
      food: 0,
      fedAt: -1,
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
    ...at(i % 2 === 0 ? 20 : WIDTH - 20, world.rng.range(20, HEIGHT - 20)),
    heading: i % 2 === 0 ? 0 : Math.PI,
  }));
}

export function dropFood(world: World, x: number, y: number) {
  world.food.push({ x: clamp(x, 8, WIDTH - 8), y: clamp(y, 8, HEIGHT - 8), dropped: true });
}

interface Spot {
  x: number;
  y: number;
  /** Absent for food and predators, which are always there to be sensed. */
  alive?: boolean;
}

/** Squared distance to the item that `nearest` last returned. */
let nearestSq = 0;

/** The closest living item within range, or null. Allocates nothing. */
function nearest<T extends Spot>(items: T[], x: number, y: number, range: number): T | null {
  let found: T | null = null;
  nearestSq = range * range;
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const dx = item.x - x;
    const dy = item.y - y;
    const d = dx * dx + dy * dy;
    if (d < nearestSq && item.alive !== false) {
      nearestSq = d;
      found = item;
    }
  }
  return found;
}

/** Distance to the wall along a unit direction. */
function wallAlong(x: number, y: number, dx: number, dy: number): number {
  const tx = dx > 1e-9 ? (WIDTH - x) / dx : dx < -1e-9 ? -x / dx : Infinity;
  const ty = dy > 1e-9 ? (HEIGHT - y) / dy : dy < -1e-9 ? -y / dy : Infinity;
  const t = tx < ty ? tx : ty;
  return t > 0 ? t : 0;
}

/** Distance from a point to the arena wall along an angle. */
export const wallDistance = (x: number, y: number, angle: number) => wallAlong(x, y, cos(angle), sin(angle));

/** Writes the direction and closeness of one target, relative to the heading. */
function look(c: Creature, offset: number, target: Spot | null, range: number, hx: number, hy: number) {
  const s = c.senses;
  if (!target) {
    s[offset] = s[offset + 1] = s[offset + 2] = 0;
    return;
  }
  const distance = Math.sqrt(nearestSq);
  const d = distance > 1e-6 ? distance : 1e-6;
  const dx = (target.x - c.x) / d;
  const dy = (target.y - c.y) / d;
  s[offset] = clamp(dx * hx + dy * hy, -1, 1);
  s[offset + 1] = clamp(dy * hx - dx * hy, -1, 1);
  s[offset + 2] = 1 - distance / range;
}

/** 1 at the wall, 0 when it is out of range. */
function wallCloseness(c: Creature, dx: number, dy: number): number {
  const distance = wallAlong(c.x, c.y, dx, dy);
  return distance < WALL_SENSE ? 1 - distance / WALL_SENSE : 0;
}

/** The side whiskers point 60 degrees left and right of the heading. */
const WHISKER_COS = 0.5;
const WHISKER_SIN = Math.sqrt(3) / 2;

/** Fills a creature's senses. Every value lies in [-1, 1]. */
export function sense(world: World, c: Creature) {
  const s = c.senses;
  const hx = cos(c.heading);
  const hy = sin(c.heading);
  look(c, 0, nearest(world.food, c.x, c.y, FOOD_SIGHT), FOOD_SIGHT, hx, hy);
  look(c, 3, nearest(world.predators, c.x, c.y, PREDATOR_SENSE), PREDATOR_SENSE, hx, hy);
  const cx = hx * WHISKER_COS;
  const cy = hy * WHISKER_COS;
  const sx = hx * WHISKER_SIN;
  const sy = hy * WHISKER_SIN;
  s[6] = wallCloseness(c, hx, hy);
  s[7] = wallCloseness(c, cx + sy, cy - sx);
  s[8] = wallCloseness(c, cx - sy, cy + sx);
  s[9] = c.energy / MAX_ENERGY;
}

function move(o: Creature | Predator, turn: number, distance: number, radius: number) {
  o.heading = wrapAngle(o.heading + turn);
  o.px = o.x;
  o.py = o.y;
  o.x = clamp(o.x + cos(o.heading) * distance, radius, WIDTH - radius);
  o.y = clamp(o.y + sin(o.heading) * distance, radius, HEIGHT - radius);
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

    // The nearest food was found before moving, so most steps can skip a second search.
    const foodDistance = (1 - c.senses[2]) * FOOD_SIGHT;
    const meal = foodDistance > BITE + SPEED * STEP + 0.01 ? null : nearest(world.food, c.x, c.y, BITE);
    if (meal) {
      c.food++;
      c.fedAt = world.time;
      c.energy = Math.min(MAX_ENERGY, c.energy + FOOD_ENERGY);
      if (meal.dropped) world.food.splice(world.food.indexOf(meal), 1);
      else Object.assign(meal, randomFood(world.rng));
    }
    if (c.energy <= 0) {
      c.energy = 0;
      c.alive = false;
      c.cause = "starved";
    }
  });

  for (const p of world.predators) {
    const prey = nearest(world.creatures, p.x, p.y, PREDATOR_SIGHT);
    const goal = prey
      ? wrapAngle(atan2(prey.y - p.y, prey.x - p.x) - p.heading)
      : wallDistance(p.x, p.y, p.heading) < 60
        ? 1
        : world.rng.range(-1, 1);
    const limit = PREDATOR_TURN * STEP;
    move(p, clamp(goal, -limit, limit), (prey ? 1 : 0.6) * PREDATOR_SPEED * STEP, PREDATOR_RADIUS);
    if (prey) {
      const dx = prey.x - p.x;
      const dy = prey.y - p.y;
      if (dx * dx + dy * dy < (PREDATOR_RADIUS + CREATURE_RADIUS) ** 2) {
        prey.alive = false;
        prey.cause = "caught";
      }
    }
  }
  world.time += STEP;
}

/** Steering that points a creature at a target heading as fast as its body allows. */
export function steerToward(c: Creature, heading: number): Steering {
  return { turn: clamp(wrapAngle(heading - c.heading) / (TURN_RATE * STEP), -1, 1), thrust: 1 };
}
