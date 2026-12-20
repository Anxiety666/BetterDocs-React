'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Appearance, Collection, CosmeticDto, CosmeticView } from '@robrun/core/src/identity/service';
import {
  BIO_MAX,
  DEFAULT_ACCENT,
  DEFAULT_BANNER,
  DEFAULT_FRAME,
  KIND_USE,
  MAX_SHORTCUTS,
  MAX_UNIVERSES,
  UNIVERSE_IDS,
  type CosmeticKind,
  type IdentityPrefs,
} from '@robrun/core/src/identity/catalog';
import { api } from '@/lib/client-api';
import { IDENTITY_TAB_ICON, LEVEL_EMBLEM_BY_BAND, MEDAL_ICON, REWARD_ICON, TITLE_ICON, TROPHY_ICON } from '@/lib/premium-art';
import { UNIVERSES, type UniverseId } from '@/lib/universe';
import { useFeedback } from '../feedback';
import { GameIcon } from '../ui/game-icon';
import { useScrollHints } from '../ui/scroll-rail';
import { RARITY_STYLE } from '../progression/trophy-art';
import { ExportPanel } from './export-panel';
import { applyPrefsToDocument } from './prefs-seed';
import { FramedAvatar, Banner, PlayerCard } from './player-card';

export interface AtelierMe {
  name: string;
  username: string;
  avatarUrl: string;
  level: number;
  band: string;
  emblemId: string;
  ratio: number;
}
interface Draft {
  banner: string;
  frame: string;
  accent: string;
  title: string | null;
  showcase: string[];
  bio: string;
  prefs: IdentityPrefs;
}
type Tab = 'apparence' | 'collection' | 'preferences' | 'export';
const TABS: { id: Tab; label: string }[] = [
  { id: 'apparence', label: 'Apparence' },
  { id: 'collection', label: 'Collection' },
  { id: 'preferences', label: 'Préférences' },
  { id: 'export', label: 'Exporter ma carte' },
];
const RANK = { COMMON: 0, UNCOMMON: 1, RARE: 2, EPIC: 3, LEGENDARY: 4 } as const;
const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
const dayFmt = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' });

const toView = (i: CosmeticDto): CosmeticView => ({
  id: i.id,
  label: i.label,
  rarity: i.rarity,
  tint: i.tint,
  icon: i.icon,
  frameStyle: i.frameStyle,
  hole: i.hole,
  scene: i.scene,
  position: i.position,
});
const draftOf = (c: Collection): Draft => ({
  banner: c.equipped.banner,
  frame: c.equipped.frame,
  accent: c.equipped.accent,
  title: c.equipped.title,
  showcase: c.equipped.showcase,
  bio: c.bio,
  prefs: c.prefs,
});
const same = (a: Draft, b: Draft) => JSON.stringify(a) === JSON.stringify(b);

/** Icône de présentation d'un élément de collection (jamais de donnée secrète : un secret verrouillé n'a ni icône ni teinte propres). */
function Art({ item, me }: { item: CosmeticDto; me: AtelierMe }) {
  const locked = item.locked;
  switch (item.kind) {
    case 'frame':
      return <FramedAvatar src={me.avatarUrl} name={me.name} size={44} frame={toView(item)} />;
    case 'banner':
      return <Banner banner={toView(item)} height="3rem" className="w-full rounded-md" />;
    case 'accent':
      return <span className="cz-swatch" style={{ background: item.tint }} aria-hidden="true" />;
    case 'title':
      return <GameIcon id={TITLE_ICON[item.rarity]} size={44} />;
    case 'emblem':
      return <GameIcon id={LEVEL_EMBLEM_BY_BAND[Number(item.id.slice(7))] ?? 'niveau-1'} size={44} />;
    case 'medal':
      return <GameIcon id={MEDAL_ICON[item.rarity]} size={44} />;
    case 'trophy':
      return <GameIcon id={locked && item.secret ? REWARD_ICON.key : TROPHY_ICON[item.rarity]} size={44} />;
    case 'seasonal':
    case 'special':
    default:
      return <GameIcon id={item.icon ?? REWARD_ICON.token} size={44} />;
  }
}

