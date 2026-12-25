import { describe, expect, it } from "vitest";
import { createRng } from "@/lib/rng";
import { greedyAttack } from "./attack";
import { attackMap, classify, model, MODEL_REPORT } from "./classify";
import {
  ClassifierEngine,
  DIGITS_PER_LEVEL,
  DRAW_LEVELS,
  drawPoints,
  FOOL_LEVELS,
  foolPoints,
  MAX_MISSES,
} from "./engine";
import fixture from "./held-out.fixture.json";
import { forward, inputGradient, pack, softmax, unpack } from "./mlp";
import { findFrame, GRID, PIXELS, sampleGrid } from "./preprocess";
import { changeFrom, createRaster, inkOf, RASTER_SIZE, rasterize, tryPaint, type Stroke } from "./raster";
import { variantCount, writeDigit } from "./templates";

const sum = (xs: ArrayLike<number>) => Array.from(xs).reduce((a, b) => a + b, 0);
const line = (x0: number, y0: number, x1: number, y1: number, mode: Stroke["mode"] = "ink"): Stroke => ({
  mode,
  radius: 10,
  points: [
    { x: x0, y: y0 },
    { x: x1, y: y1 },
  ],
});

describe("raster", () => {
  it("paints ink in [0, 1] and erases it", () => {
    const inked = rasterize([line(40, 140, 240, 140)]);
    expect(inkOf(inked)).toBeGreaterThan(0);
    expect(inked.every((v) => v >= 0 && v <= 1)).toBe(true);
    const erased = rasterize([line(40, 140, 240, 140), { ...line(40, 140, 240, 140, "erase"), radius: 14 }]);
    expect(inkOf(erased)).toBeCloseTo(0, 5);
  });

  it("measures change relative to the original ink", () => {
    const a = rasterize([line(40, 100, 240, 100)]);
    expect(changeFrom(a, a)).toBe(0);
    expect(changeFrom(a, createRaster())).toBeCloseTo(1, 5);
    expect(changeFrom(a, rasterize([line(40, 100, 240, 100), line(40, 200, 240, 200)]))).toBeCloseTo(1, 1);
  });

  it("tryPaint agrees with a full comparison, and restores what it rejects", () => {
    const original = rasterize(writeDigit(3, createRng(1), 0, 11));
    const raster = original.slice();
    let total = 0;
    for (const s of [line(20, 30, 250, 260), line(100, 20, 120, 270, "erase"), line(-50, 10, 40, 10)]) {
      total += tryPaint(raster, original, [s], () => true)!;
    }
    expect(total / inkOf(original)).toBeCloseTo(changeFrom(original, raster), 4);
    const before = raster.slice();
    expect(tryPaint(raster, original, [line(10, 200, 270, 100)], () => false)).toBeNull();
    expect(raster).toEqual(before);
    expect(tryPaint(raster, original, [line(-500, -500, -400, -400)], () => true)).toBe(0);
  });

  it("ignores points outside the canvas without failing", () => {
    expect(inkOf(rasterize([line(-500, -500, -400, -400)]))).toBe(0);
  });
});

describe("preprocessing", () => {
  it("returns no frame for an empty canvas or a tiny speck", () => {
    expect(findFrame(createRaster(), RASTER_SIZE)).toBeNull();
    expect(findFrame(rasterize([{ mode: "ink", radius: 2, points: [{ x: 50, y: 50 }] }]), RASTER_SIZE)).toBeNull();
  });

  it("handles a completely full canvas", () => {
    const full = createRaster().fill(1);
    const grid = sampleGrid(full, RASTER_SIZE, findFrame(full, RASTER_SIZE)!);
    expect(grid).toHaveLength(PIXELS);
    expect(grid.every((v) => v >= 0 && v <= 1)).toBe(true);
    expect(sum(grid)).toBeCloseTo(100, 3); // a solid 10 x 10 box, centred
    expect(grid[0]).toBe(0);
    expect(grid[7 * GRID + 7]).toBeCloseTo(1, 5);
  });

  it("is unaffected by where the digit is drawn", () => {
    const strokes = writeDigit(4, createRng(1), 0, 11);
    const move = (d: number) =>
      strokes.map((s) => ({ ...s, points: s.points.map((p) => ({ x: p.x + d, y: p.y - d })) }));
    const see = (s: Stroke[]) => {
      const r = rasterize(s);
      return sampleGrid(r, RASTER_SIZE, findFrame(r, RASTER_SIZE)!);
    };
    const a = see(move(0));
    const b = see(move(20));
    expect(Math.max(...a.map((v, i) => Math.abs(v - b[i])))).toBeLessThan(1e-3);
  });
});

