import type { RescueEngine } from "./engine";
import type { Cell } from "./maze";
import { ACTIONS, MOVES } from "./maze";

export const CELL = 60;
const PAPER = "#151a21";
const WALL = "#66758a";
const INK = "#e9eef3";
const ACCENT = "#6cb6ff";
const TRAP = "#ff8a80";
const REWARD = "#e8c65a";

function person(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.fillStyle = "#6fd08c";
  ctx.beginPath();
  ctx.arc(x, y - 11, 7.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(x - 11, y - 1, 22, 20, [10, 10, 3, 3]);
  ctx.fill();
}

function trap(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.fillStyle = TRAP;
  ctx.beginPath();
  for (let i = -1; i <= 1; i++) {
    ctx.moveTo(x + i * 14 - 7, y + 14);
    ctx.lineTo(x + i * 14, y - 13);
    ctx.lineTo(x + i * 14 + 7, y + 14);
  }
  ctx.fill();
}

function gem(ctx: CanvasRenderingContext2D, x: number, y: number, collected: boolean) {
  ctx.beginPath();
  ctx.moveTo(x, y - 13);
  ctx.lineTo(x + 11, y);
  ctx.lineTo(x, y + 13);
  ctx.lineTo(x - 11, y);
  ctx.closePath();
  if (collected) {
    ctx.strokeStyle = REWARD;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  } else {
    ctx.fillStyle = REWARD;
    ctx.fill();
  }
}

export function drawCell(ctx: CanvasRenderingContext2D, kind: Cell, x: number, y: number, collected = false) {
  if (kind === "wall") {
    ctx.fillStyle = WALL;
    ctx.fillRect(x - CELL / 2 + 1, y - CELL / 2 + 1, CELL - 2, CELL - 2);
  } else if (kind === "start") {
    ctx.strokeStyle = ACCENT;
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(x - 21, y - 21, 42, 42);
    ctx.setLineDash([]);
  } else if (kind === "goal") person(ctx, x, y);
  else if (kind === "trap") trap(ctx, x, y);
  else if (kind === "reward") gem(ctx, x, y, collected);
}

function robot(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.fillStyle = ACCENT;
  ctx.strokeStyle = "#0e1116";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(x - 15, y - 12, 30, 27, 7);
  ctx.stroke();
  ctx.fill();
  ctx.strokeStyle = ACCENT;
  ctx.beginPath();
  ctx.moveTo(x, y - 12);
  ctx.lineTo(x, y - 19);
  ctx.stroke();
  ctx.fillStyle = "#0e1116";
  ctx.fillRect(x - 9, y - 5, 6, 7);
  ctx.fillRect(x + 3, y - 5, 6, 7);
}

/** Colours each cell by its best Q-value and points toward its best action. */
function drawHeatmap(ctx: CanvasRenderingContext2D, engine: RescueEngine) {
  const { maze, env, q, collected } = engine;
  const best = maze.cells.map((_, i) => q.best(env.state(i, collected)));
  const scale = Math.max(1e-6, ...best.map(Math.abs));
  maze.cells.forEach((kind, i) => {
    if (kind === "wall" || kind === "goal" || kind === "trap") return;
    const x = ((i % maze.width) + 0.5) * CELL;
    const y = (Math.floor(i / maze.width) + 0.5) * CELL;
    const k = env.state(i, collected) * ACTIONS;
    const values = q.values.subarray(k, k + ACTIONS);
    if (values.every((v) => v === 0)) return;
    ctx.globalAlpha = 0.12 + 0.6 * (Math.abs(best[i]) / scale);
    ctx.fillStyle = best[i] >= 0 ? "#3987e5" : "#d97a2b";
    ctx.fillRect(x - CELL / 2 + 1, y - CELL / 2 + 1, CELL - 2, CELL - 2);
    if (best[i] < 0) {
      // Stripes mark bad cells, so the map does not depend on telling colours apart.
      ctx.globalAlpha = 0.5;
      ctx.strokeStyle = PAPER;
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (let d = 15; d < 2 * CELL; d += 15) {
        const over = Math.max(0, d - (CELL - 2));
        ctx.moveTo(x - CELL / 2 + 1 + over, y - CELL / 2 + 1 + d - over);
        ctx.lineTo(x - CELL / 2 + 1 + d - over, y - CELL / 2 + 1 + over);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 0.9;
    const [dx, dy] = MOVES[values.indexOf(best[i])];
    const cx = x + dx * 21;
    const cy = y + dy * 21;
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.moveTo(cx + dx * 5, cy + dy * 5);
    ctx.lineTo(cx - dy * 5, cy + dx * 5);
    ctx.lineTo(cx + dy * 5, cy - dx * 5);
    ctx.fill();
    ctx.globalAlpha = 1;
  });
}

export function drawMaze(
  ctx: CanvasRenderingContext2D,
  engine: RescueEngine,
  options: { heatmap: boolean; editing: boolean; cursor: number | null },
) {
  const { maze } = engine;
  const center = (i: number) => [((i % maze.width) + 0.5) * CELL, (Math.floor(i / maze.width) + 0.5) * CELL];
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, maze.width * CELL, maze.height * CELL);
  if (options.heatmap) drawHeatmap(ctx, engine);
  ctx.strokeStyle = "#232c37";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 1; x < maze.width; x++) {
    ctx.moveTo(x * CELL, 0);
    ctx.lineTo(x * CELL, maze.height * CELL);
  }
  for (let y = 1; y < maze.height; y++) {
    ctx.moveTo(0, y * CELL);
    ctx.lineTo(maze.width * CELL, y * CELL);
  }
  ctx.stroke();

  if (engine.trail.length > 1) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.lineJoin = "round";
    ctx.setLineDash([2, 7]);
    ctx.lineCap = "round";
    ctx.beginPath();
    engine.trail.forEach((i) => ctx.lineTo(...(center(i) as [number, number])));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineCap = "butt";
  }

  maze.cells.forEach((kind, i) => {
    const [x, y] = center(i);
    drawCell(ctx, kind, x, y, engine.env.isCollected(i, engine.collected));
  });

  if (engine.cell >= 0) {
    const [ax, ay] = center(engine.previousCell);
    const [bx, by] = center(engine.cell);
    const t = engine.progress;
    robot(ctx, ax + (bx - ax) * t, ay + (by - ay) * t);
  }
  if (options.editing && options.cursor !== null) {
    const [x, y] = center(options.cursor);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.strokeRect(x - CELL / 2 + 2, y - CELL / 2 + 2, CELL - 4, CELL - 4);
  }
}
