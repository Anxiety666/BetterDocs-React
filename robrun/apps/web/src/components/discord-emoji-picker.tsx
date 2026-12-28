'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';

/** Sélecteur d'émojis du compositeur (13.7.6) : émojis courants par catégorie + émojis PERSONNALISÉS du serveur avec aperçu. */
export interface ServerEmoji {
  id: string;
  name: string;
  animated: boolean;
}

const GROUPS: { id: string; label: string; items: string[] }[] = [
  {
    id: 'courants',
    label: 'Courants',
    items: ['👍', '👎', '🎉', '🔥', '✅', '❌', '⚠️', '📣', '🛡️', '⚔️', '💬', '🙏', '👀', '❤️', '🚀', '📌', '⏰', '💯', '🤝', '👏'],
  },
  {
    id: 'visages',
    label: 'Visages',
    items: ['😀', '😄', '😂', '🙂', '😉', '😎', '🤔', '😅', '😢', '😡', '🥳', '😴', '🤯', '😬', '🫡', '🤗'],
  },
  {
    id: 'jeu',
    label: 'Jeu',
    items: ['🎯', '🏆', '🥇', '🥈', '🥉', '💰', '💎', '🔫', '💣', '🗡️', '🏹', '🚗', '🚁', '⛺', '🗺️', '🧭', '🔑', '📦', '🎒', '🧪'],
  },
  {
    id: 'symboles',
    label: 'Symboles',
    items: ['➕', '➖', '➡️', '⬆️', '⬇️', '🔔', '🔒', '🔓', '⭐', '✨', '🟢', '🟡', '🔴', '🔵', 'ℹ️', '❓', '❗', '♻️'],
  },
];
const CDN = 'https://cdn.discordapp.com/emojis';

export function EmojiPicker({ emojis, onPick }: { emojis: ServerEmoji[]; onPick: (text: string) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [tab, setTab] = useState<string>(emojis.length ? 'serveur' : 'courants');
  const root = useRef<HTMLDivElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (ev: MouseEvent) => {
      if (root.current && !root.current.contains(ev.target as Node)) setOpen(false);
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.code === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const needle = q.trim().toLowerCase();
  const server = useMemo(() => emojis.filter((x) => !needle || x.name.toLowerCase().includes(needle)), [emojis, needle]);
  const standard = useMemo(() => (tab === 'serveur' ? [] : (GROUPS.find((g) => g.id === tab)?.items ?? [])), [tab]);
  const tabs = [
    ...(emojis.length ? [{ id: 'serveur', label: `Serveur (${emojis.length})` }] : []),
    ...GROUPS.map((g) => ({ id: g.id, label: g.label })),
  ];

  return (
    <div ref={root} className="relative inline-block">
      <button
        type="button"
        className="btn"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
      >
        <span aria-hidden="true">☺</span> Émojis
      </button>
      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-label="Choisir un émoji"
          className="absolute bottom-full left-0 z-30 mb-2 w-[min(22rem,calc(100vw-2rem))] space-y-2 rounded-xl border border-line bg-panel p-2 shadow-lg"
        >
          <input
            className="input w-full"
            type="search"
            placeholder="Rechercher un émoji du serveur"
            aria-label="Rechercher un émoji du serveur"
            value={q}
            onChange={(ev) => {
              setQ(ev.target.value);
              if (ev.target.value && emojis.length) setTab('serveur');
            }}
          />
          <div role="tablist" aria-label="Catégories" className="flex flex-wrap gap-1">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                className={tab === t.id ? 'btn !py-1 !text-xs' : 'btn-quiet !py-1 !text-xs'}
                onClick={() => setTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div role="tabpanel" className="grid max-h-56 grid-cols-8 gap-1 overflow-y-auto">
            {tab === 'serveur' &&
              server.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  className="flex size-10 items-center justify-center rounded-lg hover:bg-white/10 focus-visible:bg-white/10"
                  aria-label={`Émoji ${x.name}${x.animated ? ' (animé)' : ''}`}
                  title={`:${x.name}:`}
                  onClick={() => {
                    onPick(`<${x.animated ? 'a' : ''}:${x.name}:${x.id}>`);
                    setOpen(false);
                  }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- émoji du serveur (cdn.discordapp.com, autorisé par la CSP) */}
                  <img src={`${CDN}/${x.id}.${x.animated ? 'gif' : 'webp'}?size=48`} alt="" width={28} height={28} loading="lazy" />
                </button>
              ))}
            {tab === 'serveur' && server.length === 0 && (
              <p className="col-span-8 p-2 text-xs text-dim">Aucun émoji ne correspond à « {q} ».</p>
            )}
            {standard.map((x) => (
              <button
                key={x}
                type="button"
                className="flex size-10 items-center justify-center rounded-lg text-xl hover:bg-white/10 focus-visible:bg-white/10"
                aria-label={`Insérer ${x}`}
                onClick={() => {
                  onPick(x);
                  setOpen(false);
                }}
              >
                {x}
              </button>
            ))}
          </div>
          <p className="text-xs text-dim">Les émojis du serveur sont ceux que le bot peut utiliser ; l’aperçu vient de Discord.</p>
        </div>
      )}
    </div>
  );
}
