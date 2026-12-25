import { CLASSES, forward, inputGradient, softmax, unpack, type Mlp } from "./mlp";
import { findFrame, sampleGrid, type Frame } from "./preprocess";
import { RASTER_SIZE, type Raster } from "./raster";
import weights from "./weights.json";

export const model: Mlp = {
  hidden: weights.hidden,
  w1: unpack(weights.w1),
  b1: unpack(weights.b1),
  w2: unpack(weights.w2),
  b2: unpack(weights.b2),
};
export const MODEL_REPORT = weights.report;

export interface Prediction {
  /** Null when there is not enough ink to classify. */
  digit: number | null;
  confidence: number;
  /** One probability per digit, summing to 1. */
  probabilities: number[];
  /** What the network received, or null for a blank canvas. */
  input: Float32Array | null;
  frame: Frame | null;
}

/**
 * Classifies the current ink. Pass `frame` to keep the crop fixed, which Fool
 * mode does so that a stray dot cannot win by shifting the whole digit.
 */
export function classify(raster: Raster, frame: Frame | null = findFrame(raster, RASTER_SIZE)): Prediction {
  if (!frame) {
    return { digit: null, confidence: 0, probabilities: Array(CLASSES).fill(1 / CLASSES), input: null, frame: null };
  }
  const input = sampleGrid(raster, RASTER_SIZE, frame);
  const probabilities = softmax(forward(model, input).logits);
  const confidence = Math.max(...probabilities);
  return { digit: probabilities.indexOf(confidence), confidence, probabilities, input, frame };
}

/**
 * Where ink would push the prediction toward `target`, away from the strongest
 * other class. One value per grid cell: positive = add ink, negative = erase.
 */
export function attackMap(prediction: Prediction, target: number): Float32Array | null {
  if (!prediction.input) return null;
  let rival = target === 0 ? 1 : 0;
  prediction.probabilities.forEach((p, i) => {
    if (i !== target && p > prediction.probabilities[rival]) rival = i;
  });
  return inputGradient(model, prediction.input, target, rival);
}
