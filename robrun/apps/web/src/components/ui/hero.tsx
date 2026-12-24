import type { ReactNode } from 'react';
import { UNIVERSES, type PhotoOnlyScene, type UniverseId } from '@/lib/universe';
import { SceneArt, SCENE_NOTE, type SceneId } from './scenes';
import { SCENE_PHOTOS } from '@/lib/scenes-manifest';
import { UNIVERSE_ICON } from '@/lib/premium-art';
import { GameIcon } from './game-icon';

/**
 * Emplacement d'illustration originale (docs/ILLUSTRATIONS-A-FOURNIR.md) : déposer `public/scenes/<nom>.webp` (+ `<nom>-tel.webp`
 * pour le téléphone). Posé AU-DESSUS du motif vectoriel ; un fichier absent ne peint rien (le motif reste, aucune image cassée).
 * Sur téléphone, `<nom>-tel.webp` prime, sinon la version large est réutilisée.
 */
/**
 * Point d'intérêt de chaque illustration (x % y %), relu une par une sur téléphone (phase 12.9.4) : le cadre téléphone est
 * plus étroit que l'image, `cover` recadre donc autour de ce point pour garder le sujet (lampe, bureau, escalier, lanterne…).
 */
const SCENE_FOCUS: Readonly<Record<string, string>> = {
  login: '70% 50%',
  command: '75% 55%',
  progress: '78% 50%',
  identity: '80% 50%',
  pocket: '70% 55%',
  help: '45% 55%',
  bank: '80% 55%',
  home: '80% 40%',
  wiki: '78% 62%',
  academy: '82% 55%',
  strategy: '80% 60%',
  live: '58% 66%',
  intel: '82% 60%',
};

export function ScenePhoto({ name }: { name: string }) {
  const photo = SCENE_PHOTOS[name];
  if (!photo) return null; // pas d'illustration : aucune requête (évite une ressource 404 dans la console)
  return (
    <div
      className="da-photo"
      aria-hidden="true"
      style={
        {
          '--photo-wide': `url(/scenes/${name}.webp)`,
          '--focus': SCENE_FOCUS[name] ?? '68% 50%',
          '--photo-tel': photo.tel ? `url(/scenes/${name}-tel.webp)` : `url(/scenes/${name}.webp)`,
        } as React.CSSProperties
      }
    />
  );
}

