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
  type Predator,
  type World,
} from "./world";

const INK = "#e9eef3";
const ACCENT = "#7bd88f";
const PLAYER = "#ffffff";
const FOOD = "#e8c65a";
const DANGER = "#ff8a80";

function body(ctx: CanvasRenderingContext2D, c: Creature, color: string) {
  const r = CREATURE_RADIUS;
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.rotate(c.heading);
  ctx.beginPath();
  ctx.moveTo(r * 1.5, 0);
  ctx.quadraticCurveTo(0, -r * 1.3, -r, -r * 0.55);
  ctx.quadraticCurveTo(-r * 0.4, 0, -r, r * 0.55);
  ctx.quadraticCurveTo(0, r * 1.3, r * 1.5, 0);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

/** Food is a round seed; food you dropped has a ring, so shape carries meaning too. */
function drawFood(ctx: CanvasRenderingContext2D, food: Food[]) {
  ctx.fillStyle = FOOD;
  ctx.strokeStyle = FOOD;
  ctx.lineWidth = 1.5;
  for (const f of food) {
    ctx.beginPath();
    ctx.arc(f.x, f.y, FOOD_RADIUS, 0, Math.PI * 2);
    ctx.fill();
    if (f.dropped) {
      ctx.beginPath();
      ctx.arc(f.x, f.y, FOOD_RADIUS + 4, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

function drawPredator(ctx: CanvasRenderingContext2D, p: Predator) {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.heading);
  ctx.beginPath();
  for (let i = 0; i < 16; i++) {
    const r = PREDATOR_RADIUS * (i % 2 === 0 ? 1.35 : 0.8);
    const a = (i / 16) * Math.PI * 2;
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fillStyle = DANGER;
  ctx.fill();
  ctx.fillStyle = "#0e1116";
  ctx.beginPath();
  ctx.arc(4, 0, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function ring(ctx: CanvasRenderingContext2D, c: Creature, color: string, label: string) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  // The ring is also the energy gauge: a full circle is a full stomach.
  ctx.arc(c.x, c.y, 15, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (c.energy / MAX_ENERGY));
  ctx.stroke();
  if (label) {
    ctx.fillStyle = INK;
    ctx.font = "600 13px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(label, Math.max(40, Math.min(WIDTH - 40, c.x)), c.y > 34 ? c.y - 21 : c.y + 32);
  }
}

export function drawWorld(
  ctx: CanvasRenderingContext2D,
  world: World,
  options: { focus: Creature | null; duel: boolean; cursor: { x: number; y: number } | null },
) {
  ctx.strokeStyle = "#1c232c";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 60; x < WIDTH; x += 60) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, HEIGHT);
  }
  for (let y = 60; y < HEIGHT; y += 60) {
    ctx.moveTo(0, y);
    ctx.lineTo(WIDTH, y);
  }
  ctx.stroke();

  drawFood(ctx, world.food);

  world.creatures.forEach((c, i) => {
    if (!c.alive) {
      ctx.globalAlpha = 0.35;
      body(ctx, c, "#66758a");
      ctx.globalAlpha = 1;
      return;
    }
    // Brighter means more food eaten so far.
    ctx.globalAlpha = options.duel ? 1 : 0.45 + 0.55 * Math.min(1, c.food / 12);
    body(ctx, c, options.duel && i === 0 ? PLAYER : ACCENT);
    ctx.globalAlpha = 1;
  });
  for (const p of world.predators) drawPredator(ctx, p);

  if (options.duel) {
    ring(ctx, world.creatures[1], ACCENT, "Champion");
    ring(ctx, world.creatures[0], PLAYER, "You");
  } else if (options.focus?.alive) {
    ring(ctx, options.focus, INK, "");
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
