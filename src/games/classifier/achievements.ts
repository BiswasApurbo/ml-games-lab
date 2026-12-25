import type { Achievement } from "@/lib/profile";
import { DIGITS_PER_LEVEL, DRAW_LEVELS, FOOL_LEVELS, type Snapshot } from "./engine";

const fooled = (s: Snapshot) => s.phase === "fooled" || s.phase === "foolOver";

export const ACHIEVEMENTS: Achievement<Snapshot>[] = [
  {
    id: "legible",
    title: "Legible",
    detail: "Draw five digits in a row that the network reads.",
    earned: (s) => s.phase === "drawResult" && s.streak >= 5,
  },
  {
    id: "calligrapher",
    title: "Calligrapher",
    detail: "Clear every level of Draw mode.",
    earned: (s) => s.phase === "drawOver" && s.drawn >= DRAW_LEVELS.length * DIGITS_PER_LEVEL,
  },
  { id: "first", title: "Sleight of hand", detail: "Fool the network once.", earned: fooled },
  {
    id: "thrifty",
    title: "Featherweight",
    detail: "Fool the network with half the ink budget or less.",
    earned: (s) => fooled(s) && s.cost <= FOOL_LEVELS[s.level].budget / 2,
  },
  {
    id: "unaided",
    title: "Own instinct",
    detail: "Beat attack level 4 or higher without the hint.",
    earned: (s) => fooled(s) && s.level >= 3 && !s.hintUsed,
  },
  { id: "all", title: "Master forger", detail: "Beat every attack.", earned: (s) => s.phase === "foolOver" },
];
