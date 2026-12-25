"use client";

import { GameError } from "@/components/GameError";
import { GAMES } from "@/lib/games";

export default function Failed({ retry }: { retry: () => void }) {
  return <GameError game={GAMES.classifier} data="classifier" retry={retry} />;
}