export function AtelierApp({
  csrf,
  collection,
  me,
  pages,
  initialTab,
}: {
  csrf: string;
  collection: Collection;
  me: AtelierMe;
  pages: { href: string; label: string }[];
  initialTab?: string;
}) {
  const fb = useFeedback();
  const [saved, setSaved] = useState<Draft>(() => draftOf(collection));
  const [draft, setDraft] = useState<Draft>(() => draftOf(collection));
  const [version, setVersion] = useState(collection.version);
  const [tab, setTab] = useState<Tab>(TABS.some((t) => t.id === initialTab) ? (initialTab as Tab) : 'apparence');
  const [busy, setBusy] = useState(false);
  const [stale, setStale] = useState(false);
  const dirty = !same(draft, saved);
  const tabs = useRef<HTMLDivElement>(null);
  useScrollHints(tabs, '[aria-selected="true"]');

  const byId = useMemo(() => new Map(collection.items.map((i) => [i.id, i])), [collection.items]);
  const get = (id: string) => byId.get(id);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => ({ ...d, [k]: v }));

  async function save() {
    setBusy(true);
    const orNull = (v: string, def: string) => (v === def ? null : v);
    const body: Record<string, unknown> = { expectedVersion: version };
    if (draft.banner !== saved.banner) body.banner = orNull(draft.banner, DEFAULT_BANNER);
    if (draft.frame !== saved.frame) body.frame = orNull(draft.frame, DEFAULT_FRAME);
    if (draft.accent !== saved.accent) body.accent = orNull(draft.accent, DEFAULT_ACCENT);
    if (draft.title !== saved.title) body.title = draft.title;
    if (draft.showcase.join('|') !== saved.showcase.join('|')) body.showcase = draft.showcase;
    if (draft.bio !== saved.bio) body.bio = draft.bio;
    if (JSON.stringify(draft.prefs) !== JSON.stringify(saved.prefs)) body.prefs = draft.prefs;
    const r = await api<{ version: number }>('/api/identity', csrf, { method: 'PUT', json: body });
    setBusy(false);
    if (r.ok) {
      setVersion(r.data.version);
      setSaved(draft);
      setStale(false);
      applyPrefsToDocument(draft.prefs);
      fb.success('Apparence enregistrée.');
      return;
    }
    if (r.status === 409) setStale(true);
    fb.error(r.message);
  }
  const cancel = () => {
    setDraft(saved);
    fb.info('Modifications annulées.');
  };
  const toDefault = () => {
    setDraft((d) => ({ ...d, banner: DEFAULT_BANNER, frame: DEFAULT_FRAME, accent: DEFAULT_ACCENT, title: null }));
    fb.info('Apparence par défaut appliquée à l’aperçu. Enregistrez pour la conserver.');
  };

  const appearance: Appearance = {
    frame: toView(get(draft.frame) ?? get(DEFAULT_FRAME)!),
    banner: toView(get(draft.banner) ?? get(DEFAULT_BANNER)!),
    accent: { id: draft.accent, label: get(draft.accent)?.label ?? '', tint: get(draft.accent)?.tint ?? '#ec6b5e' },
    bio: draft.bio,
  };
  const titleLabel = draft.title ? (get(`title:${draft.title}`)?.label ?? null) : null;

  const unlocked = (kind: CosmeticKind) => collection.items.filter((i) => i.kind === kind && i.equippable);
  const lockedCount = (kind: CosmeticKind) => collection.items.filter((i) => i.kind === kind && i.locked).length;

  function tile(item: CosmeticDto, on: boolean, pick: () => void) {
    return (
      <button
        key={item.id}
        type="button"
        className="cz-tile"
        aria-pressed={on}
        style={{ ['--rar' as string]: RARITY_STYLE[item.rarity].glow }}
        onClick={pick}
      >
        <span className="cz-art">
          <Art item={item} me={me} />
        </span>
        <span className="text-sm font-medium leading-tight">{item.label}</span>
        <span className="text-xs text-dim">{RARITY_STYLE[item.rarity].label}</span>
      </button>
    );
  }
  const more = (kind: CosmeticKind) =>
    lockedCount(kind) > 0 && (
      <button type="button" className="btn-quiet mt-2 min-h-11 text-sm" onClick={() => setTab('collection')}>
        {lockedCount(kind)} à débloquer : voir la collection
      </button>
    );

  const owned = collection.items.filter((i) => i.kind === 'trophy' && !i.locked);
  const toggleShowcase = (key: string) =>
    set('showcase', draft.showcase.includes(key) ? draft.showcase.filter((k) => k !== key) : [...draft.showcase, key].slice(0, 6));
  const move = (key: string, dir: -1 | 1) => {
    const a = [...draft.showcase];
    const i = a.indexOf(key);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= a.length) return;
    [a[i], a[j]] = [a[j]!, a[i]!];
    set('showcase', a);
  };
  const pageLabel = (href: string) => pages.find((p) => p.href === href)?.label ?? href;

  return (
    <div className="space-y-4" data-u="progress">
      {stale && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-crimson/40 bg-crimson/10 p-3 text-sm">
          <p className="flex-1">
            Votre apparence a été modifiée depuis un autre appareil. Rechargez la page pour repartir de la dernière version.
          </p>
          <button type="button" className="btn min-h-11" onClick={() => window.location.reload()}>
            Recharger
          </button>
        </div>
      )}
      <div className="at-grid">
        <aside className="at-preview" aria-label="Aperçu en direct">
          <div className="space-y-2">
            <p className="text-xs text-dim" id="at-prev-label">
              Aperçu en direct{dirty ? ' · non enregistré' : ''}
            </p>
            <PlayerCard
              variant="full"
              labelledBy={undefined}
              data={{
                name: me.name,
                username: me.username,
                avatarUrl: me.avatarUrl,
                appearance,
                level: me.level,
                band: me.band,
                emblemId: me.emblemId,
                title: titleLabel,
                ratio: me.ratio,
                bio: draft.bio || null,
              }}
            />
            <p className="hidden text-xs text-muted lg:block">
              Les autres membres voient cette carte seulement si votre fiche est visible pour le clan (page PROGRESSION).
            </p>
          </div>
        </aside>

        <div className="min-w-0 space-y-4">
          <div className="relative">
            <div
              ref={tabs}
              role="tablist"
              aria-label="Sections de l’atelier"
              className="prog-tabs scroll-rail"
              onKeyDown={(e) => {
                const i = TABS.findIndex((t) => t.id === tab);
                const n = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : null;
                if (n === null) return;
                e.preventDefault();
                const next = TABS[(n + TABS.length) % TABS.length]!;
                setTab(next.id);
                document.getElementById(`at-tab-${next.id}`)?.focus();
              }}
            >
              {TABS.map((t) => (
                <button
                  key={t.id}
                  id={`at-tab-${t.id}`}
                  role="tab"
                  type="button"
                  aria-selected={tab === t.id}
                  aria-controls={`at-panel-${t.id}`}
                  tabIndex={tab === t.id ? 0 : -1}
                  onClick={() => setTab(t.id)}
                  className="prog-tab"
                >
                  <GameIcon id={IDENTITY_TAB_ICON[t.id]} size={20} className="mr-1.5 inline-block align-text-bottom" />
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {tab === 'apparence' && (
            <div role="tabpanel" id="at-panel-apparence" aria-labelledby="at-tab-apparence" className="space-y-6">
              <section aria-labelledby="at-banner" className="space-y-2">
                <h2 id="at-banner" className="sec-title">
                  Bannière
                </h2>
                <div className="cz-grid">{unlocked('banner').map((i) => tile(i, draft.banner === i.id, () => set('banner', i.id)))}</div>
                {more('banner')}
              </section>
              <section aria-labelledby="at-frame" className="space-y-2">
                <h2 id="at-frame" className="sec-title">
                  Cadre d’avatar
                </h2>
                <div className="cz-grid">{unlocked('frame').map((i) => tile(i, draft.frame === i.id, () => set('frame', i.id)))}</div>
                {more('frame')}
              </section>
              <section aria-labelledby="at-accent" className="space-y-2">
                <h2 id="at-accent" className="sec-title">
                  Couleur d’accent
                </h2>
                <div className="cz-grid">{unlocked('accent').map((i) => tile(i, draft.accent === i.id, () => set('accent', i.id)))}</div>
                {more('accent')}
              </section>
              <section aria-labelledby="at-title" className="space-y-2">
                <h2 id="at-title" className="sec-title">
                  Titre honorifique
                </h2>
                <p className="text-sm text-dim">Un titre est honorifique : il ne change ni votre grade ni vos permissions.</p>
                <div className="cz-grid">
                  <button type="button" className="cz-tile" aria-pressed={draft.title === null} onClick={() => set('title', null)}>
                    <span className="cz-art text-2xl text-muted" aria-hidden="true">
                      –
                    </span>
                    <span className="text-sm font-medium">Aucun titre</span>
                  </button>
                  {unlocked('title').map((i) => tile(i, draft.title === i.id.slice(6), () => set('title', i.id.slice(6))))}
                </div>
                {more('title')}
              </section>
              <section aria-labelledby="at-show" className="space-y-2">
                <h2 id="at-show" className="sec-title">
                  Vitrine de trophées
                </h2>
                <p className="text-sm text-dim">Jusqu’à 6 trophées, dans l’ordre choisi. Seuls vos trophées obtenus peuvent y figurer.</p>
                {draft.showcase.length > 0 && (
                  <ol className="space-y-1" aria-label="Ordre de la vitrine">
                    {draft.showcase.map((k, i) => (
                      <li key={k} className="flex items-center gap-2 rounded-lg border border-line px-2 py-1 text-sm">
                        <span className="w-5 text-center text-dim">{i + 1}</span>
                        <span className="min-w-0 flex-1 truncate">{get(`trophy:${k}`)?.label ?? k}</span>
                        <button
                          type="button"
                          className="btn min-h-11 min-w-11"
                          aria-label={`Monter ${get(`trophy:${k}`)?.label ?? k}`}
                          disabled={i === 0}
                          onClick={() => move(k, -1)}
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          className="btn min-h-11 min-w-11"
                          aria-label={`Descendre ${get(`trophy:${k}`)?.label ?? k}`}
                          disabled={i === draft.showcase.length - 1}
                          onClick={() => move(k, 1)}
                        >
                          ↓
                        </button>
                      </li>
                    ))}
                  </ol>
                )}
                {owned.length === 0 ? (
                  <p className="text-sm text-dim">Aucun trophée obtenu pour l’instant. Ils apparaîtront ici dès votre premier palier.</p>
                ) : (
                  <div className="cz-grid">
                    {owned.map((i) => {
                      const key = i.id.slice(7);
                      return tile(i, draft.showcase.includes(key), () => toggleShowcase(key));
                    })}
                  </div>
                )}
              </section>
              <section aria-labelledby="at-bio" className="space-y-2">
                <h2 id="at-bio" className="sec-title">
                  Devise
                </h2>
                <label htmlFor="at-bio-in" className="label">
                  Une phrase affichée sur votre carte
                </label>
                <textarea
                  id="at-bio-in"
                  className="input min-h-24 w-full"
                  maxLength={BIO_MAX}
                  value={draft.bio}
                  onChange={(e) => set('bio', e.target.value)}
                  aria-describedby="at-bio-help"
                />
                <p id="at-bio-help" className="text-xs text-muted">
                  {[...draft.bio].length}/{BIO_MAX} · texte brut : les liens et les mentions sont refusés. Votre présentation détaillée se
                  modifie dans « Mon profil ».
                </p>
              </section>
            </div>
          )}

          {tab === 'collection' && (
            <div role="tabpanel" id="at-panel-collection" aria-labelledby="at-tab-collection">
              <CollectionGallery collection={collection} me={me} draft={draft} onEquip={(i) => equip(i)} />
            </div>
          )}

          {tab === 'export' && (
            <div role="tabpanel" id="at-panel-export" aria-labelledby="at-tab-export">
              <ExportPanel dirty={dirty} />
            </div>
          )}

          {tab === 'preferences' && (
            <div role="tabpanel" id="at-panel-preferences" aria-labelledby="at-tab-preferences" className="space-y-6">
              <p className="text-sm text-dim">
                Ces préférences vous suivent sur tous vos appareils. Elles ne changent ni vos permissions ni la configuration du clan.
              </p>
              <fieldset className="space-y-2">
                <legend className="sec-title">Présentation</legend>
                {(
                  [
                    ['detailed', 'Détaillée', 'Cartes complètes, galerie aérée.'],
                    ['compact', 'Compacte', 'Plus d’éléments à l’écran, cartes resserrées.'],
                  ] as const
                ).map(([v, l, d]) => (
                  <label key={v} className="flex min-h-11 items-start gap-3 rounded-lg border border-line p-3 text-sm">
                    <input
                      type="radio"
                      name="density"
                      className="mt-1"
                      checked={draft.prefs.density === v}
                      onChange={() => set('prefs', { ...draft.prefs, density: v })}
                    />
                    <span>
                      <span className="block font-medium">{l}</span>
                      <span className="text-dim">{d}</span>
                    </span>
                  </label>
                ))}
              </fieldset>
              <fieldset className="space-y-2">
                <legend className="sec-title">Animations</legend>
                {(
                  [
                    [null, 'Suivre mon système', 'Respecte le réglage « réduire les animations » de votre appareil.'],
                    [true, 'Réduire les animations', 'Supprime les transitions et les mouvements décoratifs.'],
                    [false, 'Garder les animations légères', 'Conserve les transitions courtes du site.'],
                  ] as const
                ).map(([v, l, d]) => (
                  <label key={String(v)} className="flex min-h-11 items-start gap-3 rounded-lg border border-line p-3 text-sm">
                    <input
                      type="radio"
                      name="motion"
                      className="mt-1"
                      checked={draft.prefs.reduceMotion === v}
                      onChange={() => set('prefs', { ...draft.prefs, reduceMotion: v })}
                    />
                    <span>
                      <span className="block font-medium">{l}</span>
                      <span className="text-dim">{d}</span>
                    </span>
                  </label>
                ))}
              </fieldset>
              <fieldset className="space-y-2">
                <legend className="sec-title">Univers favoris</legend>
                <p className="text-sm text-dim">
                  Jusqu’à {MAX_UNIVERSES} univers, mis en avant dans l’ordre choisi. Aucun droit n’est ajouté.
                </p>
                <div className="flex flex-wrap gap-2">
                  {UNIVERSE_IDS.map((u) => {
                    const on = draft.prefs.universes.includes(u);
                    const full = !on && draft.prefs.universes.length >= MAX_UNIVERSES;
                    return (
                      <label key={u} className={`btn min-h-11 cursor-pointer ${on ? 'btn-primary' : ''} ${full ? 'opacity-50' : ''}`}>
                        <input
                          type="checkbox"
                          className="sr-only"
                          checked={on}
                          disabled={full}
                          onChange={() =>
                            set('prefs', {
                              ...draft.prefs,
                              universes: on ? draft.prefs.universes.filter((x) => x !== u) : [...draft.prefs.universes, u],
                            })
                          }
                        />
                        {UNIVERSES[u as UniverseId].label}
                      </label>
                    );
                  })}
                </div>
              </fieldset>
              <fieldset className="space-y-2">
                <legend className="sec-title">Raccourcis favoris</legend>
                <p className="text-sm text-dim">
                  Jusqu’à {MAX_SHORTCUTS} pages, dans l’ordre choisi. Seules les pages que votre rôle autorise sont proposées.
                </p>
                {draft.prefs.shortcuts.length > 0 && (
                  <ol className="space-y-1" aria-label="Ordre des raccourcis">
                    {draft.prefs.shortcuts.map((h, i) => (
                      <li key={h} className="flex items-center gap-2 rounded-lg border border-line px-2 py-1 text-sm">
                        <span className="min-w-0 flex-1 truncate">{pageLabel(h)}</span>
                        <button
                          type="button"
                          className="btn min-h-11 min-w-11"
                          aria-label={`Monter ${pageLabel(h)}`}
                          disabled={i === 0}
                          onClick={() => {
                            const a = [...draft.prefs.shortcuts];
                            [a[i - 1], a[i]] = [a[i]!, a[i - 1]!];
                            set('prefs', { ...draft.prefs, shortcuts: a });
                          }}
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          className="btn min-h-11 min-w-11"
                          aria-label={`Descendre ${pageLabel(h)}`}
                          disabled={i === draft.prefs.shortcuts.length - 1}
                          onClick={() => {
                            const a = [...draft.prefs.shortcuts];
                            [a[i + 1], a[i]] = [a[i]!, a[i + 1]!];
                            set('prefs', { ...draft.prefs, shortcuts: a });
                          }}
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          className="btn min-h-11 min-w-11"
                          aria-label={`Retirer ${pageLabel(h)}`}
                          onClick={() => set('prefs', { ...draft.prefs, shortcuts: draft.prefs.shortcuts.filter((x) => x !== h) })}
                        >
                          ✕
                        </button>
                      </li>
                    ))}
                  </ol>
                )}
                <label htmlFor="at-sc-add" className="label">
                  Ajouter une page
                </label>
                <select
                  id="at-sc-add"
                  className="input min-h-11 w-full"
                  value=""
                  disabled={draft.prefs.shortcuts.length >= MAX_SHORTCUTS}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v) set('prefs', { ...draft.prefs, shortcuts: [...draft.prefs.shortcuts, v] });
                  }}
                >
                  <option value="">Choisir une page…</option>
                  {pages
                    .filter((p) => !draft.prefs.shortcuts.includes(p.href))
                    .map((p) => (
                      <option key={p.href} value={p.href}>
                        {p.label}
                      </option>
                    ))}
                </select>
              </fieldset>
            </div>
          )}
        </div>
      </div>

      <div className="at-bar" data-clean={dirty ? undefined : 'true'} role="region" aria-label="Enregistrement de l’apparence">
        <p className="min-w-0 flex-1 text-sm" aria-live="polite">
          {dirty ? 'Modifications non enregistrées' : 'Tout est enregistré'}
        </p>
        <button type="button" className="btn min-h-11" onClick={toDefault} disabled={busy}>
          Apparence par défaut
        </button>
        {dirty && (
          <>
            <button type="button" className="btn min-h-11" onClick={cancel} disabled={busy}>
              Annuler
            </button>
            <button type="button" className="btn btn-primary min-h-11" onClick={() => void save()} disabled={busy}>
              {busy ? 'Enregistrement…' : 'Enregistrer'}
            </button>
          </>
        )}
      </div>
    </div>
  );

  function equip(i: CosmeticDto) {
    if (i.kind === 'banner') set('banner', i.id);
    else if (i.kind === 'frame') set('frame', i.id);
    else if (i.kind === 'accent') set('accent', i.id);
    else if (i.kind === 'title') set('title', i.id.slice(6));
    fb.info(`« ${i.label} » ajouté à l’aperçu. Enregistrez pour le conserver.`);
  }
}

