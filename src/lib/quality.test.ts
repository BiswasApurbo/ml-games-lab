import { describe, expect, it } from "vitest";
import { QUALITY, QualityGovernor } from "./quality";

const feed = (g: QualityGovernor, ms: number, frames: number) => {
  for (let i = 0; i < frames; i++) g.sample(ms);
  return g.level;
};

describe("adaptive quality", () => {
  it("keeps full quality at 60 and 120 frames per second", () => {
    expect(feed(new QualityGovernor(), 16.7, 1000)).toBe(0);
    expect(feed(new QualityGovernor(), 8.3, 1000)).toBe(0);
  });
  it("steps down while slow, and stops at the lowest level", () => {
    const g = new QualityGovernor();
    expect(feed(g, 30, 59)).toBe(0);
    expect(feed(g, 30, 1)).toBe(1);
    expect(feed(g, 30, 60)).toBe(2);
    expect(feed(g, 30, 600)).toBe(QUALITY.length - 1);
  });
  it("ignores one slow frame, tab switches, and nonsense", () => {
    const g = new QualityGovernor();
    feed(g, 16.7, 59);
    expect(feed(g, 100, 1)).toBe(0);
    for (const ms of [5000, NaN, -1, 0]) expect(feed(g, ms, 200)).toBe(0);
  });
  it("recovers once, then settles instead of flickering", () => {
    const g = new QualityGovernor();
    feed(g, 30, 60);
    expect(feed(g, 16.7, 360)).toBe(0);
    feed(g, 30, 60);
    expect(feed(g, 16.7, 3000)).toBe(1);
  });
});
