import Link from 'next/link';
import {
  DIFFICULTIES,
  DIFFICULTY_LABELS_FR,
  ITEM_CATEGORY_LABELS_FR,
  KIND_LABELS_FR,
  KNOWLEDGE_KINDS,
  RELIABILITIES,
  RELIABILITY_LABELS_FR,
  searchKnowledge,
  type Difficulty,
  type KnowledgeKind,
  type Reliability,
} from '@robrun/core';
import { AppShell } from '@/components/app-shell';
import { WikiSearchBox } from '@/components/wiki/wiki-client';
import { EntryRow, WikiNav } from '@/components/wiki/wiki-ui';
import { getDeps } from '@/server/deps';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Recherche — Encyclopédie ROB RUN' };

type Params = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function WikiSearch({ searchParams }: { searchParams: Params }) {
  const ctx = await requireRoute('/encyclopedie');
  const sp = await searchParams;
  const q = (one(sp.q) ?? '').slice(0, 80);
  const type = (KNOWLEDGE_KINDS as readonly string[]).includes(one(sp.type) ?? '') ? (one(sp.type) as KnowledgeKind) : undefined;
  const cat = /^[a-z0-9-]{1,40}$/.test(one(sp.cat) ?? '') ? one(sp.cat) : undefined;
  const lvl = (DIFFICULTIES as readonly string[]).includes(one(sp.niveau) ?? '') ? (one(sp.niveau) as Difficulty) : undefined;
  const fiab = (RELIABILITIES as readonly string[]).includes(one(sp.fiab) ?? '') ? (one(sp.fiab) as Reliability) : undefined;
  const hits = await searchKnowledge(getDeps().prisma, q, {
    kinds: type ? [type] : undefined,
    category: cat,
    difficulty: lvl,
    reliability: fiab,
    limit: 50,
  });
  const link = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const cur: Record<string, string | undefined> = { q: q || undefined, type, cat, niveau: lvl, fiab, ...patch };
    for (const [k, v] of Object.entries(cur)) if (v) p.set(k, v);
    const s = p.toString();
    return `/encyclopedie/recherche${s ? `?${s}` : ''}`;
  };
  const chip = (label: string, href: string, on: boolean) => (
    <li key={label}>
      <Link
        href={href}
        aria-current={on ? 'true' : undefined}
        className={`inline-flex min-h-11 items-center rounded-full border px-3 text-sm lg:min-h-9 ${
          on ? 'border-signal bg-panel-3 text-fg' : 'border-line bg-panel text-dim hover:text-fg'
        }`}
      >
        {label}
      </Link>
    </li>
  );
  const title = type ? `${KIND_LABELS_FR[type]}s` : q ? `Résultats pour « ${q} »` : 'Toutes les fiches';
  return (
    <AppShell
      ctx={ctx}
      current="/encyclopedie"
      title={title}
      subtitle="Recherche tolérante aux fautes de frappe ; les synonymes français et anglais sont compris."
    >
      <div className="space-y-6">
        <WikiNav active={type} />
        <WikiSearchBox initial={q} />
        <details className="card p-4" open={cat !== undefined || lvl !== undefined || fiab !== undefined}>
          <summary className="min-h-11 cursor-pointer select-none text-sm font-medium lg:min-h-0">Filtres</summary>
          <div className="mt-3 space-y-4">
            {type === 'ITEM' && (
              <div>
                <p className="text-xs text-muted">Famille</p>
                <ul className="mt-2 flex flex-wrap gap-2">
                  {chip('Toutes', link({ cat: undefined }), !cat)}
                  {Object.entries(ITEM_CATEGORY_LABELS_FR).map(([k, v]) => chip(v, link({ cat: k }), cat === k))}
                </ul>
              </div>
            )}
            <div>
              <p className="text-xs text-muted">Niveau</p>
              <ul className="mt-2 flex flex-wrap gap-2">
                {chip('Tous', link({ niveau: undefined }), !lvl)}
                {DIFFICULTIES.map((d) => chip(DIFFICULTY_LABELS_FR[d], link({ niveau: d }), lvl === d))}
              </ul>
            </div>
            <div>
              <p className="text-xs text-muted">Fiabilité</p>
              <ul className="mt-2 flex flex-wrap gap-2">
                {chip('Toutes', link({ fiab: undefined }), !fiab)}
                {RELIABILITIES.map((r) => chip(RELIABILITY_LABELS_FR[r], link({ fiab: r }), fiab === r))}
              </ul>
            </div>
          </div>
        </details>
        <p className="text-sm text-muted tabular-nums" aria-live="polite">
          {hits.length === 50 ? '50 premiers résultats' : `${hits.length} résultat${hits.length > 1 ? 's' : ''}`}
        </p>
        {hits.length === 0 ? (
          <div className="card p-6 text-sm text-dim">
            Aucune fiche ne correspond. Essayez un mot plus court, retirez un filtre ou cherchez le nom anglais de l’objet.
          </div>
        ) : (
          <ul className="space-y-3">
            {hits.map((h) => (
              <EntryRow key={h.id} e={h} />
            ))}
          </ul>
        )}
      </div>
    </AppShell>
  );
}
