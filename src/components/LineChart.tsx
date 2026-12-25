"use client";

import { memo, useCallback, useState } from "react";

export interface Series {
  label: string;
  color: string;
  values: readonly number[];
}

const H = 180;
const PAD = { left: 40, right: 10, top: 10, bottom: 24 };

/** Tracks an element's width, so chart text keeps its size at any width. */
function useWidth(initial: number) {
  const [width, setWidth] = useState(initial);
  const ref = useCallback((node: Element | null) => {
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(200, Math.round(entry.contentRect.width))));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/** A round step giving roughly `count` ticks across `span`. */
export function niceStep(span: number, count: number): number {
  if (!(span > 0)) return 1;
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const unit = [1, 2, 5, 10].find((u) => u * mag >= raw) ?? 10;
  return unit * mag;
}

const show = (v: number) => (Math.abs(v) >= 100 ? v.toFixed(0) : Number(v.toFixed(2)).toString());

/**
 * SVG line chart. All series share one y-axis and start at x = `firstX`. Long
 * histories are drawn by sampling evenly spaced points, always keeping the last.
 */
export const LineChart = memo(function LineChart({
  series,
  xLabel,
  firstX = 1,
  goal,
  empty,
}: {
  series: Series[];
  xLabel: string;
  firstX?: number;
  goal?: { value: number; label: string };
  empty: string;
}) {
  const [ref, W] = useWidth(340);
  const [hover, setHover] = useState<number | null>(null);
  const n = Math.max(...series.map((s) => s.values.length));

  if (n === 0) {
    return (
      <p className="flex h-44 items-center justify-center rounded-md border border-dashed border-line px-6 text-center text-sm text-muted">
        {empty}
      </p>
    );
  }

  let min = Math.min(0, goal?.value ?? 0);
  let max = Math.max(0, goal?.value ?? 0);
  for (const s of series)
    for (const v of s.values) {
      if (v < min) min = v;
      if (v > max) max = v;
    }
  const step = niceStep(max - min, 4);
  const lo = Math.floor(min / step) * step;
  const hi = Math.max(lo + step, Math.ceil(max / step) * step);
  const ticks = Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, i) => lo + i * step);

  const x = (i: number) => PAD.left + (n === 1 ? 0.5 : i / (n - 1)) * (W - PAD.left - PAD.right);
  const y = (v: number) => H - PAD.bottom - ((v - lo) / (hi - lo)) * (H - PAD.top - PAD.bottom);

  const stride = Math.max(1, Math.ceil(n / 300));
  const path = (values: readonly number[]) => {
    let d = "";
    for (let i = 0; i < values.length; i += stride)
      d += `${d ? "L" : "M"}${x(i).toFixed(1)} ${y(values[i]).toFixed(1)}`;
    const last = values.length - 1;
    if (last % stride !== 0) d += `L${x(last).toFixed(1)} ${y(values[last]).toFixed(1)}`;
    return d;
  };

  const at = hover === null ? n - 1 : Math.min(hover, n - 1);
  const pick = (clientX: number, box: DOMRect) => {
    const px = ((clientX - box.left) / box.width) * W;
    const t = (px - PAD.left) / (W - PAD.left - PAD.right);
    setHover(Math.max(0, Math.min(n - 1, Math.round(t * (n - 1)))));
  };

  return (
    <figure ref={ref}>
      <figcaption className="mb-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        <span className="font-mono tabular-nums">
          {xLabel} {at + firstX}
        </span>
        {series.map((s) => (
          <span key={s.label} className="flex items-center gap-1.5">
            <span aria-hidden className="h-0.5 w-3" style={{ background: s.color }} />
            {s.label}
            <span className="font-mono tabular-nums text-ink">{at < s.values.length ? show(s.values[at]) : "–"}</span>
          </span>
        ))}
      </figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        height={H}
        className="block w-full"
        role="img"
        aria-label={`${series
          .map((s) => `${s.label}: ${s.values.length ? show(s.values[s.values.length - 1]) : "none"}`)
          .join(", ")} at ${xLabel.toLowerCase()} ${n - 1 + firstX}`}
        onPointerMove={(e) => pick(e.clientX, e.currentTarget.getBoundingClientRect())}
        onPointerDown={(e) => pick(e.clientX, e.currentTarget.getBoundingClientRect())}
        onPointerLeave={() => setHover(null)}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke="var(--color-line)" />
            <text x={PAD.left - 6} y={y(t) + 3.5} textAnchor="end" fontSize="10" fill="var(--color-muted)">
              {show(t)}
            </text>
          </g>
        ))}
        <text x={x(0)} y={H - 7} fontSize="10" fill="var(--color-muted)">
          {firstX}
        </text>
        {n > 1 && (
          <text x={W - PAD.right} y={H - 7} fontSize="10" textAnchor="end" fill="var(--color-muted)">
            {n - 1 + firstX}
          </text>
        )}
        {goal && (
          <g>
            <line
              x1={PAD.left}
              x2={W - PAD.right}
              y1={y(goal.value)}
              y2={y(goal.value)}
              stroke="var(--color-ink)"
              strokeDasharray="4 4"
            />
            <text x={PAD.left + 4} y={y(goal.value) - 4} fontSize="10" fill="var(--color-ink)">
              {goal.label}
            </text>
          </g>
        )}
        {hover !== null && <line x1={x(at)} x2={x(at)} y1={PAD.top} y2={H - PAD.bottom} stroke="var(--color-edge)" />}
        {series.map((s) => (
          <g key={s.label}>
            <path d={path(s.values)} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" />
            {at < s.values.length && (
              <circle
                cx={x(at)}
                cy={y(s.values[at])}
                r="4"
                fill={s.color}
                stroke="var(--color-panel)"
                strokeWidth="2"
              />
            )}
          </g>
        ))}
      </svg>
    </figure>
  );
});
