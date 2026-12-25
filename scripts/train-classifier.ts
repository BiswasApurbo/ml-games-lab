/**
 * Trains the digit model used by Fool the Classifier and writes its weights.
 *
 *   npm install --no-save mnist@1.1.0
 *   npx tsx scripts/train-classifier.ts
 *
 * Data: 10,000 MNIST digits from the `mnist` npm package, split by index into
 * training and held-out sets, plus synthetic digits from templates.ts and junk
 * drawings labelled "no idea" (equal probability for every class).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CLASSES, forward, pack, unpack, type Mlp } from "../src/games/classifier/mlp";
import { findFrame, PIXELS, sampleGrid } from "../src/games/classifier/preprocess";
import { RASTER_SIZE, rasterize, type Stroke } from "../src/games/classifier/raster";
import { writeDigit } from "../src/games/classifier/templates";
import { createRng } from "../src/lib/rng";

const HIDDEN = 96;
const EPOCHS = 60;
const BATCH = 50;
const HELD_OUT = 0.15;
const dataDir = process.argv[2] ?? join(process.cwd(), "node_modules/mnist/src/digits");
const rng = createRng("train-classifier");

type Sample = { x: Float32Array; label: number }; // label -1 means "no idea"

function see(image: ArrayLike<number>, size: number): Float32Array | null {
  const frame = findFrame(image, size);
  return frame && sampleGrid(image, size, frame);
}

/** Small random rotation, stretch and slant of a 28 x 28 image. */
function distort(image: Float32Array): Float32Array {
  const out = new Float32Array(784);
  const a = rng.range(-0.2, 0.2);
  const sx = rng.range(0.85, 1.15);
  const sy = rng.range(0.85, 1.15);
  const k = rng.range(-0.15, 0.15);
  for (let y = 0; y < 28; y++) {
    for (let x = 0; x < 28; x++) {
      const dx = (x - 13.5) * sx + (y - 13.5) * k;
      const dy = (y - 13.5) * sy;
      const u = Math.cos(a) * dx - Math.sin(a) * dy + 13.5;
      const v = Math.sin(a) * dx + Math.cos(a) * dy + 13.5;
      const x0 = Math.floor(u);
      const y0 = Math.floor(v);
      if (x0 < 0 || y0 < 0 || x0 > 26 || y0 > 26) continue;
      const fx = u - x0;
      const fy = v - y0;
      const i = y0 * 28 + x0;
      out[y * 28 + x] =
        (image[i] * (1 - fx) + image[i + 1] * fx) * (1 - fy) + (image[i + 28] * (1 - fx) + image[i + 29] * fx) * fy;
    }
  }
  return out;
}

function junk(): Stroke[] {
  const point = () => ({ x: rng.range(20, 260), y: rng.range(20, 260) });
  const kind = rng.int(3);
  if (kind === 0)
    return Array.from({ length: 5 + rng.int(30) }, () => ({
      mode: "ink",
      radius: rng.range(3, 12),
      points: [point()],
    }));
  if (kind === 1) return [{ mode: "ink", radius: rng.range(60, 200), points: [point()] }];
  return [{ mode: "ink", radius: rng.range(6, 16), points: Array.from({ length: 10 + rng.int(10) }, point) }];
}

const mnistTrain: { image: Float32Array; label: number }[] = [];
const heldOut: Sample[] = [];
for (let digit = 0; digit < CLASSES; digit++) {
  const flat: number[] = JSON.parse(readFileSync(join(dataDir, `${digit}.json`), "utf8")).data;
  const count = Math.floor(flat.length / 784);
  for (let i = 0; i < count; i++) {
    const image = Float32Array.from(flat.slice(i * 784, (i + 1) * 784));
    if (i < count * (1 - HELD_OUT)) mnistTrain.push({ image, label: digit });
    else heldOut.push({ x: see(image, 28)!, label: digit });
  }
}
const synthetic = (n: number): Sample[] =>
  Array.from({ length: n }, (_, i) => {
    const strokes = writeDigit(i % CLASSES, rng, 1, rng.range(6, 16));
    return { x: see(rasterize(strokes), RASTER_SIZE)!, label: i % CLASSES };
  });
const junkSamples: Sample[] = [];
while (junkSamples.length < 1500) {
  const x = see(rasterize(junk()), RASTER_SIZE);
  if (x) junkSamples.push({ x, label: -1 });
}
const syntheticTrain = synthetic(6000);
const syntheticTest = synthetic(1000);
console.log({ mnistTrain: mnistTrain.length, heldOut: heldOut.length });

