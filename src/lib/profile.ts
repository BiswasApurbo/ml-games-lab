"use client";

import { useCallback, useEffect, useRef } from "react";
import { playSound } from "./sound";
import { load, save, useStored } from "./storage";
import { isFields, isNumber } from "./validate";

export interface Result {
  at: number;
  title: string;
  score: number | null;
}

/** What one game remembers about the player, apart from best scores. */
export interface Profile {
  /** Achievement id to the time it was earned. */
  earned: Record<string, number>;
  /** Newest first. */
  results: Result[];
  /** Tutorials finished or skipped. */
  coached: string[];
}

export interface Achievement<Snapshot> {
  id: string;
  title: string;
  detail: string;
  /** Decides from the game's actual state. */
  earned: (snap: Snapshot) => boolean;
}

const EMPTY: Profile = { earned: {}, results: [], coached: [] };
const MAX_RESULTS = 10;

/** Keeps whatever is valid and drops the rest. */
export function parseProfile(data: unknown): Profile | null {
  if (!isFields(data)) return null;
  const earned = isFields(data.earned) ? Object.entries(data.earned).filter(([, at]) => isNumber(at)) : [];
  const results = Array.isArray(data.results) ? data.results : [];
  return {
    earned: Object.fromEntries(earned) as Record<string, number>,
    results: results
      .filter(
        (r): r is Result =>
          isFields(r) &&
          typeof r.title === "string" &&
          isNumber(r.at, 0, 8.64e15) &&
          (r.score === null || isNumber(r.score)),
      )
      .slice(0, MAX_RESULTS),
    coached: Array.isArray(data.coached) ? data.coached.filter((c) => typeof c === "string") : [],
  };
}

export function withAchievements(profile: Profile, ids: string[], at: number): Profile {
  const fresh = ids.filter((id) => !(id in profile.earned));
  if (fresh.length === 0) return profile;
  return { ...profile, earned: { ...profile.earned, ...Object.fromEntries(fresh.map((id) => [id, at])) } };
}

export const withResult = (profile: Profile, result: Result): Profile => ({
  ...profile,
  results: [result, ...profile.results].slice(0, MAX_RESULTS),
});

export const withCoached = (profile: Profile, id: string): Profile =>
  profile.coached.includes(id) ? profile : { ...profile, coached: [...profile.coached, id] };

export function useProfile(game: string) {
  const key = `${game}:profile`;
  const profile = useStored(key, parseProfile) ?? EMPTY;
  const update = useCallback(
    (change: (profile: Profile) => Profile) => {
      const before = load(key, parseProfile) ?? EMPTY;
      const after = change(before);
      if (after !== before) save(key, after);
    },
    [key],
  );
  return [profile, update] as const;
}

/** Awards achievements as soon as the game's state meets them. */
export function useAchievements<S>(game: string, list: Achievement<S>[], snap: S) {
  const [, update] = useProfile(game);
  useEffect(() => {
    const ids = list.filter((a) => a.earned(snap)).map((a) => a.id);
    if (ids.length > 0) update((p) => withAchievements(p, ids, Date.now()));
  }, [list, snap, update]);
}

export interface RunEnd {
  /** Identifies the run, so returning to its result screen does not count twice. */
  run: number;
  title: string;
  score: number | null;
  won: boolean;
}

/** Records a run in the history, once, when it ends. Pass null while playing. */
export function useRunEnd(game: string, end: RunEnd | null) {
  const [, update] = useProfile(game);
  const recorded = useRef<number>(null);
  useEffect(() => {
    if (!end || recorded.current === end.run) return;
    recorded.current = end.run;
    playSound(end.won ? "win" : "lose");
    update((p) => withResult(p, { at: Date.now(), title: end.title, score: end.score }));
  });
}
