import { describe, expect, it } from "vitest";
import * as d from "./dmath";

const grid = (lo: number, hi: number, n = 4001) => Array.from({ length: n }, (_, i) => lo + ((hi - lo) * i) / (n - 1));
const worst = (xs: number[], f: (x: number) => number, g: (x: number) => number) =>
  Math.max(...xs.map((x) => Math.abs(f(x) - g(x))));

describe("deterministic math agrees with the built-ins", () => {
  it("sin and cos", () => {
    expect(worst(grid(-12, 12), d.sin, Math.sin)).toBeLessThan(1e-11);
    expect(worst(grid(-12, 12), d.cos, Math.cos)).toBeLessThan(1e-11);
  });
  it("tanh, including saturation", () => {
    expect(worst(grid(-25, 25), d.tanh, Math.tanh)).toBeLessThan(1e-14);
    expect([d.tanh(0), d.tanh(1e6), d.tanh(-1e6)]).toEqual([0, 1, -1]);
  });
  it("exp and log", () => {
    expect(worst(grid(-20, 5), d.exp, Math.exp)).toBeLessThan(1e-12);
    expect(worst(grid(1e-9, 50), d.log, Math.log)).toBeLessThan(1e-13);
    expect(d.log(2 ** -53)).toBeCloseTo(Math.log(2 ** -53), 12);
    expect([d.exp(-1000), d.exp(1000)]).toEqual([0, Infinity]);
  });
  it("atan2 in every quadrant and on the axes", () => {
    for (const a of grid(-3.14, 3.14, 500)) {
      expect(d.atan2(3 * Math.sin(a), 3 * Math.cos(a))).toBeCloseTo(a, 11);
    }
    expect([d.atan2(0, 1), d.atan2(1, 0), d.atan2(-1, 0), d.atan2(0, 0)]).toEqual([0, d.PI / 2, -d.PI / 2, 0]);
    expect(d.atan2(0, -1)).toBeCloseTo(d.PI, 14);
  });
  it("wraps angles into one turn", () => {
    for (const a of grid(-20, 20, 500)) {
      const w = d.wrapAngle(a);
      expect(Math.abs(w)).toBeLessThanOrEqual(d.PI + 1e-12);
      expect(Math.cos(w)).toBeCloseTo(Math.cos(a), 11);
    }
  });
});
