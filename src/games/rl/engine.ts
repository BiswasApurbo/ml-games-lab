import { createRng, randomSeed, type Rng } from "@/lib/rng";
import { Store } from "@/lib/store";
import { packFloats, unpackFloats } from "@/lib/validate";
import {
  HEIGHT,
  mazeProblem,
  paintCell,
  parseMaze,
  shortestPath,
  WIDTH,
  type Cell,
  type Maze,
  type Mission,
} from "./maze";
import { decayEpsilon, Environment, EPSILON_START, QTable, type Outcome } from "./qlearning";
import { missionById, type SavedTraining } from "./save";
import { decodeMaze, encodeMaze, randomMaze, type SharedMaze } from "./share";

export interface Settings {
  /** Learning rate. */
  alpha: number;
  /** Discount factor. */
  gamma: number;
  epsilonDecay: number;
}

export const DEFAULTS: Settings = { alpha: 0.3, gamma: 0.95, epsilonDecay: 0.97 };
/** Agent steps per second. */
export const SPEEDS = [
  { value: 8, label: "Slow" },
  { value: 60, label: "Medium" },
  { value: 600, label: "Fast" },
  { value: 6000, label: "Fastest" },
];
const RESCUE_SPEED = 7;
/** The success rate and average return cover this many recent episodes. */
export const WINDOW = 20;
const HISTORY = 2000;

export type Phase = "title" | "edit" | "train" | "rescue" | "result";

export interface Snapshot {
  /** Counts training runs, so the page can tell a new one from the last. */
  run: number;
  phase: Phase;
  running: boolean;
  mission: Mission | null;
  settings: Settings;
  speed: number;
  problem: string | null;
  shortest: number | null;
  episode: number;
  epsilon: number;
  successRate: number;
  successes: number;
  lastOutcome: Outcome | null;
  returns: readonly number[];
  averages: readonly number[];
  firstEpisode: number;
  heatmap: boolean;
  episodesLeft: number | null;
  result: {
    outcome: Outcome;
    /** It had begun to repeat itself, so the run was ended early. */
    stuck: boolean;
    steps: number;
    collected: number;
    rewards: number;
    score: number;
  } | null;
  tool: Cell;
  notice: string;
}

/** Up to 500 points for training episodes left unused. */
export const thriftPoints = (limit: number, used: number) => Math.round(500 * Math.max(0, 1 - used / limit));

/** 500 for the rescue, up to 500 for unused training, and 150 per reward collected. */
export const rescueScore = (limit: number, used: number, collected: number) =>
  500 + thriftPoints(limit, used) + 150 * collected;

const blankMaze = (): Maze => {
  const maze = parseMaze(Array.from({ length: HEIGHT }, () => ".".repeat(WIDTH)));
  maze.cells[Math.floor(HEIGHT / 2) * WIDTH + 1] = "start";
  maze.cells[Math.floor(HEIGHT / 2) * WIDTH + WIDTH - 2] = "goal";
  return maze;
};

export class RescueEngine extends Store<Snapshot> {
  maze: Maze = blankMaze();
  env = new Environment(this.maze);
  q = new QTable(this.env.states);
  cell = this.env.start;
  previousCell = this.env.start;
  collected = 0;
  /** Cells visited in the rescue run, for drawing its trail. */
  trail: number[] = [];
  /** States the rescue run left by its only best move, since it last chose at random. */
  private certain = new Set<number>();
  private rng: Rng;
  private phase: Phase = "title";
  private run = 0;
  private running = false;
  private mission: Mission | null = null;
  private settings = { ...DEFAULTS };
  private speed = 60;
  private heatmap = true;
  private episode = 0;
  private epsilon = EPSILON_START;
  private steps = 0;
  private total = 0;
  private outcomes: boolean[] = [];
  private returns: number[] = [];
  private averages: number[] = [];
  private lastOutcome: Outcome | null = null;
  private result: Snapshot["result"] = null;
  private tool: Cell = "wall";
  private notice = "";
  private pending = 0;
  private sincePublish = 0;

  constructor(seed?: string) {
    super();
    this.rng = createRng(seed ?? "rescue");
    if (!seed) this.reseed = () => createRng(randomSeed());
  }

  private reseed: () => Rng = () => this.rng;

