import { today, numberParam } from "@/lib/validate";
import { DEFAULTS, missionById, type Mission, type Settings } from "./engine";

/** Everything needed to start the same run on another device. */
export interface Challenge {
  mission: Mission | null;
  seed: string;
  settings: Settings;
}

export function encodeChallenge({ mission, seed, settings }: Challenge): string {
  const params = new URLSearchParams({
    seed,
    mission: mission?.id ?? "sandbox",
    population: String(settings.population),
    mutation: String(settings.mutation),
  });
  if (!mission) {
    params.set("food", String(settings.food));
    params.set("predators", settings.predators ? "1" : "0");
  }
  return `?${params}`;
}

/** Reads a shared link. Null without a seed; bad values fall back to the defaults. */
export function decodeChallenge(query: string): Challenge | null {
  const params = new URLSearchParams(query);
  const seed = params.get("seed")?.trim().slice(0, 24);
  if (!seed) return null;
  const mission = missionById(params.get("mission"), seed);
  return {
    mission,
    seed,
    settings: {
      population: Math.round(numberParam(params, "population", 10, 120, DEFAULTS.population)),
      mutation: numberParam(params, "mutation", 0, 1, DEFAULTS.mutation),
      food: mission?.food ?? Math.round(numberParam(params, "food", 5, 100, DEFAULTS.food)),
      predators: mission?.predators ?? params.get("predators") === "1",
    },
  };
}

/** The same challenge for everyone who shares a date. */
export function dailyChallenge(date = today()): Challenge {
  const seed = `daily-${date}`;
  const mission = missionById("daily", seed)!;
  return { mission, seed, settings: { ...DEFAULTS, food: mission.food, predators: mission.predators } };
}
