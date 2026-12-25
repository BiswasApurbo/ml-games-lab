import { HIDDEN, INPUT_LABELS, INPUTS, OUTPUT_LABELS, OUTPUTS } from "./genome";
import {
  CREATURE_RADIUS,
  FOOD_RADIUS,
  HEIGHT,
  MAX_ENERGY,
  PREDATOR_RADIUS,
  WIDTH,
  type Creature,
  type Food,
  type World,
} from "./world";

const INK = "#e9eef3";
const ACCENT = "#7bd88f";
const PLAYER = "#ffffff";
const FOOD = "#e8c65a";
const DANGER = "#ff8a80";

interface Mover {
  x: number;
  y: number;
  px: number;
  py: number;
  heading: number;
}

/** Draws `shape` at a moving object, `blend` of the way through its last step. */
function placed(ctx: CanvasRenderingContext2D, o: Mover, blend: number, base: DOMMatrix, shape: () => void) {
  const c = Math.cos(o.heading) * base.a;
  const s = Math.sin(o.heading) * base.a;
  const x = o.px + (o.x - o.px) * blend;
  const y = o.py + (o.y - o.py) * blend;
  ctx.setTransform(c, s, -s, c, x * base.a, y * base.d);
  shape();
}

/** Shapes are built once and reused, instead of being traced for every creature. */
const shapes = () => {
  const r = CREATURE_RADIUS;
  const creature = new Path2D();
  creature.moveTo(r * 1.5, 0);
  creature.quadraticCurveTo(0, -r * 1.3, -r, -r * 0.55);
  creature.quadraticCurveTo(-r * 0.4, 0, -r, r * 0.55);
  creature.quadraticCurveTo(0, r * 1.3, r * 1.5, 0);
  const predator = new Path2D();
  for (let i = 0; i < 16; i++) {
    const reach = PREDATOR_RADIUS * (i % 2 === 0 ? 1.35 : 0.8);
    const a = (i / 16) * Math.PI * 2;
    predator.lineTo(Math.cos(a) * reach, Math.sin(a) * reach);
  }
  predator.closePath();
  const eye = new Path2D();
  eye.arc(4, 0, 3, 0, Math.PI * 2);
  const grid = new Path2D();
  for (let x = 60; x < WIDTH; x += 60) {
    grid.moveTo(x, 0);
    grid.lineTo(x, HEIGHT);
  }
  for (let y = 60; y < HEIGHT; y += 60) {
    grid.moveTo(0, y);
    grid.lineTo(WIDTH, y);
  }
  return { creature, predator, eye, grid };
};
let cache: ReturnType<typeof shapes> | null = null;

