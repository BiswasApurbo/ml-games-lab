"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * Everything the site remembers lives in this browser's localStorage under one
 * prefix. Saved data may be old, edited, or cut short, and storage may be full or
 * blocked, so every read is validated and every write may fail without harm.
 */
const PREFIX = "ml-games-lab:";
const VERSION = 1;

const listeners = new Set<() => void>();
/** Stands in for localStorage when it is blocked, until the page closes. */
const memory = new Map<string, string>();
/** Parsed values by key, so repeated reads return the same object. */
const cache = new Map<string, { raw: string | null; value: unknown }>();

function readRaw(key: string): string | null {
  try {
    return window.localStorage.getItem(PREFIX + key) ?? memory.get(key) ?? null;
  } catch {
    return memory.get(key) ?? null;
  }
}

function writeRaw(key: string, raw: string) {
  try {
    window.localStorage.setItem(PREFIX + key, raw);
    memory.delete(key);
  } catch {
    memory.set(key, raw);
  }
  listeners.forEach((notify) => notify());
}

/** Reads a saved value. `parse` must check it and return null if it is unusable. */
export function load<T>(key: string, parse: (data: unknown) => T | null): T | null {
  const raw = readRaw(key);
  const hit = cache.get(key);
  if (hit && hit.raw === raw) return hit.value as T | null;
  let value: T | null = null;
  if (raw !== null) {
    try {
      const envelope = JSON.parse(raw);
      if (envelope?.v === VERSION) value = parse(envelope.data);
    } catch {
      value = null; // not JSON, or not the shape `parse` expects
    }
  }
  cache.set(key, { raw, value });
  return value;
}

export const save = (key: string, data: unknown) => writeRaw(key, JSON.stringify({ v: VERSION, data }));

export function remove(key: string) {
  memory.delete(key);
  try {
    window.localStorage.removeItem(PREFIX + key);
  } catch {
    // Blocked storage has nothing to remove.
  }
  listeners.forEach((notify) => notify());
}

/** Erases one game's data, or everything this site has saved. */
export function eraseData(game?: string) {
  const belongs = (key: string) => game === undefined || key.startsWith(`${game}:`);
  for (const key of [...memory.keys()]) if (belongs(key)) memory.delete(key);
  try {
    for (const full of Object.keys(window.localStorage)) {
      if (full.startsWith(PREFIX) && belongs(full.slice(PREFIX.length))) window.localStorage.removeItem(full);
    }
  } catch {
    // Blocked storage has nothing to erase.
  }
  listeners.forEach((notify) => notify());
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  window.addEventListener("storage", notify); // changes made in other tabs
  return () => {
    listeners.delete(notify);
    window.removeEventListener("storage", notify);
  };
}

/** A saved value that updates when it changes. Null on the server and when unusable. */
export function useStored<T>(key: string, parse: (data: unknown) => T | null): T | null {
  return useSyncExternalStore(
    subscribe,
    () => load(key, parse),
    () => null,
  );
}

/** Best scores are bare numbers, the format used since the first version. */
function readScore(key: string): number {
  const value = Number(readRaw(key));
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/** A best score. `submit` only ever raises it. */
export function useBestScore(name: string): [number, (score: number) => void] {
  const best = useSyncExternalStore(
    subscribe,
    () => readScore(name),
    () => 0,
  );
  const submit = useCallback(
    (score: number) => {
      if (Number.isFinite(score) && score > readScore(name)) writeRaw(name, String(score));
    },
    [name],
  );
  return [best, submit];
}
