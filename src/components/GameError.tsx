"use client";

import { useState, type CSSProperties } from "react";
import type { GameInfo } from "@/lib/games";

const button = "min-h-11 rounded-md border px-4 text-sm";

/**
 * Shown when a game stops working. The other games are not affected. It loads with
 * every game page, so it imports nothing it does not need.
 */
export function GameError({ game, data, retry }: { game: GameInfo; data: string; retry: () => void }) {
  const [erased, setErased] = useState(false);
  const erase = async () => {
    if (!window.confirm("Erase this game's scores, saves, and achievements? This cannot be undone.")) return;
    const { eraseData } = await import("@/lib/storage");
    eraseData(data);
    setErased(true);
  };
  return (
    <main style={{ "--accent": game.accent } as CSSProperties} className="mx-auto max-w-xl px-4 py-16">
      <h1 className="text-3xl font-bold tracking-tight">{game.title} stopped working</h1>
      <p className="mt-3 text-muted">
        Something went wrong inside the game. Restarting usually fixes it, and your scores are safe.
      </p>
      <div className="mt-6 flex flex-wrap items-center gap-6">
        <button
          type="button"
          onClick={retry}
          className={`${button} border-transparent bg-[var(--accent)] font-semibold text-bg`}
        >
          Restart the game
        </button>
        {/* A full page load, so nothing from the failed game is kept. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" className="text-sm text-muted underline underline-offset-4 hover:text-ink">
          Choose another game
        </a>
      </div>
      <p className="mb-3 mt-10 text-sm text-muted">
        If it keeps happening, erasing this game&apos;s saved data may help.
      </p>
      <button type="button" onClick={erase} className={`${button} border-edge bg-raised hover:border-ink`}>
        Erase this game&apos;s data
      </button>
      <span role="status" className="ml-3 text-sm text-muted">
        {erased && "Erased."}
      </span>
    </main>
  );
}