export function HeroArt({ id }: { id: UniverseId }) {
  // Phase 12.9.4 : une vraie illustration remplace le motif vectoriel (plus de superposition des deux).
  if (SCENE_PHOTOS[id]) return <ScenePhoto name={id} />;
  return (
    <svg className="hero-art" viewBox="0 0 640 300" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
      <SceneArt id={id} />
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
  scene,
  icon: iconOverride,
}: {
  scene?: SceneId | PhotoOnlyScene | null;
  /** Emblème propre à la page (sinon celui de l'univers) : `null` = aucun. */
  icon?: string | null;
  universe: UniverseId;
  eyebrow?: string;
  title: string;
  subtitle?: string;
  children?: ReactNode;
  variant?: HeaderVariant;
  back?: { href: string; label: string };
}) {
  const u = UNIVERSES[universe];
  const icon = iconOverride === undefined ? UNIVERSE_ICON[universe] : iconOverride;
  const chip = (
    <p className="chip chip-u">
      {icon && <GameIcon id={icon} size={20} className="chip-icon" />}
      {eyebrow ?? u.label}
    </p>
  );
  const actions = children && <div className="mt-4 flex flex-wrap items-center gap-2">{children}</div>;
  const universePhoto = SCENE_PHOTOS[universe];
  if (variant === 'immersive' && universePhoto)
    return (
      <header className="hero flex min-h-40 flex-col justify-end px-4 py-5 sm:min-h-64 sm:px-8 sm:py-9">
        <ScenePhoto name={universe} />
        {icon && (
          <GameIcon id={icon} size={112} className="pointer-events-none absolute bottom-5 right-8 z-10 hidden drop-shadow-2xl md:block" />
        )}
        <div className="min-w-0 max-w-2xl">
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
        <span className="sr-only">{SCENE_NOTE}</span>
      </header>
    );
  if (variant === 'immersive')
    return (
      <header className="hero grid items-center gap-4 px-4 py-4 sm:px-8 sm:py-8 md:grid-cols-[minmax(0,1fr)_minmax(0,17rem)] lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <div className="min-w-0">
          {chip}
          <h1 className="display mt-2 text-balance text-3xl sm:mt-3 sm:text-5xl">{title}</h1>
          {subtitle && (
            <>
              <details className="group sm:hidden">
                <summary className="flex py-3 cursor-pointer list-none items-center text-sm text-dim [&::-webkit-details-marker]:hidden">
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
            <SceneArt id={universe} />
          </svg>
          <ScenePhoto name={universe} />
          <span className="sr-only">{SCENE_NOTE}</span>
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
  if (variant === 'functional') {
    // Administration : bandeau illustré discret quand une scène existe (fonds originaux 13.7), sinon l'en-tête texte d'origine.
    const fphoto = scene ? SCENE_PHOTOS[scene] : undefined;
    return (
      <header
        className={`flex flex-wrap items-end justify-between gap-x-6 gap-y-2${fphoto ? ' hero min-h-28 px-4 py-4 sm:min-h-40 sm:px-8 sm:py-6' : ' border-b border-white/5 pb-5'}`}
      >
        {fphoto && scene && <ScenePhoto name={scene} />}
        {fphoto && icon && (
          <GameIcon id={icon} size={88} className="pointer-events-none absolute bottom-4 right-8 z-10 hidden drop-shadow-2xl lg:block" />
        )}
        <div className="relative min-w-0">
          <p className="text-xs font-medium text-muted">{eyebrow ?? u.label}</p>
          <h1 className="display mt-1 text-balance text-2xl sm:text-3xl">{title}</h1>
          {/* Téléphone : pas de second dépliant ici, le bandeau d'aide (AdminGuide) explique déjà la page. */}
          {subtitle && <p className="mt-2 hidden max-w-2xl text-pretty text-sm text-dim sm:block">{subtitle}</p>}
        </div>
        {actions}
      </header>
    );
  }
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
              <summary className="flex py-3 cursor-pointer list-none items-center text-sm text-dim [&::-webkit-details-marker]:hidden">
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
  // compact : si une vraie illustration existe pour l'univers (ordinateur et téléphone), l'en-tête devient un bandeau `hero`
  // (texte à gauche sur la zone calme de l'image, sujet à droite) ; sinon rien ne change.
  const photo = scene ? SCENE_PHOTOS[scene] : undefined;
  return (
    <header
      className={`flex flex-wrap items-end justify-between gap-x-6 gap-y-3${photo ? ' hero min-h-24 px-4 py-3 sm:min-h-48 sm:px-8 sm:py-8' : ''}`}
    >
      {photo && scene && <ScenePhoto name={scene} />}
      {photo && icon && (
        <GameIcon id={icon} size={96} className="pointer-events-none absolute bottom-5 right-8 z-10 hidden drop-shadow-2xl lg:block" />
      )}
      <div className="min-w-0">
        <div className="hidden sm:block">{chip}</div>
        <h1 className="display text-balance text-2xl sm:mt-2 sm:text-4xl">{title}</h1>
        {subtitle && (
          <>
            {/* Téléphone : le sous-titre est replié (jamais supprimé) pour que le contenu démarre tout de suite. */}
            <details className="group mt-1 sm:hidden">
              <summary className="flex py-3 cursor-pointer list-none items-center gap-1 text-sm text-dim [&::-webkit-details-marker]:hidden">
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
      {scene && !photo && (
        <div className="scene-side relative hidden h-24 w-80 lg:block" style={{ color: 'var(--u)' }} aria-hidden="true">
          <svg viewBox="0 70 640 230" preserveAspectRatio="xMidYMax slice" className="absolute inset-0 size-full" focusable="false">
            <SceneArt id={scene as SceneId} />
          </svg>
        </div>
      )}
    </header>
  );
}
