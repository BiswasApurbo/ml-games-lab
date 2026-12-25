import { GAMES } from "@/lib/games";
import { OG_SIZE, ogImage } from "@/lib/og";

export const alt = "Fool the Classifier, a game from ML Games Lab";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return ogImage(GAMES.classifier.title, GAMES.classifier.pitch, ["#ffb454"]);
}