/** Food is a round seed; food you dropped has a ring, so shape carries meaning too. */
function drawFood(ctx: CanvasRenderingContext2D, food: Food[]) {
  ctx.beginPath();
  for (const f of food) {
    ctx.moveTo(f.x + FOOD_RADIUS, f.y);
    ctx.arc(f.x, f.y, FOOD_RADIUS, 0, Math.PI * 2);
  }
  ctx.fillStyle = FOOD;
  ctx.fill();
  ctx.beginPath();
  for (const f of food) {
    if (!f.dropped) continue;
    ctx.moveTo(f.x + FOOD_RADIUS + 4, f.y);
    ctx.arc(f.x, f.y, FOOD_RADIUS + 4, 0, Math.PI * 2);
  }
  ctx.strokeStyle = FOOD;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

const EAT_SECONDS = 0.35;

/** A ring that opens around a creature that just ate. */
function drawMeals(ctx: CanvasRenderingContext2D, world: World) {
  ctx.strokeStyle = FOOD;
  ctx.lineWidth = 2;
  for (const c of world.creatures) {
    const t = (world.time - c.fedAt) / EAT_SECONDS;
    if (c.fedAt < 0 || t > 1 || !c.alive) continue;
    ctx.globalAlpha = 1 - t;
    ctx.beginPath();
    ctx.arc(c.x, c.y, 8 + 12 * t, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function ring(ctx: CanvasRenderingContext2D, c: Creature, blend: number, color: string, label: string) {
  const x = c.px + (c.x - c.px) * blend;
  const y = c.py + (c.y - c.py) * blend;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  // The ring is also the energy gauge: a full circle is a full stomach.
  ctx.arc(x, y, 15, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (c.energy / MAX_ENERGY));
  ctx.stroke();
  if (label) {
    ctx.fillStyle = INK;
    ctx.font = "600 13px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(label, Math.max(40, Math.min(WIDTH - 40, x)), y > 34 ? y - 21 : y + 32);
  }
}

export function drawWorld(
  ctx: CanvasRenderingContext2D,
  world: World,
  options: {
    focus: Creature | null;
    duel: boolean;
    cursor: { x: number; y: number } | null;
    blend: number;
    effects: boolean;
  },
) {
  const { creature, predator, eye, grid } = (cache ??= shapes());
  const { blend } = options;
  ctx.strokeStyle = "#1c232c";
  ctx.lineWidth = 1;
  ctx.stroke(grid);
  drawFood(ctx, world.food);

  const base = ctx.getTransform();
  world.creatures.forEach((c, i) => {
    // Brighter means more food eaten so far.
    ctx.globalAlpha = !c.alive ? 0.35 : options.duel ? 1 : 0.45 + 0.55 * Math.min(1, c.food / 12);
    ctx.fillStyle = !c.alive ? "#66758a" : options.duel && i === 0 ? PLAYER : ACCENT;
    placed(ctx, c, c.alive ? blend : 1, base, () => ctx.fill(creature));
  });
  ctx.globalAlpha = 1;
  for (const p of world.predators) {
    placed(ctx, p, blend, base, () => {
      ctx.fillStyle = DANGER;
      ctx.fill(predator);
      ctx.fillStyle = "#0e1116";
      ctx.fill(eye);
    });
  }
  ctx.setTransform(base);
  if (options.effects) drawMeals(ctx, world);

  if (options.duel) {
    ring(ctx, world.creatures[1], blend, ACCENT, "Champion");
    ring(ctx, world.creatures[0], blend, PLAYER, "You");
  } else if (options.focus?.alive) {
    ring(ctx, options.focus, blend, INK, "");
  }
  if (options.cursor) {
    const { x, y } = options.cursor;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - 12, y);
    ctx.lineTo(x + 12, y);
    ctx.moveTo(x, y - 12);
    ctx.lineTo(x, y + 12);
    ctx.stroke();
  }
}

export const BRAIN_WIDTH = 340;
export const BRAIN_HEIGHT = 210;

/** Draws the network: line width is |weight|, node fill is the live activation. */
export function drawBrain(ctx: CanvasRenderingContext2D, c: Creature) {
  const inX = 122;
  const hidX = 205;
  const outX = 285;
  const at = (i: number, n: number) => 12 + ((i + 0.5) / n) * (BRAIN_HEIGHT - 24);
  const wire = (x1: number, y1: number, x2: number, y2: number, w: number) => {
    const size = Math.abs(w);
    if (size < 0.3) return;
    ctx.strokeStyle = w > 0 ? "#3987e5" : "#d97a2b";
    ctx.globalAlpha = Math.min(0.85, size / 4);
    ctx.lineWidth = Math.min(3, size / 1.5);
    ctx.setLineDash(w > 0 ? [] : [4, 3]);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  };
  for (let h = 0; h < HIDDEN; h++) {
    for (let i = 0; i < INPUTS; i++) wire(inX, at(i, INPUTS), hidX, at(h, HIDDEN), c.genome[h * (INPUTS + 1) + i]);
    for (let o = 0; o < OUTPUTS; o++) {
      const k = HIDDEN * (INPUTS + 1) + o * (HIDDEN + 1) + h;
      wire(hidX, at(h, HIDDEN), outX, at(o, OUTPUTS), c.genome[k]);
    }
  }
  ctx.globalAlpha = 1;
  ctx.setLineDash([]);
  const node = (x: number, y: number, value: number) => {
    ctx.beginPath();
    ctx.arc(x, y, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = "#151a21";
    ctx.fill();
    ctx.globalAlpha = Math.min(1, Math.abs(value));
    ctx.fillStyle = value >= 0 ? "#3987e5" : "#d97a2b";
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = "#a3b0be";
    ctx.lineWidth = 1;
    ctx.stroke();
  };
  ctx.font = "11px sans-serif";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#a3b0be";
  ctx.textAlign = "right";
  INPUT_LABELS.forEach((label, i) => ctx.fillText(label, inX - 11, at(i, INPUTS)));
  ctx.textAlign = "left";
  OUTPUT_LABELS.forEach((label, o) => ctx.fillText(label, outX + 11, at(o, OUTPUTS)));
  for (let i = 0; i < INPUTS; i++) node(inX, at(i, INPUTS), c.senses[i]);
  for (let h = 0; h < HIDDEN; h++) node(hidX, at(h, HIDDEN), c.brain.hidden[h]);
  for (let o = 0; o < OUTPUTS; o++) node(outX, at(o, OUTPUTS), c.brain.output[o]);
  ctx.textBaseline = "alphabetic";
}
