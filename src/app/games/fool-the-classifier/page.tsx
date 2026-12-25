import type { Metadata } from "next";
import { GameShell } from "@/components/GameShell";
import { GAMES } from "@/lib/games";

const game = GAMES.classifier;

export const metadata: Metadata = {
  title: game.title,
  description: game.pitch,
};

export default function ClassifierPage() {
  return (
    <GameShell game={game} notes={<p>These notes arrive with the game.</p>}>
      <p className="py-20 text-center text-muted">{game.title} is not playable yet. It arrives in a later commit.</p>
    </GameShell>
  );
}
