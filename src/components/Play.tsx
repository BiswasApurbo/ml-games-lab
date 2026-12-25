"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useProfile, withCoached, type Achievement } from "@/lib/profile";
import { changeSettings, useSettings } from "@/lib/settings";
import { playSound } from "@/lib/sound";
import { eraseData } from "@/lib/storage";
import { Button, Panel, Toggle } from "./ui";

/* Pieces of the play experience that all three games share. */

export interface CoachStep {
  text: string;
  /** True once the player has done it. The next step then appears. */
  done: boolean;
}

/** First-time tips, one at a time, that move on when the player does the thing. */
export function Coach({ game, id, steps }: { game: string; id: string; steps: CoachStep[] }) {
  const [profile, update] = useProfile(game);
  const [index, setIndex] = useState(0);
  const finished = index >= steps.length;
  if (!finished && steps[index].done) setIndex(index + 1);
  const seen = profile.coached.includes(id);
  useEffect(() => {
    if (finished && !seen) update((p) => withCoached(p, id));
  }, [finished, seen, id, update]);
  if (seen || finished) return null;
  return (
    // A fixed minimum height keeps the canvas below from moving mid-stroke.
    <div className="flex min-h-20 items-center gap-3 rounded-lg border border-[var(--accent)] bg-raised py-1.5 pl-4 pr-1.5 sm:min-h-14">
      <p role="status" className="flex-1 text-sm leading-snug">
        <span className="mr-2 font-mono text-xs text-muted">
          {index + 1}/{steps.length}
        </span>
        {steps[index].text}
      </p>
      <Button variant="quiet" onClick={() => update((p) => withCoached(p, id))}>
        Skip tips
      </Button>
    </div>
  );
}

/** Tells screen readers about changes, at most once every few seconds. */
export function LiveText({ text }: { text: string }) {
  const [shown, setShown] = useState("");
  const last = useRef(0);
  useEffect(() => {
    const wait = Math.max(300, last.current + 4000 - Date.now());
    const id = setTimeout(() => {
      last.current = Date.now();
      setShown(text);
    }, wait);
    return () => clearTimeout(id);
  }, [text]);
  return (
    <p aria-live="polite" className="sr-only">
      {shown}
    </p>
  );
}

/** Label over a canvas, such as "Paused". */
export function Badge({ children }: { children: ReactNode }) {
  return (
    <p className="pointer-events-none absolute left-3 top-3 rounded-md bg-raised px-3 py-1.5 text-sm font-semibold">
      {children}
    </p>
  );
}

/** Copies text, or shows it for copying by hand if the browser refuses. */
export function CopyButton({ label, text }: { label: string; text: () => string }) {
  const [state, setState] = useState<"idle" | "copied" | { manual: string }>("idle");
  useEffect(() => {
    if (state !== "copied") return;
    const id = setTimeout(() => setState("idle"), 2000);
    return () => clearTimeout(id);
  }, [state]);
  if (typeof state === "object") {
    return (
      <input
        aria-label={`${label}: copy this text`}
        readOnly
        autoFocus
        value={state.manual}
        onFocus={(e) => e.target.select()}
        className="min-h-11 w-full rounded-md border border-edge bg-bg px-3 text-sm"
      />
    );
  }
  return (
    <Button
      onClick={async () => {
        const value = text();
        try {
          await navigator.clipboard.writeText(value);
          setState("copied");
        } catch {
          setState({ manual: value });
        }
      }}
    >
      <span aria-live="polite">{state === "copied" ? "Copied" : label}</span>
    </Button>
  );
}

/** Asks once more before erasing, since it cannot be undone. */
export function EraseData({ game, label }: { game?: string; label: string }) {
  const [state, setState] = useState<"idle" | "asking" | "done">("idle");
  if (state === "asking") {
    return (
      <div role="group" aria-label={label} className="flex flex-wrap items-center gap-2">
        <p className="w-full text-sm">Erase scores, saves, and achievements? This cannot be undone.</p>
        <Button
          autoFocus
          onClick={() => {
            eraseData(game);
            setState("done");
          }}
        >
          Erase
        </Button>
        <Button variant="quiet" onClick={() => setState("idle")}>
          Keep them
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button onClick={() => setState("asking")}>{label}</Button>
      <span role="status" className="text-sm text-muted">
        {state === "done" && "Erased."}
      </span>
    </div>
  );
}

const day = (at: number) => new Date(at).toLocaleDateString(undefined, { month: "short", day: "numeric" });

/** Achievements, recent results, and settings, shown under every game. */
export function Progress<S>(props: {
  game: string;
  achievements: Achievement<S>[];
  shortcuts: [key: string, action: string][];
}) {
  const [profile] = useProfile(props.game);
  const settings = useSettings();
  const count = props.achievements.filter((a) => a.id in profile.earned).length;
  return (
    <div className="mt-8 grid gap-5 lg:grid-cols-3">
      <Panel title={`Achievements: ${count} of ${props.achievements.length}`}>
        <ul className="space-y-3">
          {props.achievements.map((a) => {
            const earned = a.id in profile.earned;
            return (
              <li key={a.id} className="flex gap-3 text-sm">
                <span
                  aria-hidden
                  className={`flex size-5 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${
                    earned ? "border-transparent bg-[var(--accent)] text-bg" : "border-edge"
                  }`}
                >
                  {earned && "✓"}
                </span>
                <span>
                  <span className="font-semibold">{a.title}</span>
                  <span className="sr-only">{earned ? " (earned)" : " (not earned yet)"}</span>
                  <span className="block text-muted">{a.detail}</span>
                </span>
              </li>
            );
          })}
        </ul>
      </Panel>
      <Panel title="Recent results">
        {profile.results.length === 0 ? (
          <p className="text-sm text-muted">Your last ten finished runs will be listed here.</p>
        ) : (
          <ol className="space-y-2 text-sm">
            {profile.results.map((r, i) => (
              <li key={`${r.at}-${i}`} className="flex items-baseline gap-3">
                <span className="w-14 shrink-0 text-muted">{day(r.at)}</span>
                <span className="flex-1">{r.title}</span>
                {r.score !== null && <span className="font-mono tabular-nums">{r.score}</span>}
              </li>
            ))}
          </ol>
        )}
      </Panel>
      <Panel title="Settings">
        <Toggle
          label="Sound effects"
          checked={settings.sound}
          onChange={(sound) => {
            changeSettings({ sound });
            playSound("tap");
          }}
        />
        <Toggle
          label="Keyboard shortcuts"
          checked={settings.shortcuts}
          onChange={(shortcuts) => changeSettings({ shortcuts })}
        />
        <dl className={`mb-4 mt-1 grid grid-cols-2 gap-y-1.5 text-sm ${settings.shortcuts ? "" : "opacity-45"}`}>
          {props.shortcuts.map(([key, action]) => (
            <div key={key} className="flex items-baseline gap-2">
              <dt>
                <kbd className="rounded border border-edge px-1.5 font-mono text-xs">{key}</kbd>
              </dt>
              <dd className="text-muted">{action}</dd>
            </div>
          ))}
        </dl>
        <EraseData game={props.game} label="Erase this game's data" />
      </Panel>
    </div>
  );
}