  protected snapshot(): Snapshot {
    return {
      run: this.run,
      phase: this.phase,
      running: this.running,
      mission: this.mission,
      settings: this.settings,
      speed: this.speed,
      problem: mazeProblem(this.maze),
      shortest: shortestPath(this.maze),
      episode: this.episode,
      epsilon: this.epsilon,
      successRate: this.outcomes.length ? this.outcomes.filter(Boolean).length / this.outcomes.length : 0,
      successes: this.outcomes.filter(Boolean).length,
      lastOutcome: this.lastOutcome,
      ...this.history(),
      firstEpisode: this.episode - this.returns.length + 1,
      heatmap: this.heatmap,
      episodesLeft: this.mission && this.mission.episodes - this.episode,
      result: this.result,
      tool: this.tool,
      notice: this.notice,
    };
  }

  private copied = { episode: -1, returns: [] as readonly number[], averages: [] as readonly number[] };

  /** Copies the chart data only after an episode ends, so the chart can skip redraws. */
  private history() {
    if (this.copied.episode !== this.episode) {
      this.copied = { episode: this.episode, returns: this.returns.slice(), averages: this.averages.slice() };
    }
    return { returns: this.copied.returns, averages: this.copied.averages };
  }

  /** How far the agent has moved between cells, for smooth drawing. */
  get progress() {
    return this.running && !(this.phase === "train" && this.speed > 60) ? Math.min(1, this.pending) : 1;
  }

  startMission(mission: Mission) {
    this.mission = mission;
    this.maze = parseMaze(mission.rows);
    this.phase = "train";
    this.forget();
    this.publish();
  }

  /** Opens the editor on a blank maze, or on the current one. */
  edit(keepMaze = false) {
    this.mission = null;
    if (!keepMaze) this.maze = blankMaze();
    this.phase = "edit";
    this.forget();
    this.publish();
  }

  /** Opens a shared maze in the editor, with the settings it came with. */
  open({ maze, settings }: SharedMaze) {
    this.settings = { ...settings };
    this.useMaze(maze);
  }

  /** Puts a finished maze in the editor. */
  useMaze(maze: Maze) {
    this.maze = maze;
    this.edit(true);
  }

  randomize() {
    this.useMaze(randomMaze(randomSeed()));
  }

  /** Training as of now, or null if nothing was learned yet or training is over. */
  save(): SavedTraining | null {
    if (this.phase !== "train" || this.episode === 0) return null;
    const { mission } = this;
    return {
      mission: mission && (mission.id === "daily" ? mission.title.replace("Daily maze ", "daily-") : mission.id),
      maze: encodeMaze(this.maze),
      settings: this.settings,
      speed: this.speed,
      episode: this.episode,
      epsilon: this.epsilon,
      outcomes: this.outcomes.slice(),
      returns: packFloats(Float64Array.from(this.returns)),
      averages: packFloats(Float64Array.from(this.averages)),
      q: packFloats(this.q.values),
    };
  }

  /** Continues training accepted by `parseTraining`, paused at the start of an episode. */
  restore(saved: SavedTraining) {
    this.mission = missionById(saved.mission);
    this.maze = decodeMaze(saved.maze)!;
    this.phase = "train";
    this.forget();
    this.settings = { ...saved.settings };
    this.speed = saved.speed;
    this.episode = saved.episode;
    this.epsilon = saved.epsilon;
    this.outcomes = saved.outcomes.slice(-WINDOW);
    this.returns = [...unpackFloats(saved.returns)!];
    this.averages = [...unpackFloats(saved.averages)!];
    this.q.values.set(unpackFloats(saved.q)!);
    this.publish();
  }

  toTitle() {
    this.phase = "title";
    this.mission = null;
    this.settings = { ...DEFAULTS };
    this.speed = 60;
    this.forget();
    this.publish();
  }

  /** Erases everything the agent has learned and starts again from episode 0. */
  reset() {
    if (this.phase !== "edit") this.phase = "train";
    this.forget();
    this.publish();
  }

  private forget() {
    this.run++;
    this.rng = this.reseed();
    this.env = new Environment(this.maze);
    this.q = new QTable(this.env.states);
    this.running = false;
    this.episode = 0;
    this.epsilon = EPSILON_START;
    this.outcomes = [];
    this.returns = [];
    this.averages = [];
    this.copied = { episode: -1, returns: [], averages: [] };
    this.lastOutcome = null;
    this.result = null;
    this.notice = "";
    this.trail = [];
    this.pending = 0;
    this.placeAtStart();
  }

  private placeAtStart() {
    this.cell = this.previousCell = this.env.start;
    this.collected = 0;
    this.steps = 0;
    this.total = 0;
  }

  configure(change: Partial<Settings>) {
    this.settings = { ...this.settings, ...change };
    this.publish();
  }

  setSpeed(speed: number) {
    this.speed = speed;
    this.pending = 0;
    this.publish();
  }

  setHeatmap(on: boolean) {
    this.heatmap = on;
    this.publish();
  }

