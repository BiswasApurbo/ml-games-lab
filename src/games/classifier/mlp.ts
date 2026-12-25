import { PIXELS } from "./preprocess";

export const CLASSES = 10;

/** PIXELS -> hidden (ReLU) -> CLASSES (softmax). Matrices are row-major by output node. */
export interface Mlp {
  hidden: number;
  w1: Float32Array;
  b1: Float32Array;
  w2: Float32Array;
  b2: Float32Array;
}

export function softmax(logits: ArrayLike<number>): number[] {
  const values = Array.from(logits);
  const top = Math.max(...values);
  const exp = values.map((v) => Math.exp(v - top));
  const sum = exp.reduce((a, b) => a + b, 0);
  return exp.map((v) => v / sum);
}

export function forward(net: Mlp, input: ArrayLike<number>) {
  const hidden = new Float32Array(net.hidden);
  for (let h = 0; h < net.hidden; h++) {
    let sum = net.b1[h];
    const row = h * PIXELS;
    for (let i = 0; i < PIXELS; i++) sum += net.w1[row + i] * input[i];
    hidden[h] = sum > 0 ? sum : 0;
  }
  const logits = new Float32Array(CLASSES);
  for (let c = 0; c < CLASSES; c++) {
    let sum = net.b2[c];
    const row = c * net.hidden;
    for (let h = 0; h < net.hidden; h++) sum += net.w2[row + h] * hidden[h];
    logits[c] = sum;
  }
  return { hidden, logits };
}

/**
 * How the gap (logit of `target` minus logit of `rival`) changes with each input
 * pixel. Positive means more ink there helps the target. This is ordinary
 * backpropagation, run to the input instead of to the weights.
 */
export function inputGradient(net: Mlp, input: ArrayLike<number>, target: number, rival: number): Float32Array {
  const { hidden } = forward(net, input);
  const grad = new Float32Array(PIXELS);
  for (let h = 0; h < net.hidden; h++) {
    if (hidden[h] <= 0) continue;
    const g = net.w2[target * net.hidden + h] - net.w2[rival * net.hidden + h];
    const row = h * PIXELS;
    for (let i = 0; i < PIXELS; i++) grad[i] += g * net.w1[row + i];
  }
  return grad;
}

/** Weights are stored as signed bytes, base64 encoded, with one scale per array. */
export interface PackedArray {
  scale: number;
  data: string;
}

export function pack(values: Float32Array): PackedArray {
  let max = 0;
  for (const v of values) max = Math.max(max, Math.abs(v));
  const scale = max / 127 || 1;
  let binary = "";
  for (const v of values) binary += String.fromCharCode(Math.round(v / scale) & 0xff);
  return { scale, data: btoa(binary) };
}

export function unpack({ scale, data }: PackedArray): Float32Array {
  const binary = atob(data);
  const out = new Float32Array(binary.length);
  for (let i = 0; i < out.length; i++) out[i] = ((binary.charCodeAt(i) << 24) >> 24) * scale;
  return out;
}
