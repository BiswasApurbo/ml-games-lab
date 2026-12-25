import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseProfile, withAchievements, withCoached, withResult, type Profile } from "./profile";
import { parseSettings } from "./settings";
import { eraseData, load, remove, save } from "./storage";
import { numberParam, packFloats, today, unpackFloats } from "./validate";

/** localStorage keeps its entries as own properties, which `Object.keys` relies on. */
function fakeStorage(full = false) {
  const store = {} as Record<string, string>;
  const define = (name: string, value: unknown) => Object.defineProperty(store, name, { value, enumerable: false });
  define("getItem", (k: string) => (Object.hasOwn(store, k) ? store[k] : null));
  define("setItem", (k: string, v: string) => {
    if (full) throw new Error("QuotaExceededError");
    store[k] = v;
  });
  define("removeItem", (k: string) => delete store[k]);
  return store;
}

const text = (v: unknown) => (typeof v === "string" ? v : null);
let store: Record<string, string>;
beforeEach(() => {
  store = fakeStorage();
  vi.stubGlobal("window", { localStorage: store });
  eraseData();
});

describe("storage", () => {
  it("saves, loads, and removes", () => {
    save("rl:a", "hello");
    expect(load("rl:a", text)).toBe("hello");
    remove("rl:a");
    expect(load("rl:a", text)).toBeNull();
  });
  it("treats corrupt, truncated, or unknown data as missing", () => {
    for (const raw of ["", "{", "null", "[]", "7", '{"v":99,"data":"x"}', '{"v":1,"data":5}']) {
      store["ml-games-lab:rl:a"] = raw;
      expect(load("rl:a", text)).toBeNull();
    }
  });
  it("survives a parser that throws", () => {
    save("rl:a", {});
    expect(
      load("rl:a", () => {
        throw new Error("bad shape");
      }),
    ).toBeNull();
  });
  it("returns the same object until the data changes", () => {
    const parse = (v: unknown) => ({ v });
    save("rl:a", 1);
    const first = load("rl:a", parse);
    expect(load("rl:a", parse)).toBe(first);
    save("rl:a", 2);
    expect(load("rl:a", parse)).toEqual({ v: 2 });
  });
  it("keeps working for the session when storage is full or blocked", () => {
    vi.stubGlobal("window", { localStorage: fakeStorage(true) });
    save("rl:a", "kept");
    expect(load("rl:a", text)).toBe("kept");
    vi.stubGlobal("window", {
      get localStorage() {
        throw new Error("SecurityError");
      },
    });
    save("rl:b", "also kept");
    expect(load("rl:b", text)).toBe("also kept");
    eraseData("rl");
    expect(load("rl:b", text)).toBeNull();
  });
  it("erases one game or everything, and never another site's keys", () => {
    save("rl:a", "1");
    save("evolution:a", "2");
    store["other-app"] = "mine";
    eraseData("rl");
    expect(load("rl:a", text)).toBeNull();
    expect(load("evolution:a", text)).toBe("2");
    eraseData();
    expect(Object.keys(store)).toEqual(["other-app"]);
  });
});

describe("profile", () => {
  const empty: Profile = { earned: {}, results: [], coached: [] };
  it("keeps the first time an achievement was earned", () => {
    const once = withAchievements(empty, ["a"], 10);
    expect(withAchievements(once, ["a"], 20)).toBe(once);
    expect(withAchievements(once, ["a", "b"], 20).earned).toEqual({ a: 10, b: 20 });
  });
  it("keeps the ten newest results, newest first", () => {
    let p = empty;
    for (let i = 0; i < 14; i++) p = withResult(p, { at: i, title: `run ${i}`, score: i });
    expect(p.results.map((r) => r.score)).toEqual([13, 12, 11, 10, 9, 8, 7, 6, 5, 4]);
  });
  it("remembers finished tips once", () => {
    const p = withCoached(empty, "draw");
    expect(withCoached(p, "draw")).toBe(p);
  });
  it("keeps the valid parts of damaged data", () => {
    expect(parseProfile("x")).toBeNull();
    expect(
      parseProfile({
        earned: { a: 5, b: "soon" },
        results: [{ at: 1, title: "ok", score: null }, { at: NaN, title: "bad", score: 1 }, null],
        coached: ["draw", 7],
      }),
    ).toEqual({ earned: { a: 5 }, results: [{ at: 1, title: "ok", score: null }], coached: ["draw"] });
    expect(parseProfile({})).toEqual(empty);
  });
  it("starts with sound off and shortcuts on", () => {
    expect(parseSettings({ sound: "loud" })).toEqual({ sound: false, shortcuts: true });
    expect(parseSettings({ sound: true, shortcuts: false })).toEqual({ sound: true, shortcuts: false });
  });
});

describe("validation", () => {
  it("packs floats without losing a bit", () => {
    const values = Float64Array.from({ length: 5000 }, (_, i) => Math.sin(i) / 3);
    values[0] = -0;
    values[1] = Number.MIN_VALUE;
    expect(unpackFloats(packFloats(values))).toEqual(values);
  });
  it("rejects damaged or non-finite floats", () => {
    for (const bad of [
      null,
      5,
      "!!",
      "AAAA",
      packFloats(Float64Array.of(1, NaN)),
      packFloats(Float64Array.of(Infinity)),
    ]) {
      expect(unpackFloats(bad)).toBeNull();
    }
  });
  it("reads numbers from links within limits", () => {
    const params = new URLSearchParams("a=0.5&b=99&c=NaN&d=");
    expect(["a", "b", "c", "d", "e"].map((n) => numberParam(params, n, 0, 1, 0.1))).toEqual([0.5, 0.1, 0.1, 0.1, 0.1]);
  });
  it("formats the local date", () => {
    expect(today(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  });
});
