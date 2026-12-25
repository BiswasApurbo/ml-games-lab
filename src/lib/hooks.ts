"use client";

import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";

/**
 * Runs `onFrame` once per animation frame while `active`. `dt` is seconds since
 * the last frame, capped so a background tab does not return with a huge jump.
 */
export function useFrameLoop(onFrame: (dt: number) => void, active = true) {
  const latest = useRef(onFrame);
  useEffect(() => {
    latest.current = onFrame;
  });
  useEffect(() => {
    if (!active) return;
    let id = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
      last = now;
      latest.current(dt);
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [active]);
}

/**
 * Prepares a canvas for drawing in logical `width` x `height` units at the
 * device's real pixel density. Returns null while the canvas is not laid out.
 */
export function beginCanvas(canvas: HTMLCanvasElement | null, width: number, height: number) {
  const ctx = canvas?.getContext("2d");
  if (!canvas || !ctx || canvas.clientWidth === 0) return null;
  const scale = (canvas.clientWidth / width) * Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.round(width * scale);
  const h = Math.round(height * scale);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, width, height);
  return ctx;
}

/** Converts a pointer event to the canvas's logical units. */
export function pointerPosition(
  e: { clientX: number; clientY: number; currentTarget: Element },
  width: number,
  height: number,
) {
  const box = e.currentTarget.getBoundingClientRect();
  return {
    x: ((e.clientX - box.left) / box.width) * width,
    y: ((e.clientY - box.top) / box.height) * height,
  };
}

const listeners = new Set<() => void>();

function readNumber(key: string): number {
  try {
    const value = Number(window.localStorage.getItem(key));
    return Number.isFinite(value) ? value : 0;
  } catch {
    return 0; // storage can be blocked; the games work without it
  }
}

/** A best score kept in this browser's localStorage. `submit` only raises it. */
export function useBestScore(name: string): [number, (score: number) => void] {
  const key = `ml-games-lab:${name}`;
  const best = useSyncExternalStore(
    (notify) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    () => readNumber(key),
    () => 0,
  );
  const submit = useCallback(
    (score: number) => {
      if (!Number.isFinite(score) || score <= readNumber(key)) return;
      try {
        window.localStorage.setItem(key, String(score));
      } catch {
        return;
      }
      listeners.forEach((notify) => notify());
    },
    [key],
  );
  return [best, submit];
}
