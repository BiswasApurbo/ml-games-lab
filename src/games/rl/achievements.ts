import type { Achievement } from "@/lib/profile";
import type { Snapshot } from "./engine";

const rescued = (s: Snapshot) => s.phase === "result" && s.result?.outcome === "goal";

export const ACHIEVEMENTS: Achievement<Snapshot>[] = [
  {
    id: "first",
    title: "First rescue",
    detail: "Reach a survivor in any mission.",
    earned: (s) => rescued(s) && s.mission !== null,
  },
  {
    id: "hard",
    title: "The long way round",
    detail: "Complete the hard mission.",
    earned: (s) => rescued(s) && s.mission?.id === "hard",
  },
  {
    id: "quick",
    title: "Quick study",
    detail: "Complete a mission using half its training episodes or fewer.",
    earned: (s) => rescued(s) && s.mission !== null && s.episode <= s.mission.episodes / 2,
  },
  {
    id: "supplies",
    title: "Nothing left behind",
    detail: "Collect every supply in a mission and still reach the survivor.",
    earned: (s) =>
      rescued(s) && s.mission !== null && s.result!.rewards > 0 && s.result!.collected === s.result!.rewards,
  },
  {
    id: "shortest",
    title: "No wrong turns",
    detail: "Complete a mission by the shortest safe route.",
    earned: (s) => rescued(s) && s.mission !== null && s.result!.steps === s.shortest,
  },
  {
    id: "architect",
    title: "Architect",
    detail: "Rescue a survivor from a maze of your own.",
    earned: (s) => rescued(s) && s.mission === null,
  },
];