describe("model", () => {
  it("softmax sums to 1 and survives extreme logits", () => {
    expect(sum(softmax([1, 2, 3]))).toBeCloseTo(1, 12);
    expect(softmax([1000, 0])).toEqual([1, 0]);
    expect(softmax([-1000, -1000])).toEqual([0.5, 0.5]);
  });

  it("packing weights loses at most half a step", () => {
    const values = Float32Array.from([-1, 0, 0.3, 0.99]);
    const packed = pack(values);
    unpack(packed).forEach((v, i) => expect(Math.abs(v - values[i])).toBeLessThanOrEqual(packed.scale / 2 + 1e-6));
  });

  it("input gradient matches a finite difference", () => {
    const { input } = classify(rasterize(writeDigit(5, createRng(3), 0, 11)));
    const grad = inputGradient(model, input!, 3, 5);
    const gap = (x: Float32Array) => {
      const { logits } = forward(model, x);
      return logits[3] - logits[5];
    };
    for (const i of [45, 90, 105, 120]) {
      const up = input!.slice();
      const down = input!.slice();
      up[i] += 1e-3;
      down[i] -= 1e-3;
      expect((gap(up) - gap(down)) / 2e-3).toBeCloseTo(grad[i], 1);
    }
  });

  it("reads held-out MNIST digits about as well as the UI claims", () => {
    const bytes = atob(fixture.pixels);
    let correct = 0;
    fixture.labels.forEach((label, n) => {
      const x = Float32Array.from({ length: PIXELS }, (_, i) => bytes.charCodeAt(n * PIXELS + i) / 255);
      const { logits } = forward(model, x);
      if (logits.indexOf(Math.max(...logits)) === label) correct++;
    });
    expect(fixture.labels.length).toBeGreaterThanOrEqual(140);
    expect(correct / fixture.labels.length).toBeGreaterThan(0.93);
    expect(MODEL_REPORT.heldOutAccuracy).toBeGreaterThan(0.95);
  });

  it("gives no confident prediction on an empty canvas", () => {
    const p = classify(createRaster());
    expect(p.digit).toBeNull();
    expect(p.probabilities).toEqual(Array(10).fill(0.1));
  });

  it("reads every clean template, and probabilities always sum to 1", () => {
    for (let digit = 0; digit < 10; digit++) {
      for (let v = 0; v < variantCount(digit); v++) {
        const p = classify(rasterize(writeDigit(digit, createRng(v), 0, 11, v)));
        expect(p.digit, `digit ${digit} variant ${v}`).toBe(digit);
        expect(sum(p.probabilities)).toBeCloseTo(1, 9);
      }
    }
  });

  it("is unsure about a solid block", () => {
    expect(classify(createRaster().fill(1)).confidence).toBeLessThan(0.5);
  });
});

describe("scoring", () => {
  it("rewards confidence, speed, and streaks", () => {
    expect(drawPoints(0.9, 10, 1)).toBe(140);
    expect(drawPoints(0.9, 10, 3)).toBe(168);
    expect(drawPoints(0.9, 10, 99)).toBe(280);
  });
  it("rewards thrift and halves it with the hint", () => {
    expect(foolPoints(0, 0.1, 0.2, false, 1)).toBe(200);
    expect(foolPoints(0, 0.1, 0.2, true, 1)).toBe(150);
    expect(foolPoints(0, 0.2, 0.2, false, 1)).toBe(100);
  });
});

/** Replays strokes through the public drawing API. */
function draw(engine: ClassifierEngine, strokes: Stroke[]) {
  for (const s of strokes) {
    engine.penDown(s.points[0]);
    s.points.slice(1).forEach((p) => engine.penMove(p));
    engine.penUp();
  }
}

describe("draw mode", () => {
  it("scores a correct drawing and moves on", () => {
    const engine = new ClassifierEngine();
    engine.startDraw();
    const { asked } = engine.getSnapshot();
    draw(engine, writeDigit(asked, createRng(1), 0, 11, 0));
    expect(engine.getSnapshot().prediction.digit).toBe(asked);
    engine.submit();
    const s = engine.getSnapshot();
    expect(s).toMatchObject({ phase: "drawResult", drawn: 1, streak: 1, misses: 0 });
    expect(s.score).toBeGreaterThan(0);
    engine.nextDigit();
    expect(engine.getSnapshot()).toMatchObject({ phase: "draw", verdict: null, canUndo: false });
    expect(engine.getSnapshot().asked).not.toBe(asked);
  });

  it("does not accept an empty canvas, and times out into a miss", () => {
    const engine = new ClassifierEngine();
    engine.startDraw();
    engine.submit();
    expect(engine.getSnapshot().phase).toBe("draw");
    engine.setPaused(true);
    engine.tick(100);
    expect(engine.getSnapshot().phase).toBe("draw");
    engine.setPaused(false);
    for (let i = 0; i < MAX_MISSES; i++) {
      engine.tick(100);
      engine.nextDigit();
    }
    expect(engine.getSnapshot()).toMatchObject({ phase: "drawOver", misses: MAX_MISSES, score: 0, streak: 0 });
  });

  it("can be completed", () => {
    const engine = new ClassifierEngine();
    engine.startDraw();
    const total = DRAW_LEVELS.length * DIGITS_PER_LEVEL;
    for (let i = 0; i < total; i++) {
      draw(engine, writeDigit(engine.getSnapshot().asked, createRng(1), 0, 11, 0));
      engine.submit();
      engine.nextDigit();
    }
    expect(engine.getSnapshot()).toMatchObject({ phase: "drawOver", drawn: total });
  });

  it("undoes one stroke at a time and clears", () => {
    const engine = new ClassifierEngine();
    engine.startDraw();
    draw(engine, [line(100, 40, 100, 240), line(40, 140, 240, 140)]);
    engine.undo();
    expect(engine.actions).toHaveLength(1);
    expect(engine.getSnapshot().prediction.probabilities).toEqual(
      classify(rasterize(engine.actions.flat())).probabilities,
    );
    engine.clear();
    expect(engine.getSnapshot()).toMatchObject({ canUndo: false });
    expect(engine.getSnapshot().prediction.digit).toBeNull();
  });
});

