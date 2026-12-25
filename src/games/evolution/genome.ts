import { tanh } from "@/lib/dmath";
import type { Rng } from "@/lib/rng";

/**
 * A brain is a fully connected network: INPUTS -> HIDDEN (tanh) -> OUTPUTS (tanh).
 * Its genome is the flat list of weights. Each hidden node stores its input
 * weights then its bias, followed by the output nodes in the same layout.
 */
export const INPUT_LABELS = [
  "food ahead",
  "food to side",
  "food closeness",
  "predator ahead",
  "predator to side",
  "predator closeness",
  "wall ahead",
  "wall on left",
  "wall on right",
  "energy",
] as const;
export const OUTPUT_LABELS = ["turn", "thrust"] as const;

export const INPUTS = INPUT_LABELS.length;
export const HIDDEN = 8;
export const OUTPUTS = OUTPUT_LABELS.length;
export const GENOME_LENGTH = HIDDEN * (INPUTS + 1) + OUTPUTS * (HIDDEN + 1);

const WEIGHT_LIMIT = 6;
const MUTATION_SIZE = 0.6;
const TOURNAMENT = 4;
const ELITES = 2;

export type Genome = Float64Array<ArrayBuffer>;

export interface Activations {
  hidden: Float64Array;
  output: Float64Array;
}

export const createActivations = (): Activations => ({
  hidden: new Float64Array(HIDDEN),
  output: new Float64Array(OUTPUTS),
});

export function randomGenome(rng: Rng): Genome {
  const g = new Float64Array(GENOME_LENGTH);
  for (let i = 0; i < g.length; i++) g[i] = rng.gaussian();
  return g;
}

/** Forward pass. Writes into `out` so the simulation allocates nothing per step. */
export function think(genome: Genome, input: ArrayLike<number>, out: Activations): void {
  let k = 0;
  for (let h = 0; h < HIDDEN; h++) {
    let sum = 0;
    for (let i = 0; i < INPUTS; i++) sum += genome[k++] * input[i];
    out.hidden[h] = tanh(sum + genome[k++]);
  }
  for (let o = 0; o < OUTPUTS; o++) {
    let sum = 0;
    for (let h = 0; h < HIDDEN; h++) sum += genome[k++] * out.hidden[h];
    out.output[o] = tanh(sum + genome[k++]);
  }
}

/** Uniform crossover: each weight comes from either parent with equal chance. */
export function crossover(a: Genome, b: Genome, rng: Rng): Genome {
  const child = new Float64Array(a.length);
  for (let i = 0; i < child.length; i++) child[i] = rng.next() < 0.5 ? a[i] : b[i];
  return child;
}

/** Each weight has a `rate` chance of a Gaussian nudge, clamped to a safe range. */
export function mutate(genome: Genome, rate: number, rng: Rng): Genome {
  const child = genome.slice();
  for (let i = 0; i < child.length; i++) {
    if (rng.next() < rate) {
      const w = child[i] + rng.gaussian() * MUTATION_SIZE;
      child[i] = Math.max(-WEIGHT_LIMIT, Math.min(WEIGHT_LIMIT, w));
    }
  }
  return child;
}

/** Tournament selection: the fittest of a few random picks. Returns its index. */
export function select(fitness: ArrayLike<number>, rng: Rng): number {
  let best = rng.int(fitness.length);
  for (let i = 1; i < TOURNAMENT; i++) {
    const rival = rng.int(fitness.length);
    if (fitness[rival] > fitness[best]) best = rival;
  }
  return best;
}

/** Builds the next generation: unchanged elites, then mutated offspring. */
export function breed(genomes: Genome[], fitness: number[], size: number, rate: number, rng: Rng): Genome[] {
  const order = genomes.map((_, i) => i).sort((a, b) => fitness[b] - fitness[a]);
  const next = order.slice(0, Math.min(ELITES, size)).map((i) => genomes[i].slice());
  while (next.length < size) {
    const a = genomes[select(fitness, rng)];
    const b = genomes[select(fitness, rng)];
    next.push(mutate(crossover(a, b, rng), rate, rng));
  }
  return next;
}

/** Mean standard deviation of each weight across the population. 0 = clones. */
export function diversity(genomes: Genome[]): number {
  if (genomes.length === 0) return 0;
  let total = 0;
  for (let w = 0; w < GENOME_LENGTH; w++) {
    let mean = 0;
    for (const g of genomes) mean += g[w];
    mean /= genomes.length;
    let variance = 0;
    for (const g of genomes) variance += (g[w] - mean) ** 2;
    total += Math.sqrt(variance / genomes.length);
  }
  return total / GENOME_LENGTH;
}

/** Mean absolute weight, and the input with the largest total outgoing weight. */
export function describeBrain(genome: Genome) {
  let sum = 0;
  for (const w of genome) sum += Math.abs(w);
  const pull = INPUT_LABELS.map((_, i) => {
    let s = 0;
    for (let h = 0; h < HIDDEN; h++) s += Math.abs(genome[h * (INPUTS + 1) + i]);
    return s;
  });
  return {
    weights: genome.length,
    meanWeight: sum / genome.length,
    strongestInput: INPUT_LABELS[pull.indexOf(Math.max(...pull))],
  };
}
