/** The model sees a GRID x GRID image. */
export const GRID = 14;
export const PIXELS = GRID * GRID;
/** The digit's longer side spans this many cells, which leaves a margin. */
const BOX = 10;
/** A bounding box smaller than this share of the image is treated as a stray mark. */
const MIN_EXTENT = 0.04;
const INK_THRESHOLD = 0.1;

/** Where the model's grid sits on the source image, in source pixels. */
export interface Frame {
  left: number;
  top: number;
  cell: number;
}

/**
 * Finds the digit: crop to the ink, scale its longer side to BOX cells, and put
 * its centre of mass in the middle. MNIST digits were prepared the same way.
 * Returns null when there is not enough ink to call it a drawing.
 */
export function findFrame(image: ArrayLike<number>, size: number): Frame | null {
  let x0 = size;
  let x1 = -1;
  let y0 = size;
  let y1 = -1;
  let mass = 0;
  let mx = 0;
  let my = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const v = image[y * size + x];
      if (v < INK_THRESHOLD) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      mass += v;
      mx += v * (x + 0.5);
      my += v * (y + 0.5);
    }
  }
  const extent = Math.max(x1 - x0, y1 - y0) + 1;
  if (mass === 0 || extent < size * MIN_EXTENT) return null;
  const cell = extent / BOX;
  return { left: mx / mass - (GRID / 2) * cell, top: my / mass - (GRID / 2) * cell, cell };
}

/** Averages the source image inside each grid cell. Outside the image is blank. */
export function sampleGrid(image: ArrayLike<number>, size: number, frame: Frame): Float32Array<ArrayBuffer> {
  const out = new Float32Array(PIXELS);
  const { left, top, cell } = frame;
  for (let gy = 0; gy < GRID; gy++) {
    const ya = top + gy * cell;
    const yb = ya + cell;
    for (let gx = 0; gx < GRID; gx++) {
      const xa = left + gx * cell;
      const xb = xa + cell;
      let sum = 0;
      for (let y = Math.max(0, Math.floor(ya)); y < Math.min(size, yb); y++) {
        const h = Math.min(y + 1, yb) - Math.max(y, ya);
        for (let x = Math.max(0, Math.floor(xa)); x < Math.min(size, xb); x++) {
          sum += image[y * size + x] * h * (Math.min(x + 1, xb) - Math.max(x, xa));
        }
      }
      out[gy * GRID + gx] = Math.min(1, sum / (cell * cell));
    }
  }
  return out;
}