const init = (n: number, fan: number) => Float32Array.from({ length: n }, () => rng.gaussian() * Math.sqrt(2 / fan));
const net: Mlp = {
  hidden: HIDDEN,
  w1: init(HIDDEN * PIXELS, PIXELS),
  b1: new Float32Array(HIDDEN),
  w2: init(CLASSES * HIDDEN, HIDDEN),
  b2: new Float32Array(CLASSES),
};
const params = [net.w1, net.b1, net.w2, net.b2];
const grads = params.map((p) => new Float32Array(p.length));
const m = params.map((p) => new Float32Array(p.length));
const v = params.map((p) => new Float32Array(p.length));
let step = 0;

function backward({ x, label }: Sample) {
  const { hidden, logits } = forward(net, x);
  const top = Math.max(...logits);
  const exp = Array.from(logits, (l) => Math.exp(l - top));
  const sum = exp.reduce((a, b) => a + b, 0);
  const [g1, gb1, g2, gb2] = grads;
  const back = new Float32Array(HIDDEN);
  for (let c = 0; c < CLASSES; c++) {
    // Label smoothing of 2% keeps confidences from saturating at 100%.
    const goal = label < 0 ? 0.1 : c === label ? 0.982 : 0.002;
    const d = exp[c] / sum - goal;
    gb2[c] += d;
    for (let h = 0; h < HIDDEN; h++) {
      g2[c * HIDDEN + h] += d * hidden[h];
      back[h] += d * net.w2[c * HIDDEN + h];
    }
  }
  for (let h = 0; h < HIDDEN; h++) {
    if (hidden[h] <= 0) continue;
    gb1[h] += back[h];
    const row = h * PIXELS;
    for (let i = 0; i < PIXELS; i++) g1[row + i] += back[h] * x[i];
  }
}

function adam(rate: number) {
  step++;
  const c1 = 1 - 0.9 ** step;
  const c2 = 1 - 0.999 ** step;
  params.forEach((p, k) => {
    for (let i = 0; i < p.length; i++) {
      const g = grads[k][i] / BATCH + (k % 2 === 0 ? 1e-4 * p[i] : 0);
      m[k][i] = 0.9 * m[k][i] + 0.1 * g;
      v[k][i] = 0.999 * v[k][i] + 0.001 * g * g;
      p[i] -= (rate * (m[k][i] / c1)) / (Math.sqrt(v[k][i] / c2) + 1e-8);
    }
    grads[k].fill(0);
  });
}

const accuracy = (model: Mlp, data: Sample[]) =>
  data.filter((s) => {
    const { logits } = forward(model, s.x);
    return logits.indexOf(Math.max(...logits)) === s.label;
  }).length / data.length;

for (let epoch = 0; epoch < EPOCHS; epoch++) {
  const samples: Sample[] = [...syntheticTrain, ...junkSamples];
  for (const { image, label } of mnistTrain) {
    const x = see(epoch % 3 === 0 ? image : distort(image), 28);
    if (x) samples.push({ x, label });
  }
  for (let i = samples.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [samples[i], samples[j]] = [samples[j], samples[i]];
  }
  const rate = 0.0015 * (1 - epoch / EPOCHS) + 0.0001;
  samples.forEach((s, i) => {
    backward(s);
    if ((i + 1) % BATCH === 0) adam(rate);
  });
  if (epoch % 15 === 14) console.log(epoch + 1, "held-out", accuracy(net, heldOut).toFixed(4));
}

const packed = { w1: pack(net.w1), b1: pack(net.b1), w2: pack(net.w2), b2: pack(net.b2) };
const shipped: Mlp = {
  hidden: HIDDEN,
  w1: unpack(packed.w1),
  b1: unpack(packed.b1),
  w2: unpack(packed.w2),
  b2: unpack(packed.b2),
};
const report = {
  mnistTrain: mnistTrain.length,
  syntheticTrain: syntheticTrain.length,
  junkTrain: junkSamples.length,
  heldOut: heldOut.length,
  // Measured on the packed weights that ship, using digits never trained on.
  heldOutAccuracy: Number(accuracy(shipped, heldOut).toFixed(4)),
};
console.log(report, "synthetic test", accuracy(shipped, syntheticTest));

const out = join(process.cwd(), "src/games/classifier");
writeFileSync(join(out, "weights.json"), JSON.stringify({ hidden: HIDDEN, report, ...packed }) + "\n");
// Every 10th held-out digit becomes a fixture, so the tests can check accuracy offline.
const fixture = heldOut.filter((_, i) => i % 10 === 0);
writeFileSync(
  join(out, "held-out.fixture.json"),
  JSON.stringify({
    labels: fixture.map((s) => s.label),
    pixels: Buffer.from(fixture.flatMap((s) => Array.from(s.x, (p) => Math.round(p * 255)))).toString("base64"),
  }) + "\n",
);
