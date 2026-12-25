import type { Rng } from "@/lib/rng";
import { ACTIONS, step, type Maze } from "./maze";

export const REWARD = { goal: 10, trap: -10, reward: 3, move: -0.1 } as const;
export const EPSILON_START = 1;
export const EPSILON_MIN = 0.02;

/** New value = old + alpha * (reward + gamma * best next value - old). */
export function qUpdate(old: number, reward: number, bestNext: number, alpha: number, gamma: number): number {
  return old + alpha * (reward + gamma * bestNext - old);
}

export function decayEpsilon(epsilon: number, decay: number): number {
  return Math.min(1, Math.max(EPSILON_MIN, epsilon * decay));
}

export type Outcome = "goal" | "trap" | "timeout";

/** A maze as a decision problem. State = cell + which rewards were collected. */
export class Environment {
  readonly start: number;
  readonly states: number;
  readonly maxSteps: number;
  private rewardIndex = new Map<number, number>();

  constructor(readonly maze: Maze) {
    this.start = maze.cells.indexOf("start");
    maze.cells.forEach((c, i) => {
      if (c === "reward") this.rewardIndex.set(i, this.rewardIndex.size);
    });
    this.states = maze.cells.length * 2 ** this.rewardIndex.size;
    this.maxSteps = maze.cells.length * 2;
  }

  state(cell: number, collected: number) {
    return collected * this.maze.cells.length + cell;
  }

  isCollected(cell: number, collected: number) {
    const bit = this.rewardIndex.get(cell);
    return bit !== undefined && (collected & (1 << bit)) !== 0;
  }

  act(cell: number, collected: number, action: number) {
    const next = step(this.maze, cell, action);
    const kind = this.maze.cells[next];
    let reward: number = REWARD.move;
    let end: Outcome | null = null;
    const bit = this.rewardIndex.get(next);
    if (kind === "goal") {
      reward += REWARD.goal;
      end = "goal";
    } else if (kind === "trap") {
      reward += REWARD.trap;
      end = "trap";
    } else if (bit !== undefined && !(collected & (1 << bit))) {
      reward += REWARD.reward;
      collected |= 1 << bit;
    }
    return { cell: next, collected, reward, end };
  }
}

export class QTable {
  readonly values: Float64Array;

  constructor(states: number) {
    this.values = new Float64Array(states * ACTIONS);
  }

  best(state: number): number {
    const k = state * ACTIONS;
    return Math.max(this.values[k], this.values[k + 1], this.values[k + 2], this.values[k + 3]);
  }

  /** Whether several actions share the highest value, so that greedy picks at random. */
  tied(state: number): boolean {
    const k = state * ACTIONS;
    return this.values.indexOf(this.best(state), k) !== this.values.lastIndexOf(this.best(state), k + ACTIONS - 1);
  }

  /** The highest-valued action. Ties are broken at random. */
  greedy(state: number, rng: Rng): number {
    const best = this.best(state);
    let choice = 0;
    let ties = 0;
    for (let a = 0; a < ACTIONS; a++) {
      if (this.values[state * ACTIONS + a] === best && rng.next() < 1 / ++ties) choice = a;
    }
    return choice;
  }

  /** Epsilon-greedy: explore at random with probability epsilon, else be greedy. */
  choose(state: number, epsilon: number, rng: Rng): number {
    return rng.next() < epsilon ? rng.int(ACTIONS) : this.greedy(state, rng);
  }

  learn(state: number, action: number, reward: number, next: number | null, alpha: number, gamma: number) {
    const k = state * ACTIONS + action;
    this.values[k] = qUpdate(this.values[k], reward, next === null ? 0 : this.best(next), alpha, gamma);
  }
}