// ------------------------------------------------------------------------------------------------------------------ collection
function CollectionGallery({
  collection,
  me,
  draft,
  onEquip,
}: {
  collection: Collection;
  me: AtelierMe;
  draft: Draft;
  onEquip: (i: CosmeticDto) => void;
}) {
  const [kind, setKind] = useState<CosmeticKind | 'all'>('all');
  const [state, setState] = useState<'all' | 'unlocked' | 'locked'>('all');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'rarete' | 'obtention' | 'progression'>('rarete');
  const kinds = Object.keys(collection.labels) as CosmeticKind[];
  const items = useMemo(() => {
    const needle = norm(q.trim());
    const list = collection.items.filter(
      (i) =>
        (kind === 'all' || i.kind === kind) &&
        (state === 'all' || (state === 'locked' ? i.locked : !i.locked)) &&
        (!needle || norm(`${i.label} ${i.description}`).includes(needle)),
    );
    const t = (i: CosmeticDto) => (i.unlockedAt ? Date.parse(i.unlockedAt) : 0);
    return [...list].sort((a, b) => {
      if (sort === 'obtention') return t(b) - t(a) || RANK[b.rarity] - RANK[a.rarity];
      if (sort === 'progression')
        return (
          (b.progress?.percent ?? (b.locked ? -1 : 101)) - (a.progress?.percent ?? (a.locked ? -1 : 101)) || RANK[b.rarity] - RANK[a.rarity]
        );
      return RANK[b.rarity] - RANK[a.rarity] || a.label.localeCompare(b.label, 'fr');
    });
  }, [collection.items, kind, state, q, sort]);
  const isOn = (i: CosmeticDto) =>
    i.id === draft.banner ||
    i.id === draft.frame ||
    i.id === draft.accent ||
    i.id === `title:${draft.title}` ||
    draft.showcase.includes(i.id.slice(7));
  // Les trois récompenses visibles les plus avancées (secrets exclus : leur progression n'est jamais montrée).
  const next = useMemo(
    () =>
      collection.items
        .filter((i) => i.locked && !i.secret && !i.retired && i.progress && i.progress.percent > 0 && i.condition)
        .sort((a, b) => b.progress!.percent - a.progress!.percent)
        .slice(0, 3),
    [collection.items],
  );
  const total = collection.items.length;
  const got = collection.items.filter((i) => !i.locked).length;

  return (
    <div className="space-y-3">
      <p className="text-sm text-dim">
        <strong className="text-fg">{got}</strong> sur {total} éléments débloqués. Chaque élément se débloque par un accomplissement réel :
        aucun achat, aucun tirage au sort.
      </p>
      {next.length > 0 && (
        <section aria-labelledby="co-next" className="card space-y-2 p-3">
          <h3 id="co-next" className="text-sm font-medium">
            Prochains déblocages
          </h3>
          <ul className="grid gap-2 sm:grid-cols-3">
            {next.map((i) => (
              <li key={i.id} className="rounded-lg border border-line p-2 text-sm">
                <span className="font-medium">{i.label}</span>
                <span className="block text-xs text-dim">{i.condition}</span>
                <span className="mt-1 block text-xs tabular-nums text-fg">
                  {i.progress!.value} / {i.progress!.target} · {Math.round(i.progress!.percent)} %
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {kind !== 'all' && <p className="text-sm text-dim">{KIND_USE[kind]}</p>}
      <div className="flex flex-wrap gap-2" role="group" aria-label="Catégories">
        <button
          type="button"
          className={`btn min-h-11 ${kind === 'all' ? 'btn-primary' : ''}`}
          aria-pressed={kind === 'all'}
          onClick={() => setKind('all')}
        >
          Tout
        </button>
        {kinds.map((k) => (
          <button
            key={k}
            type="button"
            className={`btn min-h-11 ${kind === k ? 'btn-primary' : ''}`}
            aria-pressed={kind === k}
            onClick={() => setKind(k)}
          >
            {collection.labels[k]}{' '}
            <span className="text-xs opacity-70">
              {collection.counts[k].unlocked}/{collection.counts[k].total}
            </span>
          </button>
        ))}
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        <div>
          <label htmlFor="cz-q" className="label">
            Rechercher
          </label>
          <input
            id="cz-q"
            type="search"
            className="input min-h-11 w-full"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Nom ou description"
          />
        </div>
        <div>
          <label htmlFor="cz-state" className="label">
            Afficher
          </label>
          <select id="cz-state" className="input min-h-11 w-full" value={state} onChange={(e) => setState(e.target.value as typeof state)}>
            <option value="all">Tous</option>
            <option value="unlocked">Débloqués</option>
            <option value="locked">À débloquer</option>
          </select>
        </div>
        <div>
          <label htmlFor="cz-sort" className="label">
            Trier par
          </label>
          <select id="cz-sort" className="input min-h-11 w-full" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
            <option value="rarete">Rareté</option>
            <option value="obtention">Date d’obtention</option>
            <option value="progression">Progression</option>
          </select>
        </div>
      </div>
      <p className="sr-only" role="status" aria-live="polite">
        {items.length} élément{items.length > 1 ? 's' : ''} affiché{items.length > 1 ? 's' : ''}
      </p>
      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line p-6 text-center text-sm text-dim">
          Aucun élément ne correspond. Essayez une autre catégorie ou effacez la recherche.
        </p>
      ) : (
        <ul className="cz-grid">
          {items.map((i) => (
            <li key={i.id} className="contents">
              <div
                className="cz-tile"
                data-locked={i.locked}
                data-on={isOn(i)}
                style={{ ['--rar' as string]: RARITY_STYLE[i.rarity].glow }}
              >
                <span className="cz-art">
                  <Art item={i} me={me} />
                </span>
                <span className="text-sm font-medium leading-tight">{i.label}</span>
                <span className="flex flex-wrap gap-x-2 text-xs text-dim">
                  <span>{RARITY_STYLE[i.rarity].label}</span>
                  <span>{i.locked ? 'Verrouillé' : isOn(i) ? 'Équipé' : 'Débloqué'}</span>
                </span>
                <span className="text-xs text-dim">{i.locked && i.secret ? 'Les conditions sont cachées.' : i.description}</span>
                {i.condition && i.locked && <span className="text-xs text-muted">{i.condition}</span>}
                {i.progress && (
                  <span className="space-y-1">
                    <span
                      className="cz-bar block"
                      role="progressbar"
                      aria-label={`Progression : ${i.label}`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={i.progress.percent}
                    >
                      <span style={{ width: `${i.progress.percent}%` }} />
                    </span>
                    <span className="text-xs text-muted">
                      {i.progress.value} / {i.progress.target}
                    </span>
                  </span>
                )}
                {i.unlockedAt && <span className="text-xs text-muted">Obtenu le {dayFmt.format(new Date(i.unlockedAt))}</span>}
                {i.retired && <span className="text-xs text-muted">Retiré par l’administration</span>}
                {i.equippable && (
                  <button type="button" className="btn mt-auto min-h-11 text-sm" onClick={() => onEquip(i)} disabled={isOn(i)}>
                    {isOn(i) ? 'Dans l’aperçu' : 'Essayer dans l’aperçu'}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
