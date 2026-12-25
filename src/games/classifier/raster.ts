import type { Rng } from "@/lib/rng";

/** The drawing surface in logical units. Strokes are stored in these units. */
export const CANVAS_SIZE = 280;
/** Ink is computed on this grid. 1 = full ink, 0 = blank. */
export const RASTER_SIZE = 140;
const SCALE = RASTER_SIZE / CANVAS_SIZE;

export interface Point {
  x: number;
  y: number;
}

export interface Stroke {
  mode: "ink" | "erase";
  radius: number;
  /** One point is a dot. More points are joined by straight segments. */
  points: Point[];
}

export type Raster = Float32Array<ArrayBuffer>;

export const createRaster = (): Raster => new Float32Array(RASTER_SIZE * RASTER_SIZE);

/** Paints a round-capped line onto the raster with a one-pixel soft edge. */
export function paintSegment(raster: Raster, a: Point, b: Point, radius: number, mode: Stroke["mode"]) {
  const ax = a.x * SCALE;
  const ay = a.y * SCALE;
  const dx = b.x * SCALE - ax;
  const dy = b.y * SCALE - ay;
  const r = radius * SCALE;
  const lengthSq = dx * dx + dy * dy;
  const reach = r + 1;
  const x0 = Math.max(0, Math.floor(Math.min(ax, ax + dx) - reach));
  const x1 = Math.min(RASTER_SIZE - 1, Math.ceil(Math.max(ax, ax + dx) + reach));
  const y0 = Math.max(0, Math.floor(Math.min(ay, ay + dy) - reach));
  const y1 = Math.min(RASTER_SIZE - 1, Math.ceil(Math.max(ay, ay + dy) + reach));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const px = x + 0.5 - ax;
      const py = y + 0.5 - ay;
      const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, (px * dx + py * dy) / lengthSq));
      const cover = Math.max(0, Math.min(1, r + 0.5 - Math.hypot(px - t * dx, py - t * dy)));
      if (cover === 0) continue;
      const i = y * RASTER_SIZE + x;
      raster[i] = mode === "ink" ? Math.max(raster[i], cover) : Math.min(raster[i], 1 - cover);
    }
  }
}

export function paintStroke(raster: Raster, stroke: Stroke) {
  const { points, radius, mode } = stroke;
  if (points.length === 1) paintSegment(raster, points[0], points[0], radius, mode);
  for (let i = 1; i < points.length; i++) paintSegment(raster, points[i - 1], points[i], radius, mode);
}

export function rasterize(strokes: readonly Stroke[]): Raster {
  const raster = createRaster();
  for (const stroke of strokes) paintStroke(raster, stroke);
  return raster;
}

export function inkOf(raster: Raster): number {
  let sum = 0;
  for (const v of raster) sum += v;
  return sum;
}

/** Ink added plus ink removed, as a fraction of the original ink. */
export function changeFrom(original: Raster, current: Raster): number {
  let diff = 0;
  for (let i = 0; i < original.length; i++) diff += Math.abs(current[i] - original[i]);
  return diff / Math.max(1e-6, inkOf(original));
}

/** Random dots near a point, for the speckle tool. */
export function speckle(center: Point, rng: Rng, count = 3): Stroke[] {
  return Array.from({ length: count }, () => {
    const angle = rng.range(0, Math.PI * 2);
    const distance = 18 * Math.sqrt(rng.next());
    return {
      mode: "ink",
      radius: 2.5,
      points: [{ x: center.x + Math.cos(angle) * distance, y: center.y + Math.sin(angle) * distance }],
    };
  });
}
