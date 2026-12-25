import { createRng, randomSeed, type Rng } from "@/lib/rng";
import { Store } from "@/lib/store";
import { isCount, isFields } from "@/lib/validate";
import { attackMap, classify, type Prediction } from "./classify";
import {
  changeFrom,
  createRaster,
  inkOf,
  paintStroke,
  rasterize,
  speckle,
  tryPaint,
  type Point,
  type Raster,
  type Stroke,
} from "./raster";
import { writeDigit } from "./templates";

export const DRAW_LEVELS = [
  { confidence: 0.5, seconds: 20 },
  { confidence: 0.6, seconds: 16 },
  { confidence: 0.7, seconds: 13 },
  { confidence: 0.8, seconds: 11 },
  { confidence: 0.85, seconds: 9 },
  { confidence: 0.9, seconds: 8 },
];
export const DIGITS_PER_LEVEL = 4;
export const MAX_MISSES = 3;

/** Budget is ink added plus removed, as a fraction of the original ink. */
export const FOOL_LEVELS = [
  { from: 5, to: 3, budget: 0.3 },
  { from: 7, to: 3, budget: 0.28 },
  { from: 8, to: 3, budget: 0.24 },
  { from: 9, to: 4, budget: 0.22 },
  { from: 3, to: 5, budget: 0.22 },
  { from: 1, to: 8, budget: 0.32 },
  { from: 5, to: 0, budget: 0.24 },
  { from: 0, to: 5, budget: 0.22 },
];
/** The starting digit must be read correctly with at least this confidence. */
export const LOCK_CONFIDENCE = 0.6;
/** The attack wins when the target is the top class with at least this confidence. */
export const FOOL_CONFIDENCE = 0.5;

export type Tool = "pen" | "eraser" | "speckle";
export type Phase = "title" | "draw" | "drawResult" | "drawOver" | "setup" | "attack" | "fooled" | "foolOver";

const PEN_RADIUS = 11;
const TOOL_RADIUS = { pen: 5, eraser: 7, speckle: 0 };
const SPECKLE_SPACING = 12;

export interface Verdict {
  passed: boolean;
  asked: number;
  digit: number | null;
  confidence: number;
  points: number;
  timedOut: boolean;
  /** How the points add up. Empty when there are none. */
  reason: string;
}

/** Progress between digits. A run resumes with a fresh digit at the same level. */
export interface SavedGame {
  mode: "draw" | "fool";
  level: number;
  score: number;
  streak: number;
  bestStreak: number;
  drawn: number;
  misses: number;
}

export function parseSavedGame(v: unknown): SavedGame | null {
  if (!isFields(v) || (v.mode !== "draw" && v.mode !== "fool")) return null;
  const { mode, level, score, streak, bestStreak, drawn, misses } = v;
  const levels = mode === "draw" ? DRAW_LEVELS.length : FOOL_LEVELS.length;
  if (!isCount(level, levels - 1) || !isCount(score) || !isCount(streak) || !isCount(bestStreak)) return null;
  if (!isCount(drawn) || !isCount(misses, MAX_MISSES - 1)) return null;
  if (mode === "draw" && level !== Math.floor(drawn / DIGITS_PER_LEVEL)) return null;
  return { mode, level, score, streak, bestStreak, drawn, misses };
}

export interface Snapshot {
  /** Counts runs, so the page can tell a new one from the last. */
  run: number;
  phase: Phase;
  paused: boolean;
  /** True while the clock runs or the pen is down, so the page must keep drawing. */
  active: boolean;
  level: number;
  score: number;
  streak: number;
  bestStreak: number;
  prediction: Prediction;
  canUndo: boolean;
  asked: number;
  drawn: number;
  misses: number;
  timeLeft: number;
  /** True while the clock waits for a first-time player to start drawing. */
  waiting: boolean;
  verdict: Verdict | null;
  tool: Tool;
  hint: boolean;
  hintUsed: boolean;
  /** Attack hint per grid cell, present only while the hint is on. */
  map: Float32Array | null;
  cost: number;
  blocked: boolean;
}

export const multiplier = (streak: number) => 1 + 0.1 * Math.min(10, Math.max(0, streak - 1));

/** The parts of each score, in words, matching the formulas below. */
export const explainDraw = (confidence: number, secondsLeft: number, streak: number) =>
  `${(100 * confidence).toFixed(1)} for confidence and ${(5 * Math.max(0, secondsLeft)).toFixed(1)} for time left` +
  (streak > 1 ? `, times ${multiplier(streak).toFixed(1)} for the streak` : "");

