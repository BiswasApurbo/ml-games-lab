import { GAMES } from "@/lib/games";
import { OG_SIZE, ogImage } from "@/lib/og";

export const alt = "RL Rescue, a game from ML Games Lab";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return ogImage(GAMES.rl.title, GAMES.rl.pitch, ["#6cb6ff"]);
}
