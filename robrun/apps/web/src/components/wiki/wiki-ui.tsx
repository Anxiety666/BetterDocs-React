import Link from 'next/link';
import { KIND_LABELS_FR, RELIABILITY_HELP_FR, RELIABILITY_LABELS_FR, type KnowledgeKind, type Reliability } from '@robrun/core';
import type { CSSProperties, ReactNode } from 'react';
import { Emblem, emblemKindOf } from '@/components/ui/emblems';
import { Glyph, glyphKindOf } from '@/components/ui/glyphs';

const nf = new Intl.NumberFormat('fr-FR');
export const df = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'medium' });
/** Libellé français d'un type de fiche (type inconnu : renvoyé tel quel). */
export const kindLabel = (k: string): string => (KIND_LABELS_FR as Record<string, string | undefined>)[k] ?? k;
export const money = (n: unknown): string | null => (typeof n === 'number' ? `${nf.format(n)} $` : null);

/** Navigation propre à l'encyclopédie (défilement horizontal sur téléphone) : distincte du menu de gestion du clan. */
const SECTIONS: { label: string; href: string; kind?: KnowledgeKind | 'TOOLS' }[] = [
  { label: 'Accueil', href: '/encyclopedie' },
  { label: 'Objets', href: '/encyclopedie/recherche?type=ITEM', kind: 'ITEM' },
  { label: 'Clés', href: '/encyclopedie/recherche?type=KEY', kind: 'KEY' },
  { label: 'Armes', href: '/encyclopedie/recherche?type=WEAPON', kind: 'WEAPON' },
  { label: 'Protections', href: '/encyclopedie/recherche?type=ARMOR', kind: 'ARMOR' },
  { label: 'Véhicules', href: '/encyclopedie/recherche?type=VEHICLE', kind: 'VEHICLE' },
  { label: 'Braquages', href: '/encyclopedie/recherche?type=HEIST', kind: 'HEIST' },
  { label: 'Guides', href: '/encyclopedie/recherche?type=GUIDE', kind: 'GUIDE' },
  { label: 'Mécaniques', href: '/encyclopedie/recherche?type=MECHANIC', kind: 'MECHANIC' },
  { label: 'Astuces', href: '/encyclopedie/recherche?type=TIP', kind: 'TIP' },
  { label: 'Outils', href: '/encyclopedie/outils', kind: 'TOOLS' },
  { label: 'Glossaire', href: '/encyclopedie/recherche?type=GLOSSARY', kind: 'GLOSSARY' },
];
export function WikiNav({ active }: { active?: string }) {
  return (
    <nav aria-label="Sections de l’encyclopédie" className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <ul className="flex min-w-max gap-2 pb-1">
        {SECTIONS.map((s) => {
          const on = (s.kind ?? 'HOME') === (active ?? 'HOME');
          return (
            <li key={s.label}>
              <Link
                href={s.href}
                aria-current={on ? 'page' : undefined}
                className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm lg:min-h-9 ${
                  on ? 'border-signal bg-panel-3 text-fg' : 'border-line bg-panel text-dim hover:text-fg'
                }`}
              >
                {s.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

const TONE: Record<Reliability, string> = {
  OFFICIAL: 'border-ok/50 text-ok',
  MULTI_SOURCE: 'border-ok/50 text-ok',
  COMMUNITY_TESTED: 'border-gold/50 text-gold',
  TO_CONFIRM: 'border-line-strong text-dim',
  OUTDATED: 'border-signal/60 text-signal',
};
/** Pictogramme du niveau (en plus du texte et de la couleur) : confirmé, recoupé, estimé, à confirmer, obsolète/contradictoire. */
const GLYPH: Record<Reliability, string> = { OFFICIAL: '✓', MULTI_SOURCE: '✓', COMMUNITY_TESTED: '≈', TO_CONFIRM: '?', OUTDATED: '⚠' };
/** Niveau de fiabilité : toujours un texte explicite (jamais une couleur seule). */
export function ReliabilityBadge({ value }: { value: string }) {
  const r = (value in RELIABILITY_LABELS_FR ? value : 'TO_CONFIRM') as Reliability;
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs ${TONE[r]}`} title={RELIABILITY_HELP_FR[r]}>
      <span aria-hidden="true" className="mr-1">
        {GLYPH[r]}
      </span>
      {RELIABILITY_LABELS_FR[r]}
    </span>
  );
}

export interface RowEntry {
  slug: string;
  kind: string;
  nameEn: string;
  nameFr: string | null;
  summary: string;
  reliability: string;
}
export interface CardEntry extends RowEntry {
  category?: string;
}
const withFrom = (slug: string, from?: string) => `/encyclopedie/${slug}${from ? `?de=${encodeURIComponent(from)}` : ''}`;

const RARITY_COLOR: Record<Reliability, string> = {
  OFFICIAL: '#4cc38a',
  MULTI_SOURCE: '#4cc38a',
  COMMUNITY_TESTED: '#d9a73f',
  TO_CONFIRM: '#8a8a92',
  OUTDATED: '#ec6b5e',
};
/** Rareté LUE dans le résumé de la fiche (« rareté épique »), jamais déduite : absente = pas de couleur de rareté. */
const RARITIES: [string, string][] = [
  ['mythique', '#e0529c'],
  ['légendaire', '#e3a53c'],
  ['épique', '#a794ee'],
  ['peu commun', '#52c48f'],
  ['rare', '#62aee6'],
  ['commun', '#9aa0aa'],
];
export function rarityOf(summary: string): { label: string; color: string } | null {
  const m = /rareté\s+([a-zéèê ]+?)(?:\s*[·.,;]|$)/i.exec(summary);
  const word = m?.[1]?.trim().toLowerCase();
  const hit = RARITIES.find(([l]) => l === word);
  return hit ? { label: hit[0], color: hit[1] } : null;
}
/** Fiche en vignette (grille) façon collection : scène de silhouette large, bandeau de fiabilité, nom et résumé. */
export function EntryCard({ e, from }: { e: CardEntry; from?: string }) {
  const visual = e.kind === 'WEAPON' || e.kind === 'VEHICLE';
  const rel = (e.reliability in RELIABILITY_LABELS_FR ? e.reliability : 'TO_CONFIRM') as Reliability;
  const rar = rarityOf(e.summary);
  return (
    <li>
      <Link
        href={withFrom(e.slug, from)}
        style={{ '--rar': rar?.color ?? RARITY_COLOR[rel] } as CSSProperties}
        className="da-loot group h-full min-h-64"
      >
        <span className="da-loot-stage" aria-hidden="true">
          {visual ? (
            <Glyph
              kind={glyphKindOf(`${e.category ?? ''} ${e.summary.split('·')[0] ?? ''}`)}
              className="h-20 w-full max-w-60 px-4 opacity-90 transition-transform duration-200 group-hover:scale-[1.03]"
            />
          ) : (
            <Emblem kind={emblemKindOf(e.kind)} className="h-16 w-32 text-[var(--rar)] opacity-80" />
          )}
          <span className="absolute left-3 top-3 rounded-md bg-black/50 px-2 py-0.5 text-xs text-dim">{kindLabel(e.kind)}</span>
          {rar && (
            <span className="absolute right-3 top-3 rounded-md bg-black/50 px-2 py-0.5 text-xs" style={{ color: rar.color }}>
              {rar.label.charAt(0).toUpperCase() + rar.label.slice(1)}
            </span>
          )}
        </span>
        <span className="flex flex-1 flex-col gap-1.5 p-4">
          <span className="text-base font-medium leading-snug">{e.nameFr ?? e.nameEn}</span>
          {e.nameFr && <span className="-mt-1 text-xs text-muted">{e.nameEn}</span>}
          {e.summary && <span className="line-clamp-2 text-sm text-dim">{e.summary}</span>}
          <span className="mt-auto pt-2">
            <ReliabilityBadge value={e.reliability} />
          </span>
        </span>
      </Link>
    </li>
  );
}

export function EntryRow({ e, from }: { e: RowEntry; from?: string }) {
  return (
    <li>
      <Link href={withFrom(e.slug, from)} className="card block min-h-14 p-4 transition-colors hover:border-line-strong">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-medium">
            {e.nameFr ?? e.nameEn}
            {e.nameFr && <span className="ml-2 text-sm text-muted">{e.nameEn}</span>}
          </p>
          <span className="flex items-center gap-2 text-xs text-muted">
            {kindLabel(e.kind)}
            <ReliabilityBadge value={e.reliability} />
          </span>
        </div>
        {e.summary && <p className="mt-1 line-clamp-2 text-sm text-dim">{e.summary}</p>}
      </Link>
    </li>
  );
}

export interface Fact {
  label: string;
  value: ReactNode;
  hint?: string;
}
/** Les informations essentielles d'une fiche, immédiatement visibles (aucune lecture d'article nécessaire). */
export function FactGrid({ facts }: { facts: Fact[] }) {
  if (facts.length === 0) return null;
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {facts.map((f) => (
        <div key={f.label} className="card p-4">
          <dt className="text-xs text-muted">{f.label}</dt>
          <dd className="mt-1 text-lg font-medium tabular-nums">{f.value}</dd>
          {f.hint && <p className="mt-1 text-xs text-muted">{f.hint}</p>}
        </div>
      ))}
    </dl>
  );
}

/** Mise en forme minimale du corps d'une fiche : titres, listes et paragraphes ; tout est du texte échappé (aucun HTML accepté). */

export { MarkdownLite } from './markdown';
