import type { ReactNode } from 'react';
import { UNIVERSES, type UniverseId } from '@/lib/universe';

/**
 * Motifs vectoriels ORIGINAUX (aucune capture ni illustration officielle du jeu) : un par univers, dessinés en traits fins,
 * teintés par la variable --u de l'univers. Purement décoratifs (aria-hidden).
 */
function Art({ id }: { id: UniverseId }) {
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.2, strokeLinecap: 'round' as const };
  switch (id) {
    case 'intel':
      return (
        <g {...common}>
          {[40, 80, 120, 160, 200].map((r) => (
            <circle key={r} cx="360" cy="140" r={r} opacity={0.5 - r / 600} />
          ))}
          <path d="M360 140 520 40" opacity="0.7" />
          <path d="M160 140H560M360 -20V300" opacity="0.25" />
          <circle cx="470" cy="70" r="5" fill="currentColor" />
          <circle cx="290" cy="200" r="3.5" fill="currentColor" opacity="0.7" />
        </g>
      );
    case 'academy':
      return (
        <g {...common}>
          {[0, 1, 2, 3, 4].map((i) => (
            <path key={i} d={`M${120 + i * 70} 250 ${200 + i * 70} 140 ${120 + i * 70} 30`} opacity={0.18 + i * 0.14} strokeWidth={1.6} />
          ))}
          <path d="M80 270 560 270" opacity="0.3" />
        </g>
      );
    case 'strategy':
      return (
        <g {...common}>
          {[0, 1, 2, 3].map((row) =>
            [0, 1, 2, 3, 4].map((col) => {
              const x = 150 + col * 78 + (row % 2) * 39;
              const y = 40 + row * 68;
              return (
                <path
                  key={`${row}-${col}`}
                  d={`M${x} ${y - 30} ${x + 34} ${y - 15} ${x + 34} ${y + 15} ${x} ${y + 30} ${x - 34} ${y + 15} ${x - 34} ${y - 15}Z`}
                  opacity={0.12 + ((row * 5 + col) % 5) * 0.09}
                />
              );
            }),
          )}
        </g>
      );
    case 'wiki':
      return (
        <g {...common}>
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <path
              key={i}
              d={`M60 ${40 + i * 36} C 200 ${10 + i * 36}, 320 ${90 + i * 34}, 600 ${30 + i * 36}`}
              opacity={0.14 + (i % 4) * 0.1}
            />
          ))}
          <circle cx="430" cy="130" r="22" opacity="0.6" />
          <circle cx="430" cy="130" r="44" opacity="0.3" />
        </g>
      );
    case 'live':
      return (
        <g {...common}>
          {[30, 60, 90, 120].map((r, i) => (
            <path key={r} d={`M${380 - r} 150a${r} ${r} 0 0 1 ${r * 2} 0`} opacity={0.75 - i * 0.15} strokeWidth={1.8} />
          ))}
          <path d="M60 200H220l20-60 28 110 24-80 18 30H600" opacity="0.55" />
          <circle cx="380" cy="150" r="4" fill="currentColor" />
        </g>
      );
    case 'clan':
      return (
        <g {...common}>
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <rect
              key={i}
              x={170 + i * 52}
              y={240 - (30 + ((i * 37) % 120))}
              width="26"
              height={30 + ((i * 37) % 120)}
              rx="3"
              opacity={0.2 + (i % 4) * 0.12}
            />
          ))}
          <path d="M150 250H600" opacity="0.4" />
          <path d="M170 170 300 130 380 150 470 80 580 60" opacity="0.8" strokeWidth={1.8} />
        </g>
      );
    case 'admin':
      return (
        <g {...common}>
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <path key={i} d={`M${100 + i * 70} 0V300M0 ${i * 50}H640`} opacity="0.12" />
          ))}
          <rect x="360" y="90" width="150" height="100" rx="8" opacity="0.6" />
          <path d="M385 130H485M385 155H450" opacity="0.7" />
        </g>
      );
    case 'home':
      return (
        <g {...common}>
          {/* Courbes de niveau + réticule : l'esprit « salle d'opérations » du quartier général. */}
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <ellipse
              key={i}
              cx="400"
              cy="150"
              rx={50 + i * 38}
              ry={26 + i * 20}
              opacity={0.5 - i * 0.07}
              transform={`rotate(-12 400 150)`}
            />
          ))}
          <path d="M400 70V230M320 150H480" opacity="0.7" />
          <circle cx="400" cy="150" r="13" opacity="0.8" />
        </g>
      );
  }
}

export function HeroArt({ id }: { id: UniverseId }) {
  return (
    <svg className="hero-art" viewBox="0 0 640 300" preserveAspectRatio="xMaxYMid slice" aria-hidden="true" focusable="false">
      <Art id={id} />
    </svg>
  );
}

export type HeaderVariant = 'immersive' | 'compact' | 'editorial' | 'functional' | 'contextual';

/**
 * En-tête de page, cinq compositions selon la nature de la page (jamais un décor derrière un texte) :
 * - immersive : véritable hub (encyclopédie, Académie, LIVE) : texte à gauche, motif dans SA colonne, jamais dessous ;
 * - compact : outil (finances, opérations, STRATEGY) : une ligne de titre, le contenu commence tout de suite ;
 * - editorial : contenu à lire (annonces, aide) : titre typographique, simple filet d'univers ;
 * - functional : administration : titre sobre, aucune illustration ;
 * - contextual : fiche détaillée : fil de retour + titre, l'univers se lit dans la pastille.
 * Le sous-titre n'est jamais tronqué : c'est souvent une information de sécurité.
 */
