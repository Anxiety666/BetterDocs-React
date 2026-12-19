import 'server-only';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createElement as h, type ReactElement } from 'react';
import { ImageResponse } from 'next/og';
import type { identity as idy } from '@robrun/core';
import { TROPHY_ICON } from '@/lib/premium-art';

/**
 * Rendu LOCAL de la carte de joueur exportable (phase 13.5.1) : aucune requête vers un service d'image externe. Seul l'avatar Discord,
 * si le membre l'a demandé, est lu depuis `cdn.discordapp.com` (hôte exact, 3 s, 1 Mo, repli sur l'initiale). Les illustrations du site
 * (WebP) sont converties en PNG par `sharp` (déjà fourni avec Next) ; sans `sharp`, la carte reste valide, sans illustrations.
 */
export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 600;
const AVATAR_HOST = 'cdn.discordapp.com';
const AVATAR_MAX = 1_000_000;

const PUBLIC_DIRS = [path.join(process.cwd(), 'public'), path.join(process.cwd(), 'apps', 'web', 'public')];

async function readPublic(rel: string): Promise<Buffer | null> {
  if (!/^[a-z0-9][a-z0-9/_.-]*$/.test(rel) || rel.includes('..')) return null;
  for (const dir of PUBLIC_DIRS) {
    try {
      return await readFile(path.join(dir, rel));
    } catch {
      /* essai suivant */
    }
  }
  return null;
}

async function toPng(buf: Buffer, width: number): Promise<string | null> {
  try {
    const sharp = (await import('sharp')).default;
    const out = await sharp(buf, { limitInputPixels: 4_000_000 }).resize({ width, withoutEnlargement: true }).png().toBuffer();
    return `data:image/png;base64,${out.toString('base64')}`;
  } catch {
    return null;
  }
}

async function localImage(rel: string, width: number): Promise<string | null> {
  const b = await readPublic(rel);
  return b ? toPng(b, width) : null;
}

/** Lit le corps en flux et abandonne dès que la limite est dépassée (un en-tête menteur ne remplit jamais la mémoire). */
async function readBounded(res: Response, max: number): Promise<Buffer | null> {
  const reader = res.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return total === 0 ? null : Buffer.concat(chunks);
}

/** Avatar Discord : hôte exact, https, délai et taille bornés, type image vérifié ; toute anomalie = pas d'avatar (initiale). */
export async function fetchAvatar(url: string | null): Promise<string | null> {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' || u.hostname !== AVATAR_HOST || u.username || u.password) return null;
    const res = await fetch(u, { redirect: 'error', signal: AbortSignal.timeout(3000), headers: { accept: 'image/png,image/jpeg' } });
    if (!res.ok) return null;
    const type = res.headers.get('content-type') ?? '';
    if (!/^image\/(png|jpeg|webp)/.test(type)) return null;
    const declared = Number(res.headers.get('content-length') ?? '0');
    if (Number.isFinite(declared) && declared > AVATAR_MAX) return null;
    const buf = await readBounded(res, AVATAR_MAX);
    if (!buf) return null;
    return await toPng(buf, 256);
  } catch {
    return null;
  }
}

let fontCache: ArrayBuffer | null | undefined;
async function loadFont(): Promise<ArrayBuffer | null> {
  if (fontCache !== undefined) return fontCache;
  try {
    const p = path.join(
      path.dirname(require.resolve('next/package.json')),
      'dist',
      'compiled',
      '@vercel',
      'og',
      'noto-sans-v27-latin-regular.ttf',
    );
    const b = await readFile(p);
    fontCache = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  } catch {
    fontCache = null;
  }
  return fontCache;
}

const RARITY_FR: Record<string, string> = {
  COMMON: 'Commun',
  UNCOMMON: 'Peu commun',
  RARE: 'Rare',
  EPIC: 'Épique',
  LEGENDARY: 'Légendaire',
};

export interface CardAssets {
  avatar: string | null;
  scene: string | null;
  emblem: string | null;
  trophies: (string | null)[];
}

export async function loadCardAssets(m: idy.ExportModel, avatar: string | null): Promise<CardAssets> {
  const [scene, emblem, trophies] = await Promise.all([
    m.banner?.scene ? localImage(`scenes/${m.banner.scene}.webp`, 1080) : Promise.resolve(null),
    localImage(`icons/${m.emblemId}-128.webp`, 128),
    Promise.all(m.trophies.map((t) => localImage(`icons/${TROPHY_ICON[t.rarity]}-96.webp`, 96))),
  ]);
  return { avatar, scene, emblem, trophies };
}

