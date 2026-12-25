import Link from "next/link";
import type { CSSProperties } from "react";
import { EraseData } from "@/components/Play";
import { GAMES } from "@/lib/games";

export default function Home() {
  return (
    <main className="mx-auto max-w-5xl px-4 py-14 sm:py-24">
      <h1 className="text-5xl font-bold tracking-tight sm:text-7xl">ML Games Lab</h1>
      <p className="mt-5 max-w-2xl text-lg leading-relaxed text-muted">
        Three games you win by understanding how a learning algorithm behaves. Every algorithm runs live in your
        browser, and every number on screen is computed from what is actually happening.
      </p>
      <ul className="mt-14 border-b border-line">
        {Object.values(GAMES).map((game) => (
          <li key={game.slug} className="border-t border-line" style={{ "--accent": game.accent } as CSSProperties}>
            <Link
              href={`/games/${game.slug}`}
              className="group grid gap-x-8 gap-y-2 py-7 sm:grid-cols-[16rem_1fr_auto] sm:items-baseline"
            >
              <span className="text-2xl font-semibold tracking-tight text-[var(--accent)]">{game.title}</span>
              <span>
                <span className="block leading-relaxed">{game.pitch}</span>
                <span className="mt-2 block text-sm text-muted">{game.algorithm}</span>
              </span>
              <span className="font-semibold underline-offset-4 group-hover:underline">Play</span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-8 text-sm text-muted">
        Written in TypeScript without any machine-learning library. Works with mouse, keyboard, and touch. Scores and
        saved games stay in this browser and are never sent anywhere.
      </p>
      <div className="mt-6">
        <EraseData label="Erase all saved data" />
      </div>
    </main>
  );
}
