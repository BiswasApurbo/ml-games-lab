import Link from "next/link";
import type { CSSProperties } from "react";
import type { GameInfo } from "@/lib/games";
import { EraseData } from "./Play";
import { Button } from "./ui";

/** Shown when a game stops working. The other games are not affected. */
export function GameError({ game, data, retry }: { game: GameInfo; data: string; retry: () => void }) {
  return (
    <main style={{ "--accent": game.accent } as CSSProperties} className="mx-auto max-w-xl px-4 py-16">
      <h1 className="text-3xl font-bold tracking-tight">{game.title} stopped working</h1>
      <p className="mt-3 text-muted">
        Something went wrong inside the game. Restarting usually fixes it, and your scores are safe.
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Button variant="primary" onClick={retry}>
          Restart the game
        </Button>
        <Link
          href="/"
          className="inline-flex min-h-11 items-center px-4 text-sm text-muted underline underline-offset-4 hover:text-ink"
        >
          Choose another game
        </Link>
      </div>
      <p className="mb-3 mt-10 text-sm text-muted">
        If it keeps happening, erasing this game&apos;s saved data may help.
      </p>
      <EraseData game={data} label="Erase this game's data" />
    </main>
  );
}