export function explainFool(level: number, cost: number, budget: number, hintUsed: boolean, streak: number) {
  const thrift = 200 * Math.max(0, 1 - cost / budget);
  return (
    `${100 * (level + 1)} for level ${level + 1} and ${(hintUsed ? thrift / 2 : thrift).toFixed(1)} for ink saved` +
    (hintUsed ? " (halved by the hint)" : "") +
    (streak > 1 ? `, times ${multiplier(streak).toFixed(1)} for the streak` : "")
  );
}

/** Draw mode: up to 100 for confidence and 5 per second left, times the streak bonus. */
export const drawPoints = (confidence: number, secondsLeft: number, streak: number) =>
  Math.round((100 * confidence + 5 * Math.max(0, secondsLeft)) * multiplier(streak));

/** Fool mode: 100 per level plus up to 200 for unspent budget, halved with the hint. */
export function foolPoints(level: number, cost: number, budget: number, hintUsed: boolean, streak: number) {
  const thrift = 200 * Math.max(0, 1 - cost / budget);
  return Math.round((100 * (level + 1) + (hintUsed ? thrift / 2 : thrift)) * multiplier(streak));
}

export class ClassifierEngine extends Store<Snapshot> {
  /** Each entry is one undoable action. */
  actions: Stroke[][] = [];
  /** The locked digit under attack in Fool mode. */
  base: Stroke[] = [];
  private raster: Raster = createRaster();
  private original: Raster = createRaster();
  private prediction: Prediction = classify(this.raster);
  private rng: Rng = createRng("classifier");
  private phase: Phase = "title";
  private run = 0;
  private paused = false;
  private waiting = false;
  private level = 0;
  private score = 0;
  private streak = 0;
  private bestStreak = 0;
  private asked = 0;
  private drawn = 0;
  private misses = 0;
  private timeLeft = 0;
  private verdict: Verdict | null = null;
  private tool: Tool = "pen";
  private hint = false;
  private hintUsed = false;
  private cost = 0;
  private blocked = false;
  private originalInk = 1;
  /** True when the prediction is older than the ink. */
  private stale = false;
  private pen: Point | null = null;
  private shownTime = 0;

  protected snapshot(): Snapshot {
    return {
      run: this.run,
      phase: this.phase,
      paused: this.paused,
      active: !this.paused && ((this.phase === "draw" && !this.waiting) || this.pen !== null),
      level: this.level,
      score: this.score,
      streak: this.streak,
      bestStreak: this.bestStreak,
      prediction: this.prediction,
      canUndo: this.actions.length > 0 && this.canEdit,
      asked: this.asked,
      drawn: this.drawn,
      misses: this.misses,
      timeLeft: this.timeLeft,
      waiting: this.waiting,
      verdict: this.verdict,
      tool: this.tool,
      hint: this.hint,
      hintUsed: this.hintUsed,
      map: this.phase === "attack" && this.hint ? attackMap(this.prediction, FOOL_LEVELS[this.level].to) : null,
      cost: this.cost,
      blocked: this.blocked,
    };
  }

  get canEdit() {
    return !this.paused && (this.phase === "draw" || this.phase === "setup" || this.phase === "attack");
  }

  private begin(phase: Phase) {
    this.run++;
    this.waiting = false;
    this.rng = createRng(randomSeed());
    this.level = 0;
    this.score = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.drawn = 0;
    this.misses = 0;
    this.verdict = null;
    this.paused = false;
    this.phase = phase;
    this.wipe();
  }

  /** With `patient`, the first clock waits until the player starts drawing. */
  startDraw(patient = false) {
    this.begin("draw");
    this.ask();
    this.waiting = patient;
    this.publish();
  }

  startFool() {
    this.begin("setup");
    this.publish();
  }

  /** The run as it will be when the next digit or level starts, or null in between. */
  save(): SavedGame | null {
    const { phase, score, streak, bestStreak, drawn, misses } = this;
    const run = { score, streak, bestStreak, drawn, misses };
    if (phase === "draw" || phase === "drawResult") {
      return { mode: "draw", level: Math.floor(drawn / DIGITS_PER_LEVEL), ...run };
    }
    if (phase === "setup") return { mode: "fool", level: this.level, ...run };
    if (phase === "fooled") return { mode: "fool", level: this.level + 1, ...run };
    return null;
  }

