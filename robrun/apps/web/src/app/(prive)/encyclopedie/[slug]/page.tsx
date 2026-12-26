import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  RELATION_LABELS_FR,
  RELIABILITY_HELP_FR,
  RELIABILITY_LABELS_FR,
  entryExploration,
  getEntryBySlug,
  type Reliability,
  type RelationType,
} from '@robrun/core';
import { AppShell } from '@/components/app-shell';
import { AttachToOperation } from '@/components/command/attach-to-operation';
import { FavoriteButton, TrackView } from '@/components/wiki/wiki-client';
import { headingsOf } from '@/components/wiki/markdown-parse';
import { glyphKindOf } from '@/components/ui/glyphs';
import { GameItemVisual, SilhouetteNote } from '@/components/assets/game-images';
import { FactGrid, MarkdownLite, ReliabilityBadge, WikiNav, df, kindLabel, money, type Fact } from '@/components/wiki/wiki-ui';
import { fromParam } from '@/lib/wiki-links';
import { getDeps } from '@/server/deps';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';

const EDITORIAL_KINDS = new Set(['GUIDE', 'TIP', 'MECHANIC', 'GLOSSARY', 'LOCATION']);

type Data = Record<string, unknown>;
const n = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const s = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
const f1 = (v: number) => v.toLocaleString('fr-FR', { maximumFractionDigits: 1 });

/** Informations essentielles par type de fiche : uniquement des valeurs présentes dans la source ou calculées à partir d'elles (jamais devinées). */
function essentials(kind: string, d: Data): Fact[] {
  const out: Fact[] = [];
  const add = (label: string, value: string | null, hint?: string) => {
    if (value) out.push({ label, value, hint });
  };
  if (kind === 'HEIST') {
    add('Butin potentiel', money(d.potential), 'Maximum listé par la source');
    add('Ouverture', n(d.openSeconds) !== null ? `≈ ${n(d.openSeconds)} s` : null);
    add('Caméras', n(d.cameras) !== null ? String(n(d.cameras)) : null);
    add('Alarmes', n(d.alarms) !== null ? String(n(d.alarms)) : null);
    return out;
  }
  add('Type', s(d.typeFr) ?? s(d.type));
  add('Rareté', s(d.rarityLabel));
  add('Prix d’achat', money(d.buy));
  add('Revente', money(d.sell));
  add('Taille', s(d.size));
  add('Lieu indiqué', s(d.note));
  const w = d.weapon as Data | undefined;
  if (kind === 'WEAPON' && w) {
    const dmg = n(w.damage);
    const cd = n(w.cooldownMs);
    const pel = n(w.pellets) ?? 1;
    add('Dégâts', dmg !== null ? `${f1(dmg)}${pel > 1 ? ` × ${pel}` : ''}` : null);
    add('Portée pleins dégâts', n(w.range) !== null ? `${f1(n(w.range)!)} m` : null);
    add('Cadence', cd && cd > 0 ? `${Math.round(60000 / cd)} coups/min` : null, 'Calculée à partir du délai entre deux tirs');
    add('Chargeur', n(w.magazine) !== null ? String(n(w.magazine)) : null);
    add('Rechargement', n(w.reloadMs) !== null ? `${f1(n(w.reloadMs)! / 1000)} s` : null);
    add(
      'DPS théorique',
      dmg !== null && cd && cd > 0 ? f1((dmg * pel * 1000) / cd) : null,
      'Sans rechargement ni dispersion : une estimation, pas un résultat en jeu',
    );
  }
  return out;
}

