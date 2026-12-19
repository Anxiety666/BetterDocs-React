import Link from 'next/link';
import { KIND_LABELS_FR, type AcademyOverview, type Discovery } from '@robrun/core';
import { Emblem, emblemKindOf } from '@/components/ui/emblems';
import { rarityOf } from '@/components/wiki/wiki-ui';
import { Icon } from './icons';
import { GameIcon } from '@/components/ui/game-icon';
import { UNIVERSE_ICON } from '@/lib/premium-art';
import type { Shortcut } from './dashboard-home';

/** Questions d'exemple proposées à l'accueil : ouvrent l'assistant avec la question déjà saisie (rien n'est envoyé sans clic sur « Envoyer »). */
const ASSISTANT_SUGGESTIONS = [
  'Quelle arme acheter avec 50 000 $ ?',
  'Quel braquage à 3 joueurs ?',
  'Quelles sont les erreurs de débutant à éviter ?',
] as const;

/** Conseil du jour : une fiche « Astuce » publiée, choisie d'après la date (même sélection pour tout le monde). */
export function TipCard({ tip }: { tip: Discovery }) {
  return (
    <section className="tile h-full" data-u="wiki" aria-labelledby="dh-tip" data-volatile>
      <p className="chip chip-u self-start">Conseil du jour</p>
      <h2 id="dh-tip" className="display text-xl">
        {tip.title}
      </h2>
      <p className="line-clamp-4 text-pretty text-sm text-dim">{tip.summary}</p>
      <Link href={`/encyclopedie/${tip.slug}`} className="mt-auto inline-flex min-h-11 items-center gap-1 text-sm font-medium u-text">
        Lire la fiche complète <span aria-hidden="true">→</span>
      </Link>
    </section>
  );
}

