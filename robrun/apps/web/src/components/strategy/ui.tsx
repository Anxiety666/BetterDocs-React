'use client';

import type { ReactNode } from 'react';

/** Champ de formulaire accessible : libellé relié, aide facultative. */
export function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="label">
        {label}
      </label>
      {children}
      {hint ? <p className="mt-1 text-xs text-muted">{hint}</p> : null}
    </div>
  );
}

export function NumberInput({
  id,
  value,
  onChange,
  step = 1,
  max,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  step?: number;
  max?: number;
}) {
  return (
    <input
      id={id}
      className="input tabular-nums"
      inputMode="numeric"
      type="number"
      min={0}
      step={step}
      {...(max !== undefined ? { max } : {})}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

/** Nombre saisi → entier ≥ 0, ou `undefined` si vide/invalide (jamais de valeur inventée). */
export function parseAmount(v: string): number | undefined {
  if (v.trim() === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= 1e15 ? Math.trunc(n) : undefined;
}

export function Stat({ label, value, sub }: { label: string; value: string; sub?: string | undefined }) {
  return (
    <div className="card px-4 py-3">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 text-xl tabular-nums text-fg">{value}</p>
      {sub ? <p className="mt-0.5 text-xs text-dim">{sub}</p> : null}
    </div>
  );
}

/** Graphique à barres horizontales : l'élément mis en avant porte l'accent, les autres restent neutres. */
export function Bars({
  title,
  unit,
  rows,
  highlight,
}: {
  title: string;
  unit: string;
  rows: { key: string; label: string; value: number | null }[];
  highlight?: string | null | undefined;
}) {
  const max = Math.max(1, ...rows.map((r) => r.value ?? 0));
  return (
    <figure className="card p-4">
      <figcaption className="mb-3 text-sm text-dim">{title}</figcaption>
      <ul className="space-y-2">
        {rows.map((r) => (
          <li
            key={r.key}
            className="grid grid-cols-[minmax(0,7rem)_1fr_auto] items-center gap-3 text-sm sm:grid-cols-[minmax(0,10rem)_1fr_auto]"
          >
            <span className="truncate text-dim" title={r.label}>
              {r.label}
            </span>
            <span className="h-2 rounded-full bg-panel-3" aria-hidden>
              <span
                className={`block h-2 rounded-full ${highlight === r.key ? 'bg-signal' : 'bg-dim'}`}
                style={{ width: `${r.value === null ? 0 : Math.max(2, (r.value / max) * 100)}%` }}
              />
            </span>
            <span className="min-w-14 text-right tabular-nums text-fg">
              {r.value === null ? 'n.d.' : `${Math.round(r.value * 10) / 10} ${unit}`}
            </span>
          </li>
        ))}
      </ul>
    </figure>
  );
}

export function Notes({ title = 'Hypothèses', items }: { title?: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <details className="card px-4 py-3 text-sm text-dim">
      <summary className="flex py-3 cursor-pointer items-center text-fg">{title}</summary>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        {items.map((i) => (
          <li key={i}>{i}</li>
        ))}
      </ul>
    </details>
  );
}

export function Warn({ items }: { items: string[] }) {
  if (!items.length) return null;
  return (
    <div role="status" className="rounded-xl border border-line bg-panel-3 px-4 py-3 text-sm text-dim">
      <ul className="space-y-1">
        {items.map((i) => (
          <li key={i}>{i}</li>
        ))}
      </ul>
    </div>
  );
}

export function ToolHeader({ title, text }: { title: string; text: string }) {
  return (
    <div>
      <h2 className="text-lg text-fg">{title}</h2>
      <p className="mt-1 max-w-3xl text-sm text-dim">{text}</p>
    </div>
  );
}