export async function renderCard(m: idy.ExportModel, a: CardAssets, brandName: string): Promise<ImageResponse> {
  const font = await loadFont();
  const tint = m.accent.tint;
  const ring = m.frame.tint;
  const ringW = !m.frame.frameStyle || m.frame.frameStyle === 'plain' ? 6 : 10;
  const initial = m.name.trim().charAt(0).toUpperCase() || '?';
  const box = (style: Record<string, string | number>, ...kids: (ReactElement | string | null | false)[]) =>
    h('div', { style: { display: 'flex', ...style } }, ...kids.filter((k) => k !== null && k !== false));
  const img = (src: string, w: number, hgt: number, style: Record<string, string | number> = {}) =>
    h('img', { src, alt: '', width: w, height: hgt, style });
  const label = (t: string) => box({ fontSize: 20, color: '#8d897f' }, t);

  const banner = box(
    { width: CARD_WIDTH, height: 210, background: `linear-gradient(120deg, ${tint}66, #101216)`, position: 'relative' },
    a.scene &&
      img(a.scene, CARD_WIDTH, 210, {
        position: 'absolute',
        left: 0,
        top: 0,
        width: CARD_WIDTH,
        height: 210,
        objectFit: 'cover',
        opacity: 0.85,
      }),
    box({
      position: 'absolute',
      left: 0,
      top: 0,
      width: CARD_WIDTH,
      height: 210,
      background: 'linear-gradient(180deg, #10121600, #101216ee)',
    }),
  );
  const inner = 184 - ringW * 2;
  const avatar = box(
    {
      position: 'absolute',
      left: 56,
      top: 112,
      width: 184,
      height: 184,
      borderRadius: 92,
      background: ring,
      alignItems: 'center',
      justifyContent: 'center',
    },
    box(
      {
        width: inner,
        height: inner,
        borderRadius: 92,
        background: '#1d2026',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        fontSize: 72,
      },
      a.avatar ? img(a.avatar, inner, inner, { objectFit: 'cover' }) : initial,
    ),
  );
  // Bloc d'identité positionné sous la bannière (jamais en flux : évite tout chevauchement avec spécialités et trophées).
  const identity = box(
    { position: 'absolute', left: 272, top: 214, flexDirection: 'column', width: 752 },
    box({ fontSize: 54, lineHeight: 1.1, color: '#ffffff' }, m.name),
    box(
      { alignItems: 'center', marginTop: 8, fontSize: 28, color: tint },
      a.emblem && img(a.emblem, 44, 44, { marginRight: 12 }),
      `Niveau ${m.level} · ${m.band}`,
      m.title &&
        box(
          { marginLeft: 20, fontSize: 22, color: '#d8d4cb' },
          box({ padding: '2px 14px', borderRadius: 16, border: `2px solid ${tint}` }, m.title),
        ),
    ),
    box(
      { marginTop: 12, width: 520, height: 10, borderRadius: 5, background: '#2a2d34' },
      box({ width: Math.round(520 * Math.min(1, Math.max(0, m.ratio))), height: 10, borderRadius: 5, background: tint }),
    ),
    m.bio && box({ marginTop: 10, fontSize: 22, color: '#b9b5ab' }, m.bio),
  );
  const specialties =
    m.specialties.length > 0 &&
    box(
      { flexDirection: 'column', width: 520 },
      label('Spécialités'),
      ...m.specialties
        .slice(0, 3)
        .map((s) =>
          box(
            { fontSize: 24, marginTop: 4 },
            h('span', { style: { color: tint, marginRight: 10 } }, s.label),
            h('span', { style: { color: '#d8d4cb' } }, s.detail),
          ),
        ),
    );
  const trophies =
    m.trophies.length > 0 &&
    box(
      { flexDirection: 'column', width: 400 },
      label('Trophées'),
      box(
        { marginTop: 10 },
        ...m.trophies.map((t, i) =>
          box(
            { flexDirection: 'column', alignItems: 'center', width: 96, marginRight: 8 },
            a.trophies[i] ? img(a.trophies[i], 72, 72) : box({ width: 72, height: 72, borderRadius: 36, border: `3px solid ${tint}` }),
            box({ fontSize: 15, color: '#b9b5ab', textAlign: 'center', marginTop: 4 }, RARITY_FR[t.rarity] ?? ''),
          ),
        ),
      ),
    );
  const middle = box(
    { position: 'absolute', left: 56, top: 392, width: 968, justifyContent: 'space-between' },
    specialties || box({}),
    trophies || box({}),
  );
  const footer = box(
    { position: 'absolute', left: 56, bottom: 24, width: 968, justifyContent: 'space-between', fontSize: 18, color: '#7d796f' },
    h('span', null, brandName),
    h('span', null, 'Carte de joueur · vue publique'),
  );
  const root = box(
    {
      width: CARD_WIDTH,
      height: CARD_HEIGHT,
      flexDirection: 'column',
      background: '#101216',
      color: '#f3f1ec',
      fontFamily: 'Noto Sans',
      position: 'relative',
    },
    banner,
    avatar,
    identity,
    middle,
    footer,
    box({ position: 'absolute', left: 0, bottom: 0, width: CARD_WIDTH, height: 6, background: tint }),
  );
  return new ImageResponse(root, {
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
    ...(font ? { fonts: [{ name: 'Noto Sans', data: font, weight: 400 as const, style: 'normal' as const }] } : {}),
  });
}
