import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import type { GameInfo } from "@/lib/games";
import { Button } from "./ui";

/** Frame shared by every game page: header, game, and the "How it works" notes. */
export function GameShell({ game, children, notes }: { game: GameInfo; children: ReactNode; notes: ReactNode }) {
  return (
    <div style={{ "--accent": game.accent } as CSSProperties}>
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 px-4 text-sm">
          <Link
            href="/"
            className="inline-flex min-h-12 items-center text-muted underline-offset-4 hover:text-ink hover:underline"
          >
            ML Games Lab
          </Link>
          <span aria-hidden className="text-edge">
            /
          </span>
          <h1 className="font-semibold">{game.title}</h1>
          <a
            href="#how-it-works"
            className="ml-auto inline-flex min-h-12 items-center text-muted underline-offset-4 hover:text-ink hover:underline"
          >
            How it works
          </a>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-5">{children}</main>
      <section id="how-it-works" className="border-t border-line">
        <div className="mx-auto max-w-3xl px-4 py-12">
          <h2 className="text-2xl font-semibold tracking-tight">How it works</h2>
          <div className="mt-5 space-y-4 leading-relaxed text-muted [&_h3]:mt-8 [&_h3]:text-lg [&_h3]:font-semibold [&_h3]:text-ink [&_code]:font-mono [&_code]:text-sm [&_code]:text-ink [&_strong]:text-ink [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5">
            {notes}
          </div>
        </div>
      </section>
    </div>
  );
}

/** Title screen: one button to start, other ways to play, and how to play. */
export function TitleScreen(props: {
  game: GameInfo;
  play: { label: string; onClick: () => void };
  /** Further buttons beside Play, such as continuing a saved run. */
  extra?: ReactNode;
  steps: ReactNode[];
  children: ReactNode;
}) {
  return (
    <div className="mx-auto max-w-4xl py-6 sm:py-10">
      <p className="text-4xl font-bold tracking-tight text-balance sm:text-6xl">{props.game.title}</p>
      <p className="mt-4 max-w-2xl text-lg text-muted">{props.game.pitch}</p>
      <div className="mt-7 flex flex-wrap gap-3">
        <Button variant="primary" className="px-6 text-base" onClick={props.play.onClick}>
          {props.play.label}
        </Button>
        {props.extra}
      </div>
      <div className="mt-10">{props.children}</div>
      <h2 className="mt-10 text-sm font-semibold">How to play</h2>
      <ol className="mt-3 grid gap-4 sm:grid-cols-3">
        {props.steps.map((step, i) => (
          <li key={i} className="border-t-2 border-[var(--accent)] pt-3 text-sm leading-relaxed">
            <span className="mr-2 font-mono text-muted">{i + 1}</span>
            {step}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** One selectable mission or level on a title screen. */
export function StartCard(props: { title: string; detail: string; best?: number; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      className="flex min-h-24 flex-col items-start rounded-lg border border-edge bg-panel p-4 text-left transition-colors hover:border-[var(--accent)] hover:bg-raised"
    >
      <span className="font-semibold">{props.title}</span>
      <span className="mt-1 text-sm text-muted">{props.detail}</span>
      {props.best !== undefined && props.best > 0 && (
        <span className="mt-auto pt-2 font-mono text-xs tabular-nums">Best {props.best}</span>
      )}
    </button>
  );
}
