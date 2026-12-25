import { describe, expect, it } from "vitest";
import { niceStep } from "./LineChart";

describe("niceStep", () => {
  it("rounds up to 1, 2 or 5 times a power of ten", () => {
    expect(niceStep(100, 4)).toBe(50);
    expect(niceStep(8, 4)).toBe(2);
    expect(niceStep(0.9, 4)).toBeCloseTo(0.5);
  });
  it("never returns zero or NaN for a flat range", () => {
    expect(niceStep(0, 4)).toBe(1);
    expect(niceStep(NaN, 4)).toBe(1);
  });
});