  /** Continues a run accepted by `parseSavedGame`. The clock waits for the first stroke. */
  restore({ mode, ...progress }: SavedGame) {
    this.begin(mode === "draw" ? "draw" : "setup");
    Object.assign(this, progress);
    if (mode === "draw") {
      this.ask();
      this.waiting = true;
    }
    this.publish();
  }

  toTitle() {
    this.begin("title");
    this.publish();
  }

  setPaused(paused: boolean) {
    this.paused = paused;
    this.pen = null;
    this.publish();
  }

  setTool(tool: Tool) {
    this.tool = tool;
    this.publish();
  }

  setHint(on: boolean) {
    this.hint = on;
    if (on) this.hintUsed = true;
    this.publish();
  }

  /* ---------- drawing ---------- */

  penDown(p: Point) {
    if (!this.canEdit) return;
    this.pen = p;
    this.waiting = false;
    this.actions.push([]);
    this.apply(p, p);
    this.flush();
  }

  penMove(p: Point) {
    if (!this.pen || !this.canEdit) return;
    const distance = Math.hypot(p.x - this.pen.x, p.y - this.pen.y);
    if (distance < (this.isSpeckling ? SPECKLE_SPACING : 1.5)) return;
    this.apply(this.pen, p);
    this.pen = p;
  }

  penUp() {
    if (!this.pen) return;
    this.pen = null;
    if (this.actions.at(-1)?.length === 0) this.actions.pop();
    if (this.stale) this.predict();
    if (this.phase === "attack") this.checkFooled();
    this.publish();
  }

  get penIsDown() {
    return this.pen !== null;
  }

  private get isSpeckling() {
    return this.phase === "attack" && this.tool === "speckle";
  }

  /** Paints from `a` to `b` with the active tool, unless it would break the budget. */
  private apply(a: Point, b: Point) {
    const action = this.actions[this.actions.length - 1];
    const points = a === b ? [a] : [a, b];
    if (this.phase !== "attack") {
      const stroke: Stroke = { mode: "ink", radius: PEN_RADIUS, points };
      paintStroke(this.raster, stroke);
      this.record(action, stroke);
    } else {
      const strokes: Stroke[] = this.isSpeckling
        ? speckle(b, this.rng)
        : [{ mode: this.tool === "eraser" ? "erase" : "ink", radius: TOOL_RADIUS[this.tool], points }];
      const { budget } = FOOL_LEVELS[this.level];
      const delta = tryPaint(
        this.raster,
        this.original,
        strokes,
        // Going back toward the original is always allowed.
        (d) => d <= 0 || this.cost + d / this.originalInk <= budget,
      );
      this.blocked = delta === null;
      if (delta === null) {
        this.stale = true;
        return;
      }
      this.cost = Math.max(0, this.cost + delta / this.originalInk);
      strokes.forEach((s) => this.record(action, s));
    }
    this.stale = true;
  }

  /** Adds a stroke to an action, extending the previous one where they join. */
  private record(action: Stroke[], stroke: Stroke) {
    const last = action.at(-1);
    const end = last?.points.at(-1);
    const [first, next] = stroke.points;
    if (last && end && next && end.x === first.x && end.y === first.y) last.points.push(next);
    else action.push(stroke);
  }

  /**
   * Runs the network on ink drawn since the last call. A fast pointer reports
   * many points per frame, so the page calls this once per frame instead.
   */
  flush() {
    if (!this.stale) return;
    this.predict();
    this.publish();
  }

  private predict() {
    this.stale = false;
    this.prediction = this.phase === "attack" ? classify(this.raster, this.prediction.frame) : classify(this.raster);
  }

  private rebuild() {
    this.pen = null;
    this.blocked = false;
    this.raster = rasterize([...this.base, ...this.actions.flat()]);
    this.cost = this.phase === "attack" ? changeFrom(this.original, this.raster) : 0;
    this.predict();
  }

  private wipe() {
    this.actions = [];
    this.base = [];
    this.hint = false;
    this.hintUsed = false;
    this.rebuild();
  }

  undo() {
    if (!this.canEdit || this.actions.length === 0) return;
    this.actions.pop();
    this.rebuild();
    this.publish();
  }

  /** Clears the drawing, or in an attack, clears your changes to the digit. */
  clear() {
    if (!this.canEdit) return;
    this.actions = [];
    this.rebuild();
    this.publish();
  }