/** Fiches à découvrir aujourd'hui, chacune avec le prolongement naturel (comparateur, assistant). */
export function DiscoverRow({ picks, canStrategy }: { picks: Discovery[]; canStrategy: boolean }) {
  return (
    <section aria-labelledby="dh-discover" className="space-y-3" data-u="wiki" data-volatile>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="dh-discover" className="sec-title">
          À découvrir aujourd’hui
        </h2>
        <Link href="/encyclopedie" className="inline-flex min-h-11 items-center text-sm u-text">
          Toute l’encyclopédie
        </Link>
      </div>
      <ul className="scroll-snap-row -mx-4 px-4 sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0">
        {picks.map((p) => (
          <li key={p.slug} className="w-[78%] sm:w-auto">
            <Link
              href={`/encyclopedie/${p.slug}`}
              className="da-loot h-full"
              style={{ '--rar': rarityOf(p.summary)?.color ?? 'var(--u)' } as React.CSSProperties}
            >
              <span className="da-loot-stage !h-24" aria-hidden="true">
                <Emblem kind={emblemKindOf(p.kind)} className="h-14 w-28 text-[var(--rar)] opacity-85" />
                <span className="absolute left-3 top-3 rounded-md bg-black/50 px-2 py-0.5 text-xs text-dim">{KIND_LABELS_FR[p.kind]}</span>
              </span>
              <span className="flex flex-1 flex-col gap-1.5 p-4">
                <span className="display text-xl">{p.title}</span>
                <span className="line-clamp-3 text-sm text-dim">{p.summary}</span>
                {canStrategy && (p.kind === 'WEAPON' || p.kind === 'VEHICLE' || p.kind === 'HEIST') && (
                  <span className="mt-auto pt-2 text-sm font-medium text-fg/80">Préparer avec ZOBIUM STRATEGY →</span>
                )}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Progression de l'Académie : reprise du prochain module, jamais de progression inventée (seuls les modules validés comptent). */
export function AcademyCard({ overview }: { overview: AcademyOverview }) {
  const total = overview.tracks.reduce((s, t) => s + t.modules.length, 0);
  const done = overview.tracks.reduce((s, t) => s + t.done, 0);
  const pct = total === 0 ? 0 : Math.round((done / total) * 100);
  return (
    <section className="tile h-full" data-u="academy" aria-labelledby="dh-academy">
      <div className="flex items-center gap-4">
        <div className="ring" style={{ '--p': pct } as React.CSSProperties} role="img" aria-label={`${pct} % des modules validés`}>
          <span>{pct} %</span>
        </div>
        <div className="min-w-0">
          <h2 id="dh-academy" className="display text-xl">
            ZOBIUM ACADEMY
          </h2>
          <p className="text-sm text-dim">
            {done} module{done > 1 ? 's' : ''} validé{done > 1 ? 's' : ''} sur {total}
          </p>
        </div>
      </div>
      <ul className="space-y-2" aria-label="Avancement par parcours">
        {overview.tracks.map((t) => (
          <li key={t.id} className="grid grid-cols-[minmax(0,7rem)_1fr_2.5rem] items-center gap-3 text-sm">
            <span className="truncate text-dim">{t.title}</span>
            <span className="h-1.5 overflow-hidden rounded-full bg-white/10" aria-hidden="true">
              <span
                className="block h-full rounded-full bg-[var(--u)]"
                style={{ width: `${t.modules.length ? (t.done / t.modules.length) * 100 : 0}%` }}
              />
            </span>
            <span className="text-right text-xs tabular-nums text-muted">
              {t.done}/{t.modules.length}
            </span>
          </li>
        ))}
      </ul>
      {overview.next ? (
        <p className="text-sm text-dim">
          {done > 0 ? 'Reprendre' : 'Commencer'} : <span className="font-medium text-fg">{overview.next.title}</span>
        </p>
      ) : (
        <p className="text-sm text-dim">Votre progression n’est enregistrée que si vous le demandez à la fin d’un module.</p>
      )}
      <Link href={overview.next ? `/academie/${overview.next.slug}` : '/academie'} className="btn btn-primary mt-auto !min-h-11 self-start">
        {overview.next ? (done > 0 ? 'Reprendre le module' : 'Commencer le premier module') : 'Voir les parcours'}
      </Link>
    </section>
  );
}

export function AssistantCard() {
  return (
    <section className="tile h-full" data-u="intel" aria-labelledby="dh-ai">
      <span className="tile-icon">
        <Icon name="bot" className="size-5" />
      </span>
      <h2 id="dh-ai" className="display text-xl">
        Demandez à ZOBIUM INTELLIGENCE
      </h2>
      <ul className="flex flex-wrap gap-2">
        {ASSISTANT_SUGGESTIONS.map((q) => (
          <li key={q}>
            <Link
              href={`/zobium-intelligence?q=${encodeURIComponent(q)}`}
              className="chip chip-u !min-h-11 !whitespace-normal !rounded-xl !py-2 text-left"
            >
              {q}
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-auto text-xs text-muted">
        Réponses sourcées à partir de l’encyclopédie ; assistant à règles, pas un modèle de langage.
      </p>
    </section>
  );
}

/** Raccourcis vers les pages qui ne sont pas un « espace » mis en avant (annuaire, finances, profil…). */
export function QuickLinks({ title, items }: { title: string; items: Shortcut[] }) {
  if (items.length === 0) return null;
  return (
    <section aria-label={title} className="space-y-3">
      <h2 className="sec-title">{title}</h2>
      <ul className="flex flex-wrap gap-2">
        {items.map((s) => (
          <li key={s.href}>
            <Link href={s.href} title={s.description} className="btn !min-h-11 !rounded-full !px-4">
              <Icon name={s.icon} className="size-4 text-signal" />
              {s.label}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * « Balade » : une carte éditoriale par univers accessible au membre, avec l'illustration de l'univers.
 * Ne montre que les pages autorisées par le menu (le contrôle réel reste côté serveur) ; aucun chiffre inventé.
 */
const WALK: { href: string; alt?: string; scene: string; universe: string; title: string; text: string; big?: boolean }[] = [
  {
    href: '/encyclopedie',
    scene: 'wiki',
    universe: 'wiki',
    title: 'Encyclopédie',
    text: 'Armes, objets, clés, braquages : les fiches du jeu, avec leur niveau de fiabilité.',
    big: true,
  },
  {
    href: '/academie',
    scene: 'academy',
    universe: 'academy',
    title: 'ZOBIUM ACADEMY',
    text: 'Des parcours pour progresser, de la Recrue au Commandement.',
  },
  {
    href: '/strategie',
    scene: 'strategy',
    universe: 'strategy',
    title: 'ZOBIUM STRATEGY',
    text: 'Comparer, chiffrer et préparer : armes, véhicules, braquages.',
  },
  {
    href: '/live',
    scene: 'live',
    universe: 'live',
    title: 'ZOBIUM LIVE',
    text: 'Ce qui change dans le jeu, relu avant publication.',
  },
  {
    href: '/zobium-intelligence',
    scene: 'intel',
    universe: 'intel',
    title: 'ZOBIUM INTELLIGENCE',
    text: 'Une question sur le jeu ? Une réponse sourcée, sinon un « je ne sais pas ».',
  },
];

/** Icône d'univers d'une tuile (les identifiants de WALK sont des univers connus ; inconnu = aucune icône). */
const walkIcon = (universe: string): string | null => (UNIVERSE_ICON as Record<string, string | null>)[universe] ?? null;

export function UniverseWalk({ available, favorites = [] }: { available: string[]; favorites?: string[] }) {
  const rank = (u: string) => {
    const i = favorites.indexOf(u);
    return i < 0 ? favorites.length : i;
  };
  // Univers favoris (atelier d'identité) d'abord, dans l'ordre choisi ; les autres gardent leur ordre d'origine.
  const items = WALK.filter((w) => available.includes(w.href)).sort((a, b) => rank(a.universe) - rank(b.universe));
  if (items.length < 2) return null;
  return (
    <section aria-labelledby="dh-walk" className="space-y-3">
      <h2 id="dh-walk" className="sec-title">
        Se balader dans les univers
      </h2>
      <ul className="xp-walk">
        {items.map((w, i) => (
          <li key={w.href} data-u={w.universe} className={w.big && (favorites.length === 0 || i === 0) ? 'xp-walk-big' : undefined}>
            <Link href={w.href} className="xp-tile">
              {/* eslint-disable-next-line @next/next/no-img-element -- illustration locale décorative, chargée à la demande */}
              <img src={`/scenes/${w.scene}-tel.webp`} alt="" loading="lazy" decoding="async" width="1200" height="700" />
              {walkIcon(w.universe) && <GameIcon id={walkIcon(w.universe)!} size={64} className="xp-tile-icon" />}
              <span className="xp-tile-body">
                <span className="display text-xl sm:text-2xl">
                  {w.title}
                  {favorites.includes(w.universe) && <span className="ml-2 align-middle text-xs font-normal text-dim">Favori</span>}
                </span>
                <span className="text-sm text-fg/80">{w.text}</span>
                <span className="xp-tile-cta u-text">
                  Entrer <span aria-hidden="true">→</span>
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