export function PageHero({
  universe,
  eyebrow,
  title,
  subtitle,
  children,
  variant = 'compact',
  back,
}: {
  universe: UniverseId;
  eyebrow?: string;
  title: string;
  subtitle?: string;
  children?: ReactNode;
  variant?: HeaderVariant;
  back?: { href: string; label: string };
}) {
  const u = UNIVERSES[universe];
  const chip = <p className="chip chip-u">{eyebrow ?? u.label}</p>;
  const actions = children && <div className="mt-4 flex flex-wrap items-center gap-2">{children}</div>;
  if (variant === 'immersive')
    return (
      <header className="hero grid items-center gap-4 px-4 py-4 sm:px-8 sm:py-8 md:grid-cols-[minmax(0,1fr)_minmax(0,17rem)] lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <div className="min-w-0">
          {chip}
          <h1 className="display mt-2 text-balance text-3xl sm:mt-3 sm:text-5xl">{title}</h1>
          {subtitle && (
            <>
              <details className="group sm:hidden">
                <summary className="flex min-h-11 cursor-pointer list-none items-center text-sm text-dim [&::-webkit-details-marker]:hidden">
                  <span className="group-open:hidden">À propos de cette page</span>
                  <span className="hidden group-open:inline">Masquer</span>
                </summary>
                <p className="text-pretty pb-1 text-sm text-dim">{subtitle}</p>
              </details>
              <p className="mt-3 hidden max-w-xl text-pretty text-base text-dim sm:block">{subtitle}</p>
            </>
          )}
          {actions}
        </div>
        <div className="hero-side hidden md:block" aria-hidden="true">
          <svg viewBox="0 0 640 300" preserveAspectRatio="xMidYMid meet" focusable="false">
            <Art id={universe} />
          </svg>
        </div>
      </header>
    );
  if (variant === 'editorial')
    return (
      <header className="border-l-2 border-[var(--u)] pl-4 sm:pl-6">
        {chip}
        <h1 className="display mt-3 max-w-3xl text-balance text-3xl sm:text-4xl">{title}</h1>
        {subtitle && <p className="mt-2 max-w-2xl text-pretty text-sm text-dim sm:text-base">{subtitle}</p>}
        {actions}
      </header>
    );
  if (variant === 'functional')
    return (
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 border-b border-white/5 pb-5">
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted">{eyebrow ?? u.label}</p>
          <h1 className="display mt-1 text-balance text-2xl sm:text-3xl">{title}</h1>
          {subtitle && (
            <>
              <details className="group sm:hidden">
                <summary className="flex min-h-11 cursor-pointer list-none items-center text-sm text-dim [&::-webkit-details-marker]:hidden">
                  <span className="group-open:hidden">À quoi sert cette page ?</span>
                  <span className="hidden group-open:inline">Masquer</span>
                </summary>
                <p className="text-pretty pb-1 text-sm text-dim">{subtitle}</p>
              </details>
              <p className="mt-2 hidden max-w-2xl text-pretty text-sm text-dim sm:block">{subtitle}</p>
            </>
          )}
        </div>
        {actions}
      </header>
    );
  if (variant === 'contextual')
    return (
      <header>
        <div className="flex flex-wrap items-center gap-2">
          {back && (
            <a href={back.href} className="inline-flex min-h-11 items-center gap-1.5 pr-2 text-sm text-dim hover:text-fg">
              <span aria-hidden="true">←</span> {back.label}
            </a>
          )}
          <span className={back ? 'hidden sm:inline' : undefined}>{chip}</span>
        </div>
        <h1 className="display mt-1 max-w-3xl text-balance text-2xl sm:mt-2 sm:text-4xl">{title}</h1>
        {subtitle && (
          <>
            <details className="group sm:hidden">
              <summary className="flex min-h-11 cursor-pointer list-none items-center text-sm text-dim [&::-webkit-details-marker]:hidden">
                <span className="group-open:hidden">À propos de cette page</span>
                <span className="hidden group-open:inline">Masquer</span>
              </summary>
              <p className="text-pretty pb-1 text-sm text-dim">{subtitle}</p>
            </details>
            <p className="mt-2 hidden max-w-2xl text-pretty text-base text-dim sm:block">{subtitle}</p>
          </>
        )}
        {actions}
      </header>
    );
  // compact
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <div className="hidden sm:block">{chip}</div>
        <h1 className="display text-balance text-2xl sm:mt-2 sm:text-4xl">{title}</h1>
        {subtitle && (
          <>
            {/* Téléphone : le sous-titre est replié (jamais supprimé) pour que le contenu démarre tout de suite. */}
            <details className="group mt-1 sm:hidden">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 text-sm text-dim [&::-webkit-details-marker]:hidden">
                <span className="group-open:hidden">À propos de cette page</span>
                <span className="hidden group-open:inline">Masquer</span>
              </summary>
              <p className="text-pretty pb-2 text-sm text-dim">{subtitle}</p>
            </details>
            <p className="mt-2 hidden max-w-2xl text-pretty text-base text-dim sm:block">{subtitle}</p>
          </>
        )}
      </div>
      {actions}
    </header>
  );
}
