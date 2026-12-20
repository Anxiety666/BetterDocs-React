import Link from 'next/link';
import type { Appearance, CosmeticView } from '@robrun/core/src/identity/service';
import { GameIcon } from '@/components/ui/game-icon';
import { LevelRing } from '@/components/ui/level-ring';
import { MemberAvatar } from '@/components/member-avatar';
import { RARITY_STYLE } from '@/components/progression/trophy-art';

/**
 * Éléments d'identité réutilisables (phase 13.5) : cadre d'avatar, bannière et carte de joueur compacte. Ils n'affichent QUE ce que
 * l'appelant leur donne : la visibilité et la règle financière sont décidées côté serveur (`appearancesFor`), jamais ici.
 */
export function FramedAvatar({
  src,
  name,
  size = 48,
  frame,
  className = '',
}: {
  src: string;
  name: string;
  size?: number;
  frame: CosmeticView;
  className?: string;
}) {
  const w = size >= 64 ? 4 : 3;
  // Cadre à anneau illustré (13.6.1) : l'image détourée entoure l'avatar, dimensionnée d'après l'ouverture mesurée. Trop petit (< 40 px), le
  // détail n'est plus lisible : on retombe sur le contour CSS teinté (même teinte, même encombrement qu'un cadre simple).
  if (frame.frameStyle === 'ring' && frame.icon && frame.hole && size >= 40) {
    const outer = Math.round(size / frame.hole);
    const pad = Math.round((outer - size) / 2);
    return (
      <span
        className={`idf idf-ring ${className}`}
        data-style="ring"
        data-rarity={frame.rarity}
        data-frame={frame.id}
        style={{ ['--idf' as string]: frame.tint, padding: pad }}
      >
        <span className="idf-in idf-ring-in">
          <MemberAvatar src={src} size={size} name={name} />
        </span>
        <GameIcon id={frame.icon} size={outer} className="idf-ring-art" />
      </span>
    );
  }
  return (
    <span
      className={`idf ${className}`}
      data-style={frame.frameStyle === 'ring' ? 'plain' : (frame.frameStyle ?? 'plain')}
      data-rarity={frame.rarity}
      data-frame={frame.id}
      style={{ ['--idf' as string]: frame.tint, ['--idf-w' as string]: `${w}px` }}
    >
      <span className="idf-in">
        <MemberAvatar src={src} size={size} name={name} />
      </span>
      {frame.icon && size >= 56 && <GameIcon id={frame.icon} size={Math.round(size * 0.46)} className="idf-badge" />}
    </span>
  );
}

export function Banner({ banner, className = '', height = '6rem' }: { banner: CosmeticView; className?: string; height?: string }) {
  const scene = banner.scene ?? 'home';
  return (
    <div
      className={`idb ${className}`}
      style={{ height, ['--idb-tint' as string]: banner.tint }}
      data-banner={banner.id}
      aria-hidden="true"
    >
      <picture>
        <source media="(max-width: 640px)" srcSet={`/scenes/${scene}-tel.webp`} />
        {}
        <img
          src={`/scenes/${scene}.webp`}
          alt=""
          loading="lazy"
          decoding="async"
          style={{ objectPosition: banner.position ?? '50% 50%' }}
        />
      </picture>
    </div>
  );
}

export interface PlayerCardData {
  name: string;
  username?: string | null;
  avatarUrl: string;
  appearance: Appearance;
  level?: number | null;
  band?: string | null;
  emblemId?: string | null;
  title?: string | null;
  ratio?: number | null;
  /** Texte libre, déjà nettoyé côté serveur : affiché comme TEXTE (React l'échappe), jamais comme HTML. */
  bio?: string | null;
  badge?: string | null;
}

/**
 * Carte de joueur. `row` : ligne (classements, opérations, escouades) ; `compact` : annuaire ; `full` : profil.
 * `href` : la carte entière devient un lien (zone de clic ≥ 44 px) ; sinon c'est un simple bloc.
 */
export function PlayerCard({
  data,
  variant = 'compact',
  href,
  children,
  labelledBy,
}: {
  data: PlayerCardData;
  variant?: 'row' | 'compact' | 'full';
  href?: string;
  children?: React.ReactNode;
  labelledBy?: string;
}) {
  const a = data.appearance;
  const size = variant === 'full' ? 88 : variant === 'compact' ? 56 : 36;
  const style = { ['--acc' as string]: a.accent.tint, ['--rar' as string]: RARITY_STYLE[a.frame.rarity].glow } as React.CSSProperties;
  const lvl =
    typeof data.level === 'number' ? (
      <span className="pc-lvl">
        {data.emblemId && (
          <GameIcon id={data.emblemId} size={variant === 'row' ? 20 : 26} label={data.band ? `Écusson ${data.band}` : undefined} />
        )}
        {variant === 'row' ? (
          <>
            Niv. <strong>{data.level}</strong>
          </>
        ) : (
          <LevelRing level={data.level} size={variant === 'full' ? 56 : 44} showGrade={variant === 'full'} />
        )}
        {variant !== 'row' && data.band ? <span className="text-muted">· {data.band}</span> : null}
      </span>
    ) : null;
  const title = data.title ? <span className="pc-title">{data.title}</span> : null;

  if (variant === 'row') {
    const inner = (
      <>
        <FramedAvatar src={data.avatarUrl} name={data.name} size={size} frame={a.frame} />
        <span className="min-w-0 flex-1">
          <span className="pc-name block truncate text-sm">{data.name}</span>
          {title}
        </span>
        {lvl}
        {children}
      </>
    );
    const cls = 'pc flex-row items-center gap-3 px-3 py-2';
    return href ? (
      <Link href={href} className={`${cls} min-h-11`} style={style} aria-labelledby={labelledBy}>
        {inner}
      </Link>
    ) : (
      <div className={cls} style={style}>
        {inner}
      </div>
    );
  }

  const body = (
    <>
      {variant === 'full' ? (
        <Banner banner={a.banner} height="7rem" />
      ) : (
        <span aria-hidden="true" style={{ height: 4, background: a.accent.tint, display: 'block' }} />
      )}
      <div className={`flex flex-col gap-2 ${variant === 'full' ? 'px-5 pb-5' : 'p-4'}`}>
        <div className={`flex items-end gap-3 ${variant === 'full' ? '-mt-11' : ''}`}>
          <FramedAvatar src={data.avatarUrl} name={data.name} size={size} frame={a.frame} />
          {data.badge && <span className="chip mb-1">{data.badge}</span>}
        </div>
        <div className="min-w-0">
          <p className={`pc-name ${variant === 'full' ? 'text-2xl' : 'text-base'}`}>{data.name}</p>
          {data.username && <p className="truncate text-xs text-dim">@{data.username}</p>}
        </div>
        {title}
        {lvl}
        {typeof data.ratio === 'number' && (
          <div
            className="pc-xp"
            role="progressbar"
            aria-label="Progression vers le niveau suivant"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(data.ratio * 100)}
          >
            <span style={{ width: `${Math.round(data.ratio * 100)}%` }} />
          </div>
        )}
        {data.bio && <p className="pc-bio">{data.bio}</p>}
        {children}
      </div>
    </>
  );
  return href ? (
    <Link href={href} className="pc h-full" style={style} aria-labelledby={labelledBy}>
      {body}
    </Link>
  ) : (
    <div className="pc" style={style}>
      {body}
    </div>
  );
}
