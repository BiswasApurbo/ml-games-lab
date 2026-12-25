/**
 * Decides how much drawing detail this device can afford. It only ever changes
 * how things look (canvas resolution and effects), never the simulation, because
 * that would change results and break shared seeds.
 */
export const QUALITY = [
  { maxPixelRatio: 2, effects: true },
  { maxPixelRatio: 1.25, effects: false },
  { maxPixelRatio: 0.75, effects: false },
] as const;

const WINDOW = 60;
/** Slower than 45 frames per second counts as struggling. */
const SLOW_MS = 1000 / 45;
const SMOOTH_MS = 1000 / 57;
/** Good windows in a row before trying more detail again. */
const RECOVERY = 6;
/** Longer gaps are tab switches or breakpoints, not slow drawing. */
const IGNORE_MS = 250;

export class QualityGovernor {
  level = 0;
  private frames = 0;
  private total = 0;
  private smooth = 0;
  private retries = 0;

  /** Feed the time since the last frame. Returns true when the level changed. */
  sample(ms: number): boolean {
    if (!(ms > 0) || ms > IGNORE_MS) return false;
    this.total += ms;
    if (++this.frames < WINDOW) return false;
    const average = this.total / this.frames;
    this.frames = 0;
    this.total = 0;
    if (average > SLOW_MS) {
      this.smooth = 0;
      if (this.level === QUALITY.length - 1) return false;
      this.level++;
      return true;
    }
    this.smooth = average <= SMOOTH_MS ? this.smooth + 1 : 0;
    // Try more detail once. If that is slow again, settle for the lower level.
    if (this.level > 0 && this.smooth >= RECOVERY && this.retries < 1) {
      this.level--;
      this.retries++;
      this.smooth = 0;
      return true;
    }
    return false;
  }
}