export default async function WikiEntry({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ de?: string | string[] }>;
}) {
  const ctx = await requireRoute('/encyclopedie');
  const { slug } = await params;
  const deRaw = (await searchParams).de;
  const backTo = fromParam(Array.isArray(deRaw) ? deRaw[0] : deRaw);
  const e = await getEntryBySlug(getDeps().prisma, slug);
  if (!e) notFound();
  const d = (e.data ?? {}) as Data;
  const name = e.nameFr ?? e.nameEn;
  const reliability = (e.reliability in RELIABILITY_LABELS_FR ? e.reliability : 'TO_CONFIRM') as Reliability;
  const related = [
    ...e.relationsFrom
      .filter((r) => r.to.status === 'PUBLISHED')
      .map((r) => ({ type: r.type as RelationType, slug: r.to.slug, name: r.to.nameFr ?? r.to.nameEn, kind: r.to.kind, back: false })),
    ...e.relationsTo
      .filter((r) => r.from.status === 'PUBLISHED')
      .map((r) => ({
        type: r.type as RelationType,
        slug: r.from.slug,
        name: r.from.nameFr ?? r.from.nameEn,
        kind: r.from.kind,
        back: true,
      })),
  ];
  const explo = await entryExploration(getDeps().prisma, e);
  const stratTab = e.kind === 'WEAPON' ? 'armes' : e.kind === 'VEHICLE' ? 'vehicules' : e.kind === 'HEIST' ? 'braquage' : null;
  const toc = e.body ? headingsOf(e.body).filter((h) => h.level === 2) : [];
  const gear = Array.isArray(d.gear) ? (d.gear as Data[]) : [];
  const slugs = new Set(related.map((r) => r.slug));
  return (
    <AppShell
      ctx={ctx}
      current="/encyclopedie"
      title={name}
      subtitle={e.nameFr ? e.nameEn : undefined}
      variant="contextual"
      back={backTo ? { href: backTo, label: 'Retour aux résultats' } : { href: '/encyclopedie', label: 'Encyclopédie' }}
      eyebrow={kindLabel(e.kind)}
    >
      <TrackView entry={{ slug: e.slug, name, kind: e.kind }} />
      <div className="space-y-6">
        <WikiNav active={e.kind} />
        <div className="flex flex-wrap items-center gap-3">
          <ReliabilityBadge value={reliability} />
          {e.verifiedAt && <span className="text-xs text-muted">Vérifié le {df.format(e.verifiedAt)}</span>}
          {e.gameVersion && <span className="text-xs text-muted">Version du jeu : {e.gameVersion}</span>}
          <span className="ml-auto">
            <FavoriteButton entry={{ slug: e.slug, name, kind: e.kind }} />
          </span>
        </div>
        {e.summary && <p className="text-base text-dim">{e.summary}</p>}
        {(ctx.permissions.has('events.update') || ctx.permissions.has('events.create')) &&
          !EDITORIAL_KINDS.has(e.kind) &&
          e.kind !== 'HEIST' && <AttachToOperation csrfToken={ctx.csrfToken} items={[{ slug: e.slug, label: name }]} />}
        {e.outdatedNote && <p className="card border-signal/60 p-4 text-sm">{e.outdatedNote}</p>}
        {(e.kind === 'WEAPON' || e.kind === 'VEHICLE' || e.kind === 'ITEM' || e.kind === 'ARMOR' || e.kind === 'KEY') && (
          // 13.7.3 : l'illustration est affichée en grand (hauteur 14 rem sur téléphone, 18 rem sur ordinateur), comme pièce maîtresse de la fiche.
          <figure className="card flex flex-col items-center gap-3 p-4 sm:p-6" data-object-art="">
            <GameItemVisual
              slug={e.slug}
              kind={glyphKindOf(s(d.type) ?? s(d.typeFr), s(d.category) ?? s(d.categoryFr))}
              className="h-56 w-full max-w-xl u-text sm:h-72"
              imgClassName="object-contain"
            />
            <figcaption className="text-center">
              <SilhouetteNote slug={e.slug} />
            </figcaption>
          </figure>
        )}
        <FactGrid facts={essentials(e.kind, d)} />

        {e.kind === 'HEIST' && gear.length > 0 && (
          <section aria-labelledby="wiki-gear" className="space-y-3">
            <h2 id="wiki-gear" className="text-lg font-display font-medium">
              Matériel et clés
            </h2>
            <ul className="grid gap-3 sm:grid-cols-2">
              {gear.map((g, i) => {
                const gs = s(g.slug);
                const linked = gs && slugs.has(gs.toLowerCase());
                return (
                  <li key={i} className="card p-4">
                    <p className="font-medium">
                      {linked ? (
                        <Link href={`/encyclopedie/${gs.toLowerCase()}`} className="underline underline-offset-2">
                          {s(g.name)}
                        </Link>
                      ) : (
                        s(g.name)
                      )}
                    </p>
                    <p className="mt-1 text-xs text-muted">
                      {s(g.role) ?? 'équipement'}
                      {money(g.buy) ? ` · achat ${money(g.buy)}` : ''}
                      {money(g.sell) ? ` · revente ${money(g.sell)}` : ''}
                    </p>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {e.body && EDITORIAL_KINDS.has(e.kind) ? (
          <article className="space-y-4">
            {toc.length > 2 && (
              <nav aria-label="Dans cette fiche" className="card p-4">
                <p className="text-xs text-muted">Dans cette fiche</p>
                <ul className="mt-2 flex flex-wrap gap-2">
                  {toc.map((h) => (
                    <li key={h.id}>
                      <a
                        href={`#${h.id}`}
                        className="inline-flex min-h-11 items-center rounded-full border border-line px-3 text-sm text-dim hover:text-fg lg:min-h-9"
                      >
                        {h.text}
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
            )}
            <MarkdownLite text={e.body} />
          </article>
        ) : (
          e.body && (
            <details className="card px-4 py-1">
              <summary className="flex py-3 cursor-pointer select-none items-center text-sm font-medium">
                Détails et description d’origine
              </summary>
              <div className="mt-3">
                <MarkdownLite text={e.body} />
              </div>
            </details>
          )
        )}

        {related.length > 0 && (
          <section aria-labelledby="wiki-rel" className="space-y-3">
            <h2 id="wiki-rel" className="text-lg font-display font-medium">
              Fiches associées
            </h2>
            <ul className="flex flex-wrap gap-2">
              {related.slice(0, 24).map((r) => (
                <li key={`${r.type}${r.slug}${r.back}`}>
                  <Link
                    href={`/encyclopedie/${r.slug}`}
                    className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-panel px-3 text-sm hover:text-fg lg:min-h-9"
                  >
                    <span className="text-xs text-muted">{r.back ? 'Utilisé par' : RELATION_LABELS_FR[r.type]}</span>
                    {r.name}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section aria-labelledby="wiki-next" className="space-y-3">
          <h2 id="wiki-next" className="text-lg font-display font-medium">
            Poursuivre l’exploration
          </h2>
          <div className="grid gap-3 md:grid-cols-2">
            {explo.alternatives.length > 0 && (
              <div className="card p-4 md:col-span-2">
                <p className="text-sm font-medium">Alternatives et fiches voisines</p>
                <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {explo.alternatives.map((a) => (
                    <li key={a.slug}>
                      <Link
                        href={`/encyclopedie/${a.slug}`}
                        className="block min-h-11 rounded-xl border border-line bg-panel-2 px-3 py-2 hover:border-[var(--u)]/50"
                      >
                        <span className="block text-sm font-medium">{a.name}</span>
                        {a.summary && <span className="mt-0.5 line-clamp-2 text-xs text-dim">{a.summary}</span>}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {explo.modules.length > 0 && (
              <div className="card p-4">
                <p className="text-sm font-medium">Apprendre à l’Académie</p>
                <ul className="mt-3 space-y-2">
                  {explo.modules.map((m) => (
                    <li key={m.slug}>
                      <Link href={`/academie/${m.slug}`} className="flex min-h-11 items-center justify-between gap-3 text-sm hover:text-fg">
                        <span>{m.title}</span>
                        <span className="shrink-0 text-xs text-muted">{m.minutes} min</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="card p-4">
              <p className="text-sm font-medium">Aller plus loin</p>
              <ul className="mt-3 space-y-1 text-sm">
                {stratTab && (
                  <li>
                    <Link className="inline-flex min-h-11 items-center underline underline-offset-2" href={`/strategie?onglet=${stratTab}`}>
                      {e.kind === 'HEIST' ? 'Préparer ce braquage dans ZOBIUM STRATEGY' : 'Comparer dans ZOBIUM STRATEGY'}
                    </Link>
                  </li>
                )}
                <li>
                  <Link
                    className="inline-flex min-h-11 items-center underline underline-offset-2"
                    href={`/zobium-intelligence?q=${encodeURIComponent(`Que faut-il savoir sur ${name} ?`)}`}
                  >
                    Poser une question à ZOBIUM INTELLIGENCE
                  </Link>
                </li>
                <li>
                  <Link className="inline-flex min-h-11 items-center underline underline-offset-2" href="/live">
                    Voir l’actualité dans ZOBIUM LIVE
                  </Link>
                </li>
              </ul>
            </div>
          </div>
        </section>

        <section aria-labelledby="wiki-src" className="card space-y-3 p-4">
          <h2 id="wiki-src" className="text-base font-medium">
            Sources et fiabilité
          </h2>
          <p className="text-sm text-dim">
            <strong className="font-medium text-fg">{RELIABILITY_LABELS_FR[reliability]}</strong> — {RELIABILITY_HELP_FR[reliability]}
          </p>
          <ul className="space-y-1 text-sm text-dim">
            {e.sources.map((src) => (
              <li key={src.id}>
                {src.url ? (
                  <a href={src.url} target="_blank" rel="noreferrer noopener" className="underline underline-offset-2">
                    {src.title || src.publisher}
                  </a>
                ) : (
                  src.title || src.publisher
                )}{' '}
                <span className="text-xs text-muted">
                  · {src.publisher} · consulté le {df.format(src.retrievedAt)}
                </span>
              </li>
            ))}
            {e.sources.length === 0 && <li>Aucune source enregistrée pour cette fiche.</li>}
          </ul>
        </section>
      </div>
    </AppShell>
  );
}
