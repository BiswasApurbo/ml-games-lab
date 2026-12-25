import { GAMES } from "@/lib/games";
import { OG_SIZE, ogImage } from "@/lib/og";

export const alt = "Evolution Arena, a game from ML Games Lab";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return ogImage(GAMES.evolution.title, GAMES.evolution.pitch, ["#7bd88f"]);
}