describe("fool mode", () => {
  it("batches pen movement into one prediction per flush, and never misses the last point", () => {
    const engine = new ClassifierEngine();
    engine.startFool();
    let updates = 0;
    engine.subscribe(() => updates++);
    engine.penDown({ x: 60, y: 60 });
    updates = 0;
    for (let i = 0; i < 50; i++) engine.penMove({ x: 60 + i * 3, y: 60 + i * 2 });
    expect(updates).toBe(0);
    engine.flush();
    engine.flush();
    expect(updates).toBe(1);
    engine.penMove({ x: 60, y: 220 });
    engine.penUp();
    expect(engine.getSnapshot().prediction.probabilities).toEqual(
      classify(rasterize(engine.actions.flat())).probabilities,
    );
  });

  it("will not lock a digit the model does not read correctly", () => {
    const engine = new ClassifierEngine();
    engine.startFool();
    engine.lock();
    expect(engine.getSnapshot().phase).toBe("setup");
    draw(engine, writeDigit(1, createRng(1), 0, 11, 0)); // level 1 wants a 5
    engine.lock();
    expect(engine.getSnapshot().phase).toBe("setup");
    engine.clear();
    engine.useSample();
    engine.lock();
    expect(engine.getSnapshot()).toMatchObject({ phase: "attack", cost: 0 });
  });

  it("never lets a change exceed the budget, and undo restores it", () => {
    const engine = new ClassifierEngine();
    engine.startFool();
    engine.useSample();
    engine.lock();
    const { budget } = FOOL_LEVELS[0];
    for (const tool of ["pen", "eraser", "speckle"] as const) {
      engine.setTool(tool);
      engine.penDown({ x: 10, y: 10 });
      for (let i = 0; i < 400; i++) engine.penMove({ x: 10 + ((i * 13) % 260), y: 10 + i * 0.65 });
      expect(engine.getSnapshot().cost).toBeLessThanOrEqual(budget);
      engine.penUp();
      if (engine.getSnapshot().phase !== "attack") return;
    }
    engine.clear();
    expect(engine.getSnapshot()).toMatchObject({ cost: 0, blocked: false });
  });

  it("points the attack map the way that actually helps", () => {
    const p = classify(rasterize(writeDigit(5, createRng(2), 0, 11, 0)));
    const map = attackMap(p, 3)!;
    const nudged = p.input!.map((v, i) => Math.max(0, Math.min(1, v + 0.2 * Math.sign(map[i]))));
    expect(softmax(forward(model, nudged).logits)[3]).toBeGreaterThan(p.probabilities[3]);
  });

  it.each(FOOL_LEVELS)("level $from to $to can be won within budget", ({ from, to, budget }) => {
    let wins = 0;
    for (let i = 0; i < 4; i++) {
      const rng = createRng(`level:${from}:${to}:${i}`);
      const attack = greedyAttack(rasterize(writeDigit(from, rng, 0.5, 11)), to, budget, rng);
      if (attack && attack.cost <= budget) wins++;
    }
    expect(wins).toBeGreaterThanOrEqual(3);
  });

  it("detects success from the real prediction and advances", () => {
    const engine = new ClassifierEngine();
    engine.startFool();
    engine.useSample();
    engine.lock();
    const { to, budget } = FOOL_LEVELS[0];
    const attack = greedyAttack(rasterize(engine.base), to, budget, createRng(1))!;
    for (const s of attack.strokes) {
      if (engine.getSnapshot().phase !== "attack") break;
      engine.setTool(s.mode === "ink" ? "pen" : "eraser");
      draw(engine, [s]);
    }
    const s = engine.getSnapshot();
    expect(s.phase).toBe("fooled");
    expect(s.prediction.digit).toBe(to);
    expect(s.cost).toBeLessThanOrEqual(budget);
    engine.nextLevel();
    expect(engine.getSnapshot()).toMatchObject({ phase: "setup", level: 1, cost: 0, streak: 1 });
  });
});
