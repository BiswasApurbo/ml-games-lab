import { isCount, isFields, isNumber, unpackFloats } from "@/lib/validate";
import { SPEEDS, type Settings } from "./engine";
import { ACTIONS, mazeProblem, MISSIONS, type Maze, type Mission } from "./maze";
import { dailyMission, decodeMaze } from "./share";
import { Environment } from "./qlearning";

/** Training progress as of the last finished episode. */
export interface SavedTraining {
  /** A mission id, "daily-" and a date, or null for a custom maze. */
  mission: string | null;
  maze: string;
  settings: Settings;
  speed: number;
  episode: number;
  epsilon: number;
  outcomes: boolean[];
  returns: string;
  averages: string;
  q: string;
}

export function missionById(id: string | null): Mission | null {
  const date = id?.match(/^daily-(\d{4}-\d\d-\d\d)$/)?.[1];
  return date ? dailyMission(date) : (MISSIONS.find((m) => m.id === id) ?? null);
}

/** Checks saved training completely, so that `restore` cannot fail. */
export function parseTraining(v: unknown): SavedTraining | null {
  if (!isFields(v) || !isFields(v.settings)) return null;
  const { alpha, gamma, epsilonDecay } = v.settings;
  if (!isNumber(alpha, 0.01, 1) || !isNumber(gamma, 0.5, 0.99) || !isNumber(epsilonDecay, 0.9, 0.999)) return null;
  const maze: Maze | null = decodeMaze(v.maze);
  if (!maze || mazeProblem(maze) || !SPEEDS.some((s) => s.value === v.speed)) return null;
  if (v.mission !== null && (typeof v.mission !== "string" || !missionById(v.mission))) return null;
  if (!isCount(v.episode, 1e9) || v.episode === 0 || !isNumber(v.epsilon, 0, 1)) return null;
  if (!Array.isArray(v.outcomes) || !v.outcomes.every((o) => typeof o === "boolean")) return null;
  const returns = unpackFloats(v.returns);
  if (!returns || returns.length === 0 || returns.length > v.episode) return null;
  if (unpackFloats(v.averages)?.length !== returns.length) return null;
  if (unpackFloats(v.q)?.length !== new Environment(maze).states * ACTIONS) return null;
  return v as unknown as SavedTraining;
}

export interface SavedMaze {
  name: string;
  maze: string;
}

export const MAX_SAVED_MAZES = 6;

export function parseSavedMazes(v: unknown): SavedMaze[] | null {
  if (!Array.isArray(v)) return null;
  return v
    .filter((m): m is SavedMaze => isFields(m) && typeof m.name === "string" && decodeMaze(m.maze) !== null)
    .slice(0, MAX_SAVED_MAZES);
}
