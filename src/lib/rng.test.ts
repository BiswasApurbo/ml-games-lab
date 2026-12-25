import { describe, expect, it } from "vitest";
import { createRng, hashSeed, randomSeed } from "./rng";

const take = (seed: string | number, n: number) => {
  const rng = createRng(seed);
  return Array.from({ length: n }, () => rng.next());
};

describe("seeded RNG", () => {
  it("is deterministic for a seed", () => {
    expect(take("abc", 100)).toEqual(take("abc", 100));
    expect(take(42, 100)).toEqual(take(42, 100));
  });

  it("differs between seeds", () => {
    expect(take("abc", 5)).not.toEqual(take("abd", 5));
    expect(hashSeed("")).not.toBe(hashSeed("a"));
  });

  it("stays in [0, 1) with a mean near 0.5", () => {
    const xs = take("range", 20000);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...xs)).toBeLessThan(1);
    expect(xs.reduce((a, b) => a + b, 0) / xs.length).toBeCloseTo(0.5, 1);
  });

  it("int and range respect their bounds", () => {
    const rng = createRng("bounds");
    const seen = new Set<number>();
    for (let i = 0; i < 1000; i++) {
      seen.add(rng.int(6));
      const r = rng.range(-2, 3);
      expect(r).toBeGreaterThanOrEqual(-2);
      expect(r).toBeLessThan(3);
    }
    expect([...seen].sort()).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it("gaussian is finite with mean near 0 and variance near 1", () => {
    const rng = createRng("gauss");
    const xs = Array.from({ length: 20000 }, () => rng.gaussian());
    expect(xs.every(Number.isFinite)).toBe(true);
    const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
    const variance = xs.reduce((a, b) => a + (b - mean) ** 2, 0) / xs.length;
    expect(Math.abs(mean)).toBeLessThan(0.03);
    expect(Math.abs(variance - 1)).toBeLessThan(0.05);
  });

  it("makes five-character display seeds", () => {
    expect(randomSeed()).toMatch(/^[0-9a-z]{5}$/);
  });
});
