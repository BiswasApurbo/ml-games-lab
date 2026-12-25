"use client";

import { useEffect, useId, useRef, type ComponentProps, type ReactNode } from "react";

type ButtonProps = ComponentProps<"button"> & { variant?: "primary" | "default" | "quiet" };

export function Button({ variant = "default", className = "", type = "button", ...props }: ButtonProps) {
  const look = {
    primary: "border-transparent bg-[var(--accent)] font-semibold text-bg hover:brightness-110",
    default: "border-edge bg-raised text-ink hover:border-ink",
    quiet: "border-transparent text-muted hover:text-ink hover:bg-raised",
  }[variant];
  return (
    <button
      type={type}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-md border px-4 py-2 text-sm transition active:enabled:translate-y-px active:enabled:brightness-90 disabled:cursor-not-allowed disabled:opacity-45 ${look} ${className}`}
      {...props}
    />
  );
}

export function Panel({
  title,
  children,
  className = "",
}: {
  title?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-lg border border-line bg-panel p-4 ${className}`}>
      {title && <h2 className="mb-3 text-sm font-semibold">{title}</h2>}
      {children}
    </section>
  );
}

export function Slider(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format?: (v: number) => string;
  hint?: string;
  disabled?: boolean;
  onChange: (v: number) => void;
}) {
  const id = useId();
  const text = props.format ? props.format(props.value) : String(props.value);
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <label htmlFor={id}>{props.label}</label>
        <output htmlFor={id} className="font-mono text-xs tabular-nums">
          {text}
        </output>
      </div>
      <input
        id={id}
        type="range"
        min={props.min}
        max={props.max}
        step={props.step}
        value={props.value}
        disabled={props.disabled}
        aria-valuetext={text}
        aria-describedby={props.hint ? `${id}-hint` : undefined}
        onChange={(e) => props.onChange(Number(e.target.value))}
      />
      {props.hint && (
        <p id={`${id}-hint`} className="text-xs leading-snug text-muted">
          {props.hint}
        </p>
      )}
    </div>
  );
}

export function Toggle(props: { label: string; checked: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={props.checked}
      disabled={props.disabled}
      onClick={() => props.onChange(!props.checked)}
      className="flex min-h-11 w-full items-center justify-between gap-3 rounded-md text-left text-sm disabled:cursor-not-allowed disabled:opacity-45"
    >
      {props.label}
      <span
        aria-hidden
        className={`flex h-6 w-11 shrink-0 items-center rounded-full border p-0.5 transition-colors ${
          props.checked ? "justify-end border-transparent bg-[var(--accent)]" : "border-edge bg-raised"
        }`}
      >
        <span className={`size-4.5 rounded-full ${props.checked ? "bg-bg" : "bg-muted"}`} />
      </span>
    </button>
  );
}

export function Choice<T extends string | number>(props: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  disabled?: boolean;
}) {
  return (
    <div role="group" aria-label={props.label}>
      <p className="mb-1.5 text-sm">{props.label}</p>
      <div className="flex flex-wrap gap-1.5">
        {props.options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={o.value === props.value}
            disabled={props.disabled}
            onClick={() => props.onChange(o.value)}
            className={`min-h-11 min-w-11 flex-1 rounded-md border px-2.5 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
              o.value === props.value
                ? "border-[var(--accent)] bg-raised font-semibold text-ink"
                : "border-line text-muted hover:border-edge hover:text-ink"
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Stat({ label, value, note }: { label: string; value: ReactNode; note?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="font-mono leading-tight tabular-nums sm:text-lg">{value}</dd>
      {note && <dd className="text-xs leading-snug text-muted">{note}</dd>}
    </div>
  );
}

export function StatRow({ children }: { children: ReactNode }) {
  return <dl className="grid grid-cols-4 gap-x-3 sm:gap-x-6">{children}</dl>;
}

export function Meter({ label, value, text }: { label: string; value: number; text: string }) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return (
    <div>
      <div className="flex justify-between text-xs">
        <span className="text-muted">{label}</span>
        <span className="font-mono tabular-nums">{text}</span>
      </div>
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(pct)}
        aria-valuetext={text}
        className="mt-1 h-2 overflow-hidden rounded-sm bg-raised"
      >
        <div className="h-full bg-[var(--accent)]" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/** Result card shown over the stage. Focus moves here so keyboard play continues. */
export function ResultCard({ title, children, actions }: { title: string; children: ReactNode; actions: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => ref.current?.focus(), []);
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="group"
      aria-labelledby={id}
      className="rounded-lg border border-[var(--accent)] bg-panel p-5 outline-none"
    >
      <h2 id={id} className="text-xl font-semibold">
        {title}
      </h2>
      <div className="mt-2 space-y-2 text-sm text-muted">{children}</div>
      <div className="mt-4 flex flex-wrap gap-2">{actions}</div>
    </div>
  );
}
