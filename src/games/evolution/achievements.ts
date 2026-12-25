import type { Achievement } from "@/lib/profile";
import type { Snapshot } from "./engine";

const won = (s: Snapshot, id?: string) => s.phase === "won" && (id === undefined || s.mission?.id === id);

export const ACHIEVEMENTS: Achievement<Snapshot>[] = [
  { id: "first", title: "Natural selection", detail: "Complete any mission.", earned: (s) => won(s) },
  { id: "hunted", title: "Survivors", detail: "Complete Hunted.", earned: (s) => won(s, "hunted") },
  { id: "lean", title: "Lean machine", detail: "Complete Lean Times.", earned: (s) => won(s, "lean") },
  {
    id: "early",
    title: "Fast learners",
    detail: "Win with at least five generations to spare.",
    earned: (s) => won(s) && s.mission!.limit - s.generation >= 5,
  },
  {
    id: "wild",
    title: "Hands off",
    detail: "Complete a mission without dropping any food.",
    earned: (s) => won(s) && s.dropsUsed === 0,
  },
  {
    id: "duel",
    title: "Still got it",
    detail: "Beat your champion in a duel.",
    earned: (s) => s.phase === "duelOver" && s.duel !== null && s.duel.player.food > s.duel.rival.food,
  },
];