  setTool(tool: Cell) {
    this.tool = tool;
    this.publish();
  }

  /** Any change to the maze discards what was learned, since it may no longer hold. */
  paint(index: number, value: Cell = this.tool) {
    if (this.phase !== "edit") return;
    const next = paintCell(this.maze, index, value);
    if (!next) {
      const full = value === "reward" && this.maze.cells[index] !== "reward";
      this.notice = full ? "A maze can hold four rewards. Erase one to place another." : "";
    } else {
      this.maze = next;
      this.forget();
    }
    this.publish();
  }

  /** Leaves the editor. Does nothing while the maze has a problem. */
  finishEditing() {
    if (this.phase !== "edit" || mazeProblem(this.maze)) return;
    this.phase = "train";
    this.publish();
  }

  setRunning(running: boolean) {
    if (this.phase !== "train" && this.phase !== "rescue") return;
    if (running && this.phase === "train" && (mazeProblem(this.maze) || this.outOfEpisodes)) return;
    this.running = running;
    this.publish();
  }

  private get outOfEpisodes() {
    return this.mission !== null && this.episode >= this.mission.episodes;
  }

  /** One run with no exploration and no learning. This decides the mission. */
  startRescue() {
    if (this.phase !== "train" || this.episode === 0) return;
    this.phase = "rescue";
    this.placeAtStart();
    this.trail = [this.cell];
    this.certain.clear();
    this.pending = 0;
    this.running = true;
    this.publish();
  }

  frame(dt: number) {
    if (!this.running) return;
    const rescue = this.phase === "rescue";
    this.pending += dt * (rescue ? RESCUE_SPEED : this.speed);
    const deadline = performance.now() + 10;
    while (this.pending >= 1 && this.running) {
      this.pending -= 1;
      if (rescue) this.rescueStep();
      else this.trainStep();
      if (performance.now() > deadline) this.pending = Math.min(this.pending, 1);
    }
    this.sincePublish += dt;
    if (this.sincePublish > 0.12) {
      this.sincePublish = 0;
      this.publish();
    }
  }

  /** One step of Q-learning: act, observe, update, and maybe end the episode. */
  trainStep() {
    const { env, q } = this;
    const { alpha, gamma } = this.settings;
    const state = env.state(this.cell, this.collected);
    const action = q.choose(state, this.epsilon, this.rng);
    const result = env.act(this.cell, this.collected, action);
    q.learn(state, action, result.reward, result.end ? null : env.state(result.cell, result.collected), alpha, gamma);
    this.previousCell = this.cell;
    this.cell = result.cell;
    this.collected = result.collected;
    this.total += result.reward;
    this.steps++;
    const outcome = result.end ?? (this.steps >= env.maxSteps ? "timeout" : null);
    if (outcome) this.endEpisode(outcome);
  }

  private endEpisode(outcome: Outcome) {
    this.episode++;
    this.lastOutcome = outcome;
    this.outcomes.push(outcome === "goal");
    if (this.outcomes.length > WINDOW) this.outcomes.shift();
    this.returns.push(this.total);
    const recent = this.returns.slice(-WINDOW);
    this.averages.push(recent.reduce((a, b) => a + b, 0) / recent.length);
    if (this.returns.length > HISTORY) {
      this.returns.shift();
      this.averages.shift();
    }
    this.epsilon = decayEpsilon(this.epsilon, this.settings.epsilonDecay);
    this.placeAtStart();
    if (this.outOfEpisodes) {
      this.running = false;
      this.publish();
    }
  }

  private rescueStep() {
    const { env, q } = this;
    const state = env.state(this.cell, this.collected);
    if (q.tied(state)) this.certain.clear();
    else this.certain.add(state);
    const action = q.greedy(state, this.rng);
    const next = env.act(this.cell, this.collected, action);
    this.previousCell = this.cell;
    this.cell = next.cell;
    this.collected = next.collected;
    this.trail.push(next.cell);
    this.steps++;
    // Back in one of those states, it would repeat the same moves for ever.
    const stuck = !next.end && this.certain.has(env.state(this.cell, this.collected));
    const outcome = next.end ?? (stuck || this.steps >= env.maxSteps ? "timeout" : null);
    if (!outcome) return;
    const collected = this.collected.toString(2).split("1").length - 1;
    this.running = false;
    this.phase = "result";
    this.result = {
      outcome,
      stuck,
      steps: this.steps,
      collected,
      rewards: this.maze.cells.filter((c) => c === "reward").length,
      score: outcome === "goal" && this.mission ? rescueScore(this.mission.episodes, this.episode, collected) : 0,
    };
    this.publish();
  }
}