  /* ---------- draw mode ---------- */

  private ask() {
    const previous = this.asked;
    this.asked = this.rng.int(9);
    if (this.asked >= previous) this.asked++; // never the same digit twice in a row
    this.timeLeft = DRAW_LEVELS[this.level].seconds;
    this.shownTime = this.timeLeft;
    this.verdict = null;
    this.phase = "draw";
    this.wipe();
  }

  tick(dt: number) {
    if (this.phase !== "draw" || this.paused || this.waiting) return;
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft === 0) this.judge(true);
    else if (this.shownTime - this.timeLeft >= 0.1) {
      this.shownTime = this.timeLeft;
      this.publish();
    }
  }

  submit() {
    if (this.stale) this.predict();
    if (this.phase === "draw" && !this.paused && this.prediction.digit !== null) this.judge(false);
  }

  /** Judges the actual prediction for the ink on the canvas. */
  private judge(timedOut: boolean) {
    if (this.stale) this.predict();
    const { digit, confidence } = this.prediction;
    const passed = digit === this.asked && confidence >= DRAW_LEVELS[this.level].confidence;
    this.streak = passed ? this.streak + 1 : 0;
    this.bestStreak = Math.max(this.bestStreak, this.streak);
    const points = passed ? drawPoints(confidence, this.timeLeft, this.streak) : 0;
    this.score += points;
    if (passed) this.drawn++;
    else this.misses++;
    const reason = passed ? explainDraw(confidence, this.timeLeft, this.streak) : "";
    this.verdict = { passed, asked: this.asked, digit, confidence, points, timedOut, reason };
    this.pen = null;
    const finished = this.drawn >= DRAW_LEVELS.length * DIGITS_PER_LEVEL;
    this.phase = finished || this.misses >= MAX_MISSES ? "drawOver" : "drawResult";
    this.publish();
  }

  nextDigit() {
    if (this.phase !== "drawResult") return;
    this.level = Math.floor(this.drawn / DIGITS_PER_LEVEL);
    this.ask();
    this.publish();
  }

  /* ---------- fool mode ---------- */

  /** Writes a sample digit that the model really does read correctly. */
  useSample() {
    if (this.phase !== "setup" || this.paused) return;
    const { from } = FOOL_LEVELS[this.level];
    for (let attempt = 0; attempt < 20; attempt++) {
      // Fall back to the clean template if the wobbly ones are misread.
      const strokes = writeDigit(from, this.rng, attempt < 15 ? 0.5 : 0, PEN_RADIUS);
      this.actions = [strokes];
      this.rebuild();
      if (this.canLock()) break;
    }
    this.publish();
  }

  canLock() {
    const { digit, confidence } = this.prediction;
    return this.phase === "setup" && digit === FOOL_LEVELS[this.level].from && confidence >= LOCK_CONFIDENCE;
  }

  lock() {
    if (this.paused || !this.canLock()) return;
    this.base = this.actions.flat();
    this.actions = [];
    this.original = this.raster.slice();
    this.originalInk = Math.max(1e-6, inkOf(this.original));
    this.cost = 0;
    this.tool = "pen";
    this.hint = false;
    this.hintUsed = false;
    this.phase = "attack";
    this.publish();
  }

  private checkFooled() {
    const { digit, confidence } = this.prediction;
    const { to, budget } = FOOL_LEVELS[this.level];
    if (digit !== to || confidence < FOOL_CONFIDENCE) return;
    this.streak++;
    this.bestStreak = Math.max(this.bestStreak, this.streak);
    const points = foolPoints(this.level, this.cost, budget, this.hintUsed, this.streak);
    this.score += points;
    const reason = explainFool(this.level, this.cost, budget, this.hintUsed, this.streak);
    this.verdict = { passed: true, asked: to, digit, confidence, points, timedOut: false, reason };
    this.phase = this.level === FOOL_LEVELS.length - 1 ? "foolOver" : "fooled";
  }

  nextLevel() {
    if (this.phase !== "fooled") return;
    this.level++;
    this.verdict = null;
    this.phase = "setup";
    this.wipe();
    this.publish();
  }

  /** Start this level again with a new digit. Ends the streak. */
  restartLevel() {
    if (this.phase !== "attack" || this.paused) return;
    this.streak = 0;
    this.phase = "setup";
    this.wipe();
    this.publish();
  }
}
