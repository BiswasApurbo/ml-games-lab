import type { Rng } from "@/lib/rng";
import { attackMap, classify } from "./classify";
import { GRID } from "./preprocess";
import { CANVAS_SIZE, changeFrom, paintStroke, RASTER_SIZE, type Raster, type Stroke } from "./raster";

const UNIT = CANVAS_SIZE / RASTER_SIZE;
const CANDIDATES = 14;

/** Log-odds of the target against everything else. */
const score = (p: number) => Math.log((p + 1e-9) / (1 - p + 1e-9));

/**
 * A simple automatic attacker. It uses the gradient to propose small dabs of ink
 * or eraser, tries each one, and keeps whichever gains most per unit of budget.
 * The tests use it to prove that every Fool level can be won within its budget.
 * Returns null if it runs out of budget or ideas.
 */
export function greedyAttack(
  original: Raster,
  target: number,
  budget: number,
  rng: Rng,
): { strokes: Stroke[]; cost: number } | null {
  const { frame } = classify(original);
  if (!frame) return null;
  let raster = original.slice();
  const strokes: Stroke[] = [];
  for (let step = 0; step < 120; step++) {
    const now = classify(raster, frame);
    const cost = changeFrom(original, raster);
    if (now.digit === target && now.confidence >= 0.5) return { strokes, cost };
    const map = attackMap(now, target)!;
    const input = now.input!;
    const gain = Array.from(map, (g, i) => Math.abs(g) * (g > 0 ? 1 - input[i] : input[i]));
    const cells = gain.map((_, i) => i).sort((a, b) => gain[b] - gain[a]);
    let best: { raster: Raster; stroke: Stroke; value: number } | null = null;
    for (let k = 0; k < CANDIDATES; k++) {
      const cell = cells[k >> 1];
      const stroke: Stroke = {
        mode: map[cell] > 0 ? "ink" : "erase",
        radius: 5,
        points: [
          {
            x: (frame.left + ((cell % GRID) + rng.next()) * frame.cell) * UNIT,
            y: (frame.top + (Math.floor(cell / GRID) + rng.next()) * frame.cell) * UNIT,
          },
        ],
      };
      const trial = raster.slice();
      paintStroke(trial, stroke);
      const spent = changeFrom(original, trial) - cost;
      if (spent < 0.001 || cost + spent > budget) continue;
      const value = (score(classify(trial, frame).probabilities[target]) - score(now.probabilities[target])) / spent;
      if (value > 0 && (!best || value > best.value)) best = { raster: trial, stroke, value };
    }
    if (!best) {
      if (step > 100) return null;
      continue; // new random positions next time
    }
    raster = best.raster;
    strokes.push(best.stroke);
  }
  return null;
}
