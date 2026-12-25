import type { Rng } from "@/lib/rng";
import type { Point, Stroke } from "./raster";

/**
 * Hand-written digit shapes on a 100 x 140 page, as control points of smooth
 * curves. A "|" separates pen strokes; "/" marks a stroke with sharp corners.
 * They provide the sample digits and part of the training data.
 */
const SHAPES: string[][] = [
  ["50,5 20,20 8,70 22,122 50,135 80,120 92,70 80,20 50,5", "60,8 30,18 12,65 20,115 45,134 75,118 90,75 85,30 55,6"],
  ["/50,5 50,135", "/28,32 54,5 54,135", "/62,5 42,135", "/28,30 52,5 52,135 | /22,135 82,135"],
  [
    "12,36 22,12 50,5 80,16 84,44 62,80 12,134 | /12,134 90,134",
    "14,30 40,6 74,12 80,42 55,85 20,125 22,134 45,122 70,132 92,126",
    "/16,20 60,6 86,30 80,55 12,134 90,134",
  ],
  [
    "14,20 45,5 78,18 76,48 42,66 | 42,66 82,78 86,112 52,135 12,120",
    "/16,8 82,8 44,56 | 44,56 82,72 84,112 50,135 12,118",
    "18,14 55,4 80,28 62,58 40,64 70,70 88,98 66,132 14,124",
  ],
  [
    "/62,5 10,92 92,92 | /66,50 66,135",
    "/22,8 16,72 82,72 | /76,8 74,135",
    "/68,135 68,5 8,96 94,96",
    "20,10 14,55 30,74 78,66 | /80,8 76,135",
  ],
  [
    "/82,8 26,8 20,62 | 20,62 50,52 82,68 86,102 56,134 12,122",
    "/24,8 20,60 | 20,60 58,50 86,80 74,124 14,128 | /24,8 84,8",
    "80,10 34,10 22,58 60,56 84,88 64,130 14,124",
  ],
  [
    "70,6 32,40 12,92 28,130 62,134 84,106 66,76 34,80 16,100",
    "58,4 24,50 14,100 38,134 74,124 80,88 48,74 18,94",
    "82,14 50,8 22,44 12,96 36,134 72,128 84,98 60,74 20,92",
  ],
  [
    "/10,8 88,8 40,135",
    "/12,10 86,8 46,135 | /28,70 82,70",
    "/12,28 12,8 88,8 42,135",
    "10,14 50,8 88,10 60,60 44,135",
  ],
  [
    "78,22 50,5 22,24 34,54 70,80 82,112 50,135 18,112 32,78 68,54 78,22",
    "50,66 22,40 36,8 66,8 78,38 50,66 18,98 30,132 70,132 84,98 50,66",
    "50,5 24,30 50,62 76,30 50,5 | 50,62 14,100 50,135 86,100 50,62",
  ],
  [
    "80,30 54,5 22,22 18,54 46,70 76,52 82,24 | /82,22 74,135",
    "76,16 40,6 16,36 34,68 70,58 80,20 80,80 64,124 22,132",
    "78,34 58,6 24,16 20,50 50,66 78,40 | 78,34 76,90 54,135",
  ],
];

interface PenStroke {
  sharp: boolean;
  points: Point[];
}

const parse = (shape: string): PenStroke[] =>
  shape.split("|").map((part) => {
    const text = part.trim();
    const sharp = text.startsWith("/");
    const points = (sharp ? text.slice(1) : text).split(" ").map((pair) => {
      const [x, y] = pair.split(",").map(Number);
      return { x, y };
    });
    return { sharp, points };
  });

/** Catmull-Rom curve through the control points. */
function smooth(points: Point[]): Point[] {
  const out: Point[] = [points[0]];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    for (let s = 1; s <= 8; s++) {
      const t = s / 8;
      const mix = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
      out.push({ x: mix(p0.x, p1.x, p2.x, p3.x), y: mix(p0.y, p1.y, p2.y, p3.y) });
    }
  }
  return out;
}

export const variantCount = (digit: number) => SHAPES[digit].length;

/**
 * Writes a digit as strokes centred on the canvas. `wobble` 0 is the clean
 * template; 1 varies the points, slant, proportions, and size like handwriting.
 */
export function writeDigit(digit: number, rng: Rng, wobble: number, radius: number, variant?: number): Stroke[] {
  const shapes = SHAPES[digit];
  const shape = shapes[variant ?? rng.int(shapes.length)];
  const vary = (amount: number) => rng.range(-amount, amount) * wobble;
  const angle = vary(0.22);
  const slant = vary(0.25);
  const scaleX = 1.4 * (1 + vary(0.3));
  const scaleY = 1.4 * (1 + vary(0.18));
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return parse(shape).map(({ sharp, points }) => {
    const moved = points.map((p) => ({ x: p.x + vary(6), y: p.y + vary(6) }));
    return {
      mode: "ink",
      radius,
      points: (sharp ? moved : smooth(moved)).map((p) => {
        const x = (p.x - 50 - (p.y - 70) * slant) * scaleX;
        const y = (p.y - 70) * scaleY;
        return { x: 140 + x * cos - y * sin, y: 140 + x * sin + y * cos };
      }),
    };
  });
}
