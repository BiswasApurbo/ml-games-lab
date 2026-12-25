import { GRID, type Frame } from "./preprocess";
import { CANVAS_SIZE, RASTER_SIZE, type Point, type Stroke } from "./raster";

const PAPER = "#151a21";
const INK = "#e9eef3";
const ADDED = "#ffb454";
const ADD = "#3987e5";
const REMOVE = "#ff8a80";
const HINTS = 12;

function drawStroke(ctx: CanvasRenderingContext2D, stroke: Stroke, ink: string) {
  const color = stroke.mode === "ink" ? ink : PAPER;
  const [first, ...rest] = stroke.points;
  if (rest.length === 0) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(first.x, first.y, stroke.radius, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = stroke.radius * 2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(first.x, first.y);
  for (const p of rest) ctx.lineTo(p.x, p.y);
  ctx.stroke();
}

export function drawPaper(
  ctx: CanvasRenderingContext2D,
  scene: {
    base: Stroke[];
    actions: Stroke[][];
    map: Float32Array | null;
    input: Float32Array | null;
    frame: Frame | null;
    cursor: { at: Point; down: boolean } | null;
  },
) {
  for (const s of scene.base) drawStroke(ctx, s, INK);
  const ink = scene.base.length > 0 ? ADDED : INK;
  for (const s of scene.actions.flat()) drawStroke(ctx, s, ink);

  const { map, input, frame } = scene;
  if (map && input && frame) {
    // Skip cells that are already full (for +) or already blank (for -).
    const gain = Array.from(map, (g, i) => Math.abs(g) * (g > 0 ? 1 - input[i] : input[i]));
    const unit = CANVAS_SIZE / RASTER_SIZE;
    const cell = frame.cell * unit;
    const top = gain.map((_, i) => i).sort((a, b) => gain[b] - gain[a]);
    const strongest = gain[top[0]] || 1;
    for (const i of top.slice(0, HINTS)) {
      const x = (frame.left + ((i % GRID) + 0.5) * frame.cell) * unit;
      const y = (frame.top + (Math.floor(i / GRID) + 0.5) * frame.cell) * unit;
      const add = map[i] > 0;
      ctx.globalAlpha = 0.35 + 0.65 * (gain[i] / strongest);
      ctx.fillStyle = add ? ADD : REMOVE;
      ctx.fillRect(x - cell * 0.42, y - cell * 0.42, cell * 0.84, cell * 0.84);
      ctx.strokeStyle = "#0e1116";
      ctx.lineWidth = 2;
      ctx.lineCap = "butt";
      ctx.beginPath();
      ctx.moveTo(x - cell * 0.22, y);
      ctx.lineTo(x + cell * 0.22, y);
      if (add) {
        ctx.moveTo(x, y - cell * 0.22);
        ctx.lineTo(x, y + cell * 0.22);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  if (scene.cursor) {
    const { at, down } = scene.cursor;
    ctx.strokeStyle = down ? ADDED : INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(at.x, at.y, 9, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/** Draws the exact pixels the network received. */
export function drawModelInput(ctx: CanvasRenderingContext2D, input: Float32Array | null) {
  ctx.fillStyle = "#0e1116";
  ctx.fillRect(0, 0, GRID, GRID);
  if (!input) return;
  input.forEach((v, i) => {
    ctx.fillStyle = `rgb(233 238 243 / ${v})`;
    ctx.fillRect(i % GRID, Math.floor(i / GRID), 1.02, 1.02);
  });
}
