"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { QUALITY, QualityGovernor } from "./quality";

/**
 * A canvas drawn in logical `width` x `height` units at the device's pixel
 * density. It watches its own size, so drawing never has to measure the page.
 */
export class Surface {
  /** Upper limit on canvas pixels per CSS pixel. Lowered on slow devices. */
  private maxPixelRatio: number = QUALITY[0].maxPixelRatio;
  private onResize: (() => void) | null = null;
  private node: HTMLCanvasElement | null = null;
  private cssWidth = 0;

  constructor(
    readonly width: number,
    readonly height: number,
  ) {}

  /** Pass as the canvas's `ref`. */
  attach = (node: HTMLCanvasElement | null) => {
    if (!node) return;
    this.node = node;
    this.cssWidth = node.clientWidth;
    const observer = new ResizeObserver(([entry]) => {
      this.cssWidth = entry.contentRect.width;
      this.onResize?.();
    });
    observer.observe(node);
    return () => {
      observer.disconnect();
      this.node = null;
    };
  };

  setMaxPixelRatio(ratio: number) {
    this.maxPixelRatio = ratio;
  }

  /** Calls `redraw` after the canvas changes size. Returns a cleanup function. */
  whenResized(redraw: () => void) {
    this.onResize = redraw;
    return () => {
      if (this.onResize === redraw) this.onResize = null;
    };
  }

  /** Clears the canvas and returns its context, or null if it is not visible. */
  begin(): CanvasRenderingContext2D | null {
    const canvas = this.node;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || this.cssWidth === 0) return null;
    const ratio = Math.min(window.devicePixelRatio || 1, this.maxPixelRatio);
    const w = Math.max(1, Math.round(this.cssWidth * ratio));
    const h = Math.max(1, Math.round((w * this.height) / this.width));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ctx.setTransform(w / this.width, 0, 0, h / this.height, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);
    return ctx;
  }
}

export function useSurface(width: number, height: number): Surface {
  return useState(() => new Surface(width, height))[0];
}

/**
 * Animates while `active`: `advance` moves the game on by `dt` seconds, then
 * `draw` runs. While inactive there is no loop at all. The canvas is redrawn only
 * after React commits a change or the canvas is resized.
 */
export function useAnimation(options: {
  active: boolean;
  surfaces: Surface[];
  advance?: (dt: number) => void;
  draw: (quality: { effects: boolean }) => void;
}) {
  const [failure, setFailure] = useState<{ error: unknown } | null>(null);
  // Errors in a frame callback bypass React, so hand them to the error boundary.
  if (failure) throw failure.error;

  const latest = useRef(options);
  const governor = useRef<QualityGovernor>(null);
  const { active, surfaces } = options;

  useEffect(() => {
    latest.current = options;
  });

  useEffect(() => {
    if (!active) return;
    const quality = (governor.current ??= new QualityGovernor());
    let id = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const ms = Math.max(0, now - last);
      last = now;
      const { advance, draw, surfaces } = latest.current;
      if (quality.sample(ms)) {
        for (const s of surfaces) s.setMaxPixelRatio(QUALITY[quality.level].maxPixelRatio);
      }
      try {
        // Capped, so a tab that was in the background does not jump ahead.
        advance?.(Math.min(0.1, ms / 1000));
        draw({ effects: QUALITY[quality.level].effects });
      } catch (error) {
        setFailure({ error });
        return;
      }
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [active]);

  useEffect(() => {
    if (active) return;
    let id = 0;
    const redraw = () => {
      cancelAnimationFrame(id);
      id = requestAnimationFrame(() => {
        try {
          latest.current.draw({ effects: false });
        } catch (error) {
          setFailure({ error });
        }
      });
    };
    redraw();
    const cleanups = surfaces.map((s) => s.whenResized(redraw));
    return () => {
      cancelAnimationFrame(id);
      cleanups.forEach((cleanup) => cleanup());
    };
  });
}

/** Calls `onHide` when the player switches to another tab or app. */
export function useAutoPause(onHide: () => void) {
  const latest = useRef(onHide);
  useEffect(() => {
    latest.current = onHide;
  });
  useEffect(() => {
    const check = () => {
      if (document.hidden) latest.current();
    };
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, []);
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
