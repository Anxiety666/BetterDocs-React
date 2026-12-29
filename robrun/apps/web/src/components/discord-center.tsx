'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '@/lib/client-api';
import { formatDate } from '@/lib/format';
import { ErrorBox, Loading } from './ui/states';
import { GameIcon } from './ui/game-icon';
import { SyncBadge } from './ui/discord-signals';
import { EmojiPicker } from './discord-emoji-picker';
import { Lightbox, MemberCard, PinsPanel, PollPreview, ReactionPicker, SchedulePanel } from './discord-center-tools';

// ----------------------------------------------------------------------------------------------------------------- types (API)

interface Access {
  bot: {
    read: boolean;
    send: boolean;
    attach: boolean;
    embed: boolean;
    mentionEveryone: boolean;
    react: boolean;
    pin: boolean;
    manage: boolean;
  };
  you: { view: boolean; send: boolean; react: boolean; pin: boolean; manage: boolean };
}
interface Channel {
  id: string;
  name: string;
  kind: 'text' | 'announcement' | 'forum' | 'category' | 'thread';
  parentId: string | null;
  position: number;
  topic: string | null;
  slowmode: number;
  archived: boolean;
  locked: boolean;
  blocked: boolean;
  container: boolean;
  lastMessageId: string | null;
  access: Access;
}
interface Overview {
  disabled: boolean;
  guild: { id: string; name: string | null };
  settings: { readEnabled: boolean; sendEnabled: boolean; blockedChannelIds: string[] };
  intents: { messageContent: 'enabled' | 'limited' | 'missing' | 'unknown' };
  channels: Channel[];
  roles: { id: string; name: string; color: number; mentionable: boolean }[];
  emojis: { id: string; name: string; animated: boolean }[];
  syncedAt: string;
  can: Record<
    'read' | 'send' | 'attach' | 'edit' | 'delete' | 'audit' | 'settings' | 'smart' | 'react' | 'pin' | 'poll' | 'schedule' | 'moderation',
    boolean
  >;
  limits: { files: number; fileBytes: number; extensions: string[] };
  collectivePhrase: string;
  botId: string | null;
  prefs: { favorites: string[]; lastRead: Record<string, string> };
  realtime: { live: boolean };
}
interface CenterEvt {
  kind: string;
  channelId: string;
  messageId: string | null;
}
interface InboxItem {
  channelId: string;
  messageId: string;
  at: string;
}
type LiveState = 'live' | 'connecting' | 'fallback';
type Bus = React.MutableRefObject<Set<(ev: CenterEvt | 'resync') => void>>;
interface Msg {
  id: string;
  type: number;
  content: string;
  timestamp: string;
  editedTimestamp: string | null;
  author: { id: string; username: string; displayName: string; bot: boolean };
  avatarUrl: string;
  attachments: { id: string; filename: string; url: string | null; contentType: string | null; size: number }[];
  embeds: {
    title: string | null;
    description: string | null;
    color: number | null;
    footerText: string | null;
    imageUrl: string | null;
    fields: { name: string; value: string }[];
  }[];
  reactions: { name: string; emojiId: string | null; count: number }[];
  replyTo: { id: string; authorName: string; content: string } | null;
  poll?: { question: string; answers: { text: string; votes?: number }[]; multiselect?: boolean; expiry?: string | null } | null;
  jump: string;
}
interface Page {
  messages: Msg[];
  hasMore: boolean;
  contentHidden: boolean;
  recent?: { id: string; status: 'PENDING' | 'SENT' | 'FAILED'; errorCode: string | null; at: string }[];
}
interface EmbedForm {
  title: string;
  description: string;
  color: string;
  url: string;
  imageUrl: string;
  footer: string;
}
interface Draft {
  id: string;
  kind: 'DRAFT' | 'TEMPLATE';
  name: string;
  channelId: string | null;
  compose: { content: string; embeds: Partial<EmbedForm & { authorName: string }>[]; roleIds: string[]; everyone: boolean };
}
interface LogEntry {
  at: string;
  action: string;
  status: string | null;
  channelId: string | null;
  actor: string;
  errorCode: string | null;
  collective: boolean;
  attachments: number;
}
interface Preview {
  body: { content?: string; embeds?: { title?: string; description?: string; color?: number }[] };
  issues: string[];
  needsCollectiveConfirmation: string[];
  needsSensitiveConfirmation: string[];
  attachments: { name: string; size: number }[];
}

const EMOJIS = ['👍', '🎉', '🔥', '✅', '⚠️', '📣', '🛡️', '⚔️', '💬', '🙏', '😀', '👀', '❤️', '🚀', '📌', '⏰'];
const POLL_MS = 6000;
const REFRESH_MS = 30000;
/** Quand le temps réel est actif, l'interrogation ne sert plus que de filet de sécurité. */
const LIVE_POLL_MS = 45000;
const LIVE_REFRESH_MS = 90000;
const newer = (a: string | null | undefined, b: string | null | undefined): boolean => {
  if (!a) return false;
  if (!b) return true;
  try {
    return BigInt(a) > BigInt(b);
  } catch {
    return false;
  }
};
const emptyEmbed: EmbedForm = { title: '', description: '', color: '#c0392b', url: '', imageUrl: '', footer: '' };
const newKey = () => `dcc${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`.slice(0, 40).padEnd(16, '0');
const KIND_LABEL: Record<Channel['kind'], string> = {
  text: 'Salon',
  announcement: 'Annonces',
  forum: 'Forum',
  category: 'Catégorie',
  thread: 'Fil',
};
const KIND_MARK: Record<Channel['kind'], string> = { text: '#', announcement: '◈', forum: '▤', category: '', thread: '↳' };
const ERR: Record<string, string> = {
  module_desactive: 'Le module est désactivé dans les réglages.',
  bot_sans_droit: 'Le bot n’a pas le droit nécessaire dans ce salon.',
  droit_discord_manquant: 'Votre compte n’a pas ce droit sur Discord.',
  salon_exclu: 'Ce salon est exclu par les réglages.',
  discord_indisponible: 'Discord est injoignable pour le moment.',
  jeton_bot_refuse: 'Discord refuse le jeton du bot.',
  confirmation_requise: 'Confirmation explicite requise.',
  confirmation_mention_collective: 'Mention collective : recopiez la phrase de confirmation.',
};

/** Message d'échec complet : cause, explication et marche à suivre quand le serveur les fournit (jamais de détail technique brut). */
export function failureText(r: { code: string | null; message: string; body: unknown }): string {
  const base = ERR[r.code ?? ''] ?? r.message;
  const b = (r.body ?? {}) as { explain?: { what?: string; how?: string }; discordCode?: number | null };
  if (!b.explain?.what) return base;
  const code = typeof b.discordCode === 'number' ? ` (code Discord ${b.discordCode})` : '';
  return `${b.explain.what}${code} ${b.explain.how ?? ''} Votre brouillon est conservé.`.trim();
}

/** Avatar Discord ; si l'image ne charge pas (hors ligne, CDN bloqué), repli sur l'initiale. */
function MsgAvatar({ url, name }: { url: string; name: string }) {
  const [broken, setBroken] = useState(false);
  if (broken || !url)
    return (
      <span
        aria-hidden="true"
        className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[var(--u)]/20 text-sm font-medium"
      >
        {name.slice(0, 1).toUpperCase()}
      </span>
    );
  return (
    // eslint-disable-next-line @next/next/no-img-element -- avatar Discord (cdn.discordapp.com, autorisé par la CSP)
    <img src={url} alt="" width={36} height={36} loading="lazy" onError={() => setBroken(true)} className="size-9 shrink-0 rounded-full" />
  );
}

function Tag({ children, tone = 'dim' }: { children: React.ReactNode; tone?: 'dim' | 'ok' | 'warn' | 'bad' }) {
  const cls = {
    dim: 'border-line text-dim',
    ok: 'border-emerald-500/40 text-emerald-300',
    warn: 'border-amber-500/40 text-amber-300',
    bad: 'border-crimson/50 text-signal',
  }[tone];
  return <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs ${cls}`}>{children}</span>;
}

function hexOf(n: number | null): string {
  return n === null ? 'var(--u)' : `#${n.toString(16).padStart(6, '0')}`;
}

// ----------------------------------------------------------------------------------------------------------------- composant

/**
 * Flux temps réel (SSE) : le serveur n'envoie que des NOTIFICATIONS (salon, message), jamais de contenu ; chaque diffusion est
 * autorisée salon par salon côté serveur. Sans flux (refus, coupure, désactivé) : repli sur l'interrogation périodique.
 */
function useCenterStream(enabled: boolean, bus: Bus): LiveState {
  const [state, setState] = useState<LiveState>('connecting');
  useEffect(() => {
    if (!enabled || typeof EventSource === 'undefined') {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setState('fallback');
      return;
    }
    let es: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;
    const emit = (ev: CenterEvt | 'resync') => bus.current.forEach((f) => f(ev));
    const open = () => {
      if (stopped) return;
      setState('connecting');
      es = new EventSource('/api/admin/discord/stream');
      es.addEventListener('state', (ev) => {
        try {
          const d = JSON.parse((ev as MessageEvent<string>).data) as { live?: boolean };
          setState(d.live ? 'live' : 'fallback');
        } catch {
          setState('fallback');
        }
      });
      es.addEventListener('center', (ev) => {
        try {
          emit(JSON.parse((ev as MessageEvent<string>).data) as CenterEvt);
        } catch {
          /* événement illisible : ignoré */
        }
      });
      es.addEventListener('resync', () => emit('resync'));
      es.addEventListener('revoked', () => {
        es?.close();
        setState('fallback');
        retry = setTimeout(open, 60_000);
      });
      es.onerror = () => {
        // Le navigateur se reconnecte seul (Last-Event-ID). Fermé pour de bon (401/403/429) : repli puis nouvel essai.
        if (es?.readyState === EventSource.CLOSED) {
          setState('fallback');
          retry = setTimeout(open, 30_000);
        } else setState('connecting');
      };
    };
    open();
    return () => {
      stopped = true;
      es?.close();
      if (retry) clearTimeout(retry);
    };
  }, [enabled, bus]);
  return state;
}

export function DiscordCenter({ csrfToken }: { csrfToken: string }) {
  const [ov, setOv] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [view, setView] = useState<'channels' | 'chat' | 'details'>('channels');
  const [panel, setPanel] = useState<'details' | 'inbox' | 'pins' | 'schedule' | 'drafts' | 'journal' | 'settings'>('details');
  const [filter, setFilter] = useState('');
  const [unread, setUnread] = useState<Record<string, number>>({});
  const [connected, setConnected] = useState(true);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [lastRead, setLastRead] = useState<Record<string, string>>({});
  const [lastIds, setLastIds] = useState<Record<string, string>>({});
  const [switcher, setSwitcher] = useState(false);
  const [panelOpen, setPanelOpen] = useState(true);
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- lecture unique du navigateur au montage
      if (localStorage.getItem('robrun.dcc.panel') === '0') setPanelOpen(false);
    } catch {
      /* stockage indisponible */
    }
  }, []);
  const togglePanel = () =>
    setPanelOpen((o) => {
      try {
        localStorage.setItem('robrun.dcc.panel', o ? '0' : '1');
      } catch {
        /* sans importance */
      }
      return !o;
    });
  const bus = useRef<Set<(ev: CenterEvt | 'resync') => void>>(new Set());
  const live = useCenterStream(!!ov && !ov.disabled, bus);
  const selRef = useRef<string | null>(null);
  useEffect(() => {
    selRef.current = sel;
  }, [sel]);

  const load = useCallback(async () => {
    const r = await api<Overview>('/api/admin/discord', csrfToken);
    if (r.ok) {
      setOv(r.data);
      setFavorites(r.data.prefs.favorites);
      for (const [k, v] of Object.entries(r.data.prefs.lastRead)) if (!lastReadRef.current.has(k)) lastReadRef.current.set(k, v);
      setLastRead((m) => ({ ...r.data.prefs.lastRead, ...m }));
      setError(null);
      setConnected(true);
    } else {
      setError(ERR[r.code ?? ''] ?? r.message);
      setConnected(r.status !== 0 && r.status !== 503);
    }
  }, [csrfToken]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const lastReadRef = useRef(new Map<string, string>());
  const channel = ov?.channels.find((c) => c.id === sel) ?? null;

  const markRead = useCallback(
    (channelId: string, messageId: string | null) => {
      if (!messageId) return;
      if (!newer(messageId, lastReadRef.current.get(channelId))) return;
      lastReadRef.current.set(channelId, messageId);
      setLastRead((m) => (newer(messageId, m[channelId]) ? { ...m, [channelId]: messageId } : m));
      void api(`/api/admin/discord/prefs`, csrfToken, { method: 'PUT', json: { op: 'read', channelId, messageId } });
    },
    [csrfToken],
  );
  const toggleFavorite = useCallback(
    async (channelId: string) => {
      const on = !favorites.includes(channelId);
      setFavorites((f) => (on ? [...f, channelId] : f.filter((x) => x !== channelId)));
      const r = await api(`/api/admin/discord/prefs`, csrfToken, { method: 'PUT', json: { op: 'favorite', channelId, on } });
      if (!r.ok) setFavorites((f) => (on ? f.filter((x) => x !== channelId) : [...f, channelId]));
    },
    [csrfToken, favorites],
  );

  // Notifications temps réel : un message ailleurs fait monter le non-lu ; une resynchronisation recharge la liste des salons.
  useEffect(() => {
    const f = (ev: CenterEvt | 'resync') => {
      if (ev === 'resync') return void load();
      if (ev.kind === 'CREATE' && ev.messageId) {
        const mid = ev.messageId;
        setLastIds((m) => (newer(mid, m[ev.channelId]) ? { ...m, [ev.channelId]: mid } : m));
        if (ev.channelId !== selRef.current) setUnread((u) => ({ ...u, [ev.channelId]: (u[ev.channelId] ?? 0) + 1 }));
      }
    };
    const set = bus.current;
    set.add(f);
    return () => void set.delete(f);
  }, [load]);

  // Raccourcis clavier : Alt+K sélecteur de salon · Alt+↑/↓ salon précédent/suivant · Alt+I mentions.
  useEffect(() => {
    const onKey = (ke: KeyboardEvent) => {
      if (!ke.altKey || ke.ctrlKey || ke.metaKey) return;
      const k = ke.key.toLowerCase();
      if (k === 'k') {
        ke.preventDefault();
        setSwitcher(true);
      } else if (k === 'i') {
        ke.preventDefault();
        setPanel('inbox');
        setView('details');
      } else if (k === 'arrowup' || k === 'arrowdown') {
        const list = (ov?.channels ?? []).filter((c) => !c.container && c.kind !== 'category');
        if (!list.length) return;
        ke.preventDefault();
        const i = list.findIndex((c) => c.id === selRef.current);
        const next = list[(i + (k === 'arrowdown' ? 1 : -1) + list.length) % list.length];
        if (next) {
          setSel(next.id);
          setView('chat');
          setUnread((u) => ({ ...u, [next.id]: 0 }));
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ov]);

  if (!ov && !error) return <Loading label="Connexion à Discord…" />;
  if (!ov)
    return (
      <div className="flex flex-col gap-2">
        <ErrorBox message={error ?? 'Indisponible'} onRetry={() => void load()} />
        <p className="text-sm">
          <a className="underline" href="/admin/discord/diagnostic">
            Ouvrir le diagnostic : il explique la cause et la marche à suivre
          </a>
        </p>
      </div>
    );
  if (ov.disabled)
    return (
      <div className="card flex flex-col items-center gap-3 p-8 text-center">
        <GameIcon id="vide-recherche" size={96} />
        <h2 className="text-lg font-medium">Le centre Discord est désactivé</h2>
        <p className="max-w-prose text-sm text-dim">
          Par défaut, rien n’est lu sur Discord. Activez la lecture dans les réglages pour consulter les salons à la demande.
        </p>
        {ov.can.settings ? (
          <>
            <SettingsPanel ov={ov} csrf={csrfToken} onSaved={() => void load()} />
            <a className="text-sm underline" href="/admin/discord/diagnostic">
              Ouvrir le diagnostic du centre
            </a>
          </>
        ) : (
          <p className="text-xs text-dim">Seul un administrateur disposant de « Réglages du centre Discord » peut l’activer.</p>
        )}
      </div>
    );

  const roots = ov.channels.filter((c) => c.kind === 'category' || c.parentId === null || !ov.channels.some((p) => p.id === c.parentId));
  const cats = roots.filter((c) => c.kind === 'category').sort((a, b) => a.position - b.position);
  const childrenOf = (id: string | null) =>
    ov.channels
      .filter(
        (c) =>
          c.kind !== 'category' &&
          // Un fil se range sous son salon parent (affiché par `navButton`), jamais à la racine.
          !(c.kind === 'thread' && ov.channels.some((p) => p.id === c.parentId && p.kind !== 'category')) &&
          (id === null ? !ov.channels.some((p) => p.id === c.parentId && p.kind === 'category') : c.parentId === id),
      )
      .filter((c) => c.name.toLowerCase().includes(filter.toLowerCase()))
      .sort((a, b) => a.position - b.position);

  const open = (id: string) => {
    setSel(id);
    setView('chat');
    setUnread((u) => ({ ...u, [id]: 0 }));
    const c = ov.channels.find((x) => x.id === id);
    markRead(id, lastIds[id] ?? c?.lastMessageId ?? null);
  };
  const hasNew = (c: Channel) =>
    c.id !== sel && !c.container && c.kind !== 'category' && newer(lastIds[c.id] ?? c.lastMessageId, lastRead[c.id]);

  const threadsOf = (id: string) =>
    ov.channels
      .filter((c) => c.kind === 'thread' && c.parentId === id && c.name.toLowerCase().includes(filter.toLowerCase()))
      .sort((a, b) => a.position - b.position);

  const navButton = (c: Channel): React.ReactNode => (
    <li key={c.id} className="dcc-row">
      <button
        type="button"
        onClick={() => open(c.id)}
        aria-current={sel === c.id ? 'true' : undefined}
        className={`dcc-chan ${sel === c.id ? 'dcc-chan-on' : ''}`}
      >
        <span className="w-4 text-center text-dim" aria-hidden="true">
          {KIND_MARK[c.kind]}
        </span>
        <span className="min-w-0 flex-1 truncate text-left">{c.name}</span>
        {c.container && <Tag>conteneur</Tag>}
        {c.locked && <Tag>verrouillé</Tag>}
        {(unread[c.id] ?? 0) > 0 ? (
          <span
            className="rounded-full bg-[var(--u)] px-1.5 text-xs font-medium text-black"
            aria-label={`${unread[c.id]} nouveaux messages`}
          >
            {unread[c.id]}
          </span>
        ) : (
          hasNew(c) && <span className="size-2 rounded-full bg-[var(--u)]" role="img" aria-label="Messages non lus" />
        )}
      </button>
      {!c.container && c.kind !== 'category' && (
        <button
          type="button"
          className="dcc-fav"
          aria-pressed={favorites.includes(c.id)}
          aria-label={favorites.includes(c.id) ? `Retirer ${c.name} des favoris` : `Ajouter ${c.name} aux favoris`}
          onClick={() => void toggleFavorite(c.id)}
        >
          {favorites.includes(c.id) ? '★' : '☆'}
        </button>
      )}
      {threadsOf(c.id).length > 0 && <ul className="mt-0.5 space-y-0.5 pl-4">{threadsOf(c.id).map(navButton)}</ul>}
    </li>
  );

  return (
    <div className="dcc" data-u="discord">
      <div
        className={`dcc-grid grid gap-4 ${panelOpen ? 'lg:grid-cols-[16rem_minmax(0,1fr)_19rem]' : 'lg:grid-cols-[16rem_minmax(0,1fr)]'}`}
      >
        {/* Navigation */}
        <nav aria-label="Salons du serveur" className={`dcc-col dcc-scroll ${view === 'channels' ? '' : 'hidden lg:block'}`}>
          <header className="mb-3 flex items-center gap-2">
            <GameIcon id="emb-discord-centre" size={32} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{ov.guild.name ?? 'Serveur du clan'}</p>
              <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-dim">
                <SyncBadge
                  lamp
                  state={!connected ? 'offline' : live === 'live' ? 'live' : live === 'connecting' ? 'connecting' : 'polling'}
                />{' '}
                · synchro {formatDate(lastSync ?? ov.syncedAt)}
              </p>
            </div>
            <button type="button" className="btn-quiet !p-2" onClick={() => void load()} aria-label="Resynchroniser les salons">
              ↻
            </button>
            <button
              type="button"
              className="btn-quiet hidden !p-2 lg:inline-flex"
              aria-expanded={panelOpen}
              aria-label={panelOpen ? 'Masquer le panneau latéral' : 'Afficher le panneau latéral (mentions, épinglés, atelier)'}
              title={panelOpen ? 'Masquer le panneau' : 'Afficher le panneau (mentions, épinglés, atelier…)'}
              onClick={togglePanel}
            >
              {panelOpen ? '▕▐' : '▐▕'}
            </button>
          </header>
          <label className="sr-only" htmlFor="dcc-filter">
            Filtrer les salons
          </label>
          <input id="dcc-filter" className="input mb-3" placeholder="Filtrer" value={filter} onChange={(e) => setFilter(e.target.value)} />
          {ov.channels.length === 0 ? (
            <p className="text-sm text-dim">Aucun salon accessible avec vos droits Discord.</p>
          ) : (
            <div className="space-y-4">
              {favorites.length > 0 && (
                <section aria-label="Salons favoris">
                  <h3 className="mb-1 px-2 text-xs font-medium text-dim">Favoris</h3>
                  <ul className="space-y-0.5">
                    {favorites
                      .map((id) => ov.channels.find((c) => c.id === id))
                      .filter((c): c is Channel => !!c && c.name.toLowerCase().includes(filter.toLowerCase()))
                      .map((c) => (
                        <li key={`fav-${c.id}`}>
                          <button
                            type="button"
                            onClick={() => open(c.id)}
                            className={`dcc-chan ${sel === c.id ? 'dcc-chan-on' : ''}`}
                            aria-current={sel === c.id ? 'true' : undefined}
                          >
                            <span className="w-4 text-center text-dim" aria-hidden="true">
                              ★
                            </span>
                            <span className="min-w-0 flex-1 truncate text-left">{c.name}</span>
                            {hasNew(c) && <span className="size-2 rounded-full bg-[var(--u)]" role="img" aria-label="Messages non lus" />}
                          </button>
                        </li>
                      ))}
                  </ul>
                </section>
              )}
              {childrenOf(null).length > 0 && <ul className="space-y-0.5">{childrenOf(null).map(navButton)}</ul>}
              {cats.map((cat) => {
                const items = childrenOf(cat.id);
                if (items.length === 0 && filter) return null;
                return (
                  <section key={cat.id}>
                    <h3 className="mb-1 px-2 text-xs font-medium text-dim">{cat.name}</h3>
                    <ul className="space-y-0.5">{items.map(navButton)}</ul>
                  </section>
                );
              })}
            </div>
          )}
          {ov.intents.messageContent !== 'enabled' && ov.intents.messageContent !== 'unknown' && (
            <p className="mt-4 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2 text-xs">
              Intent « Message Content » {ov.intents.messageContent === 'limited' ? 'limité' : 'absent'} : le texte des messages des membres
              peut apparaître vide.
            </p>
          )}
        </nav>

        {/* Conversation */}
        <section aria-label="Conversation" className={`dcc-col dcc-conv min-w-0 ${view === 'chat' ? '' : 'hidden lg:flex'}`}>
          <div className="mb-2 flex items-center gap-2 lg:hidden">
            <button type="button" className="btn-quiet" onClick={() => setView('channels')}>
              ← Salons
            </button>
            {channel && (
              <button type="button" className="btn-quiet ml-auto" onClick={() => setView('details')}>
                Détails
              </button>
            )}
          </div>
          {!channel ? (
            <div className="flex min-h-72 flex-col items-center justify-center gap-3 text-center">
              <GameIcon id={!connected ? 'vide-reconnexion' : live === 'live' ? 'vide-direct' : 'vide-salon'} size={96} />
              <p className="text-sm text-dim">
                {connected
                  ? 'Choisissez un salon pour lire ses messages. Rien n’est copié : tout est lu à la demande.'
                  : 'Connexion interrompue : la lecture reprend toute seule dès que le réseau revient. Rien n’est perdu.'}
              </p>
            </div>
          ) : (
            <Conversation
              key={channel.id}
              ov={ov}
              channel={channel}
              csrf={csrfToken}
              bus={bus}
              live={live === 'live'}
              onSeen={(id) => markRead(channel.id, id)}
              onUnread={(n) => setUnread((u) => ({ ...u, [channel.id]: n }))}
              onSync={(ok) => {
                setConnected(ok);
                if (ok) setLastSync(new Date());
              }}
            />
          )}
        </section>

        {/* Détails */}
        <aside
          aria-label="Détails du salon"
          className={`dcc-col dcc-scroll ${view === 'details' ? '' : 'hidden'} ${panelOpen ? 'lg:block' : 'lg:hidden'}`}
        >
          <div className="mb-2 flex items-center gap-2 lg:hidden">
            <button type="button" className="btn-quiet" onClick={() => setView('chat')}>
              ← Conversation
            </button>
          </div>
          <div role="tablist" aria-label="Panneau" className="mb-3 flex flex-wrap gap-1">
            {(
              [
                ['details', 'Salon', true],
                ['inbox', 'Mentions', ov.can.read],
                ['pins', 'Épinglés', ov.can.read],
                ['schedule', 'Atelier', ov.can.schedule || ov.can.poll],
                ['drafts', 'Brouillons', ov.can.send],
                ['journal', 'Journal', ov.can.audit],
                ['settings', 'Réglages', ov.can.settings],
              ] as const
            )
              .filter((t) => t[2])
              .map(([id, label]) => (
                <button
                  key={id}
                  role="tab"
                  type="button"
                  aria-selected={panel === id}
                  className={`btn btn-quiet px-3 py-1.5 text-sm ${panel === id ? 'dcc-chan-on ring-1 ring-[color:var(--u)]' : ''}`}
                  onClick={() => setPanel(id)}
                >
                  {label}
                </button>
              ))}
          </div>
          {panel === 'details' && <Details channel={channel} ov={ov} />}
          {panel === 'inbox' && <InboxPanel csrf={csrfToken} ov={ov} bus={bus} onOpen={open} />}
          {panel === 'pins' && <PinsPanel csrf={csrfToken} channelId={sel} canPin={ov.can.pin} />}
          {panel === 'schedule' && (
            <SchedulePanel
              csrf={csrfToken}
              channelId={sel}
              channelName={channel?.name ?? null}
              canPoll={ov.can.poll}
              collectivePhrase={ov.collectivePhrase}
              onPublished={() => setPanel('details')}
            />
          )}
          {ov.can.moderation && (
            <p className="p-2 text-xs">
              <a className="underline" href="/admin/moderation">
                Centre de modération
              </a>
            </p>
          )}
          {panel === 'drafts' && <DraftsPanel csrf={csrfToken} channelId={sel} />}
          {panel === 'journal' && <JournalPanel csrf={csrfToken} />}
          {panel === 'settings' && <SettingsPanel ov={ov} csrf={csrfToken} onSaved={() => void load()} />}
        </aside>
        {switcher && (
          <Switcher
            ov={ov}
            favorites={favorites}
            onPick={(id) => {
              setSwitcher(false);
              open(id);
            }}
            onClose={() => setSwitcher(false)}
          />
        )}
      </div>
    </div>
  );
}

/** Sélecteur rapide de salon (Alt+K) : filtre par nom, flèches + Entrée, Échap pour fermer. */
function Switcher({
  ov,
  favorites,
  onPick,
  onClose,
}: {
  ov: Overview;
  favorites: string[];
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);
  const list = useMemo(
    () =>
      ov.channels
        .filter((c) => !c.container && c.kind !== 'category' && c.name.toLowerCase().includes(q.toLowerCase()))
        .sort((a, b) => Number(favorites.includes(b.id)) - Number(favorites.includes(a.id)) || a.position - b.position)
        .slice(0, 12),
    [ov.channels, favorites, q],
  );
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 p-4 pt-24" onMouseDown={onClose} role="presentation">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Aller à un salon"
        className="card w-full max-w-md p-3"
        onMouseDown={(ev) => ev.stopPropagation()}
        onKeyDown={(ke) => {
          if (ke.key === 'Escape') onClose();
          else if (ke.key === 'ArrowDown') {
            ke.preventDefault();
            setI((n) => Math.min(n + 1, list.length - 1));
          } else if (ke.key === 'ArrowUp') {
            ke.preventDefault();
            setI((n) => Math.max(n - 1, 0));
          } else if (ke.key === 'Enter' && list[i]) onPick(list[i].id);
        }}
      >
        <input
          ref={ref}
          className="input mb-2"
          placeholder="Aller à un salon"
          aria-label="Nom du salon"
          value={q}
          onChange={(ev) => {
            setQ(ev.target.value);
            setI(0);
          }}
        />
        <ul className="max-h-72 space-y-0.5 overflow-auto">
          {list.length === 0 && <li className="p-2 text-sm text-dim">Aucun salon.</li>}
          {list.map((c, n) => (
            <li key={c.id}>
              <button type="button" className={`dcc-chan ${n === i ? 'dcc-chan-on' : ''}`} onClick={() => onPick(c.id)}>
                <span className="w-4 text-center text-dim" aria-hidden="true">
                  {favorites.includes(c.id) ? '★' : KIND_MARK[c.kind]}
                </span>
                <span className="min-w-0 flex-1 truncate text-left">{c.name}</span>
              </button>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-dim">↑ ↓ pour choisir · Entrée pour ouvrir · Échap pour fermer</p>
      </div>
    </div>
  );
}

/** Mentions d'El Zobbot (identifiants reçus du temps réel, 7 jours) : seuls les salons que vous pouvez lire sont listés. */
function InboxPanel({ csrf, ov, bus, onOpen }: { csrf: string; ov: Overview; bus: Bus; onOpen: (channelId: string) => void }) {
  const [items, setItems] = useState<InboxItem[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    const r = await api<{ items: InboxItem[] }>('/api/admin/discord/inbox', csrf);
    if (r.ok) {
      setItems(r.data.items);
      setErr(null);
    } else setErr(r.message);
  }, [csrf]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    const f = (ev: CenterEvt | 'resync') => {
      if (ev === 'resync' || ev.kind === 'MENTION') void load();
    };
    const set = bus.current;
    set.add(f);
    return () => void set.delete(f);
  }, [load, bus]);
  if (err) return <ErrorBox message={err} onRetry={() => void load()} />;
  if (!items) return <Loading label="Chargement des mentions…" />;
  return (
    <div>
      <h2 className="mb-2 text-sm font-medium">Mentions d’El Zobbot</h2>
      {items.length === 0 ? (
        <p className="text-sm text-dim">
          Aucune mention récente. Le suivi nécessite le temps réel du bot (réglage DISCORD_CENTER_GATEWAY).
        </p>
      ) : (
        <ul className="space-y-1">
          {items.map((it) => (
            <li key={`${it.channelId}-${it.messageId}`}>
              <button type="button" className="dcc-chan" onClick={() => onOpen(it.channelId)}>
                <span className="min-w-0 flex-1 truncate text-left">
                  #{ov.channels.find((c) => c.id === it.channelId)?.name ?? 'salon'}
                </span>
                <span className="text-xs text-dim">{formatDate(it.at)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ----------------------------------------------------------------------------------------------------------------- détails

function Details({ channel, ov }: { channel: Channel | null; ov: Overview }) {
  if (!channel) return <p className="text-sm text-dim">Aucun salon sélectionné.</p>;
  const yes = (v: boolean) => <Tag tone={v ? 'ok' : 'bad'}>{v ? 'oui' : 'non'}</Tag>;
  return (
    <div className="space-y-3 text-sm">
      <div>
        <h2 className="text-base font-medium">
          {KIND_MARK[channel.kind]} {channel.name}
        </h2>
        <p className="text-dim">{KIND_LABEL[channel.kind]}</p>
      </div>
      {channel.topic && <p className="text-dim">{channel.topic}</p>}
      <dl className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-2">
        <dt>Le bot peut lire</dt>
        <dd>{yes(channel.access.bot.read)}</dd>
        <dt>Le bot peut écrire</dt>
        <dd>{yes(channel.access.bot.send)}</dd>
        <dt>Le bot peut joindre des fichiers</dt>
        <dd>{yes(channel.access.bot.attach)}</dd>
        <dt>Vous voyez ce salon sur Discord</dt>
        <dd>{yes(channel.access.you.view)}</dd>
        <dt>Vous pouvez y écrire sur Discord</dt>
        <dd>{yes(channel.access.you.send)}</dd>
        {channel.slowmode > 0 && (
          <>
            <dt>Mode lent</dt>
            <dd>{channel.slowmode} s</dd>
          </>
        )}
      </dl>
      <p className="text-xs text-dim">
        Les messages sont publiés sous l’identité d’El Zobbot, jamais sous celle d’un membre. Aucun message privé n’est accessible. Droit de
        lecture : {ov.can.read ? 'accordé' : 'non accordé'} · d’écriture :{' '}
        {ov.can.send && ov.settings.sendEnabled ? 'accordé' : 'non accordé'}.
      </p>
    </div>
  );
}

// ----------------------------------------------------------------------------------------------------------------- conversation

function Conversation({
  ov,
  channel,
  csrf,
  bus,
  live,
  onSeen,
  onUnread,
  onSync,
}: {
  ov: Overview;
  channel: Channel;
  csrf: string;
  bus: Bus;
  live: boolean;
  onSeen: (messageId: string) => void;
  onUnread: (n: number) => void;
  onSync: (ok: boolean) => void;
}) {
  const [msgs, setMsgs] = useState<Msg[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [recent, setRecent] = useState<NonNullable<Page['recent']>>([]);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [reply, setReply] = useState<Msg | null>(null);
  const [editing, setEditing] = useState<Msg | null>(null);
  const [away, setAway] = useState(false);
  const listRef = useRef<HTMLOListElement>(null);
  const msgsRef = useRef<Msg[] | null>(null);
  useEffect(() => {
    msgsRef.current = msgs;
  }, [msgs]);
  const base = `/api/admin/discord/channels/${channel.id}/messages`;
  const canRead = ov.can.read && !channel.container;

  const initial = useCallback(async () => {
    const r = await api<Page>(`${base}?limit=50`, csrf);
    if (!r.ok) {
      setErr(ERR[r.code ?? ''] ?? r.message);
      onSync(r.status !== 0 && r.status !== 503);
      return;
    }
    setErr(null);
    setMsgs(r.data.messages);
    setHasMore(r.data.hasMore);
    setHidden(r.data.contentHidden);
    setRecent(r.data.recent ?? []);
    onSync(true);
    const lastId = r.data.messages.at(-1)?.id;
    if (lastId) onSeen(lastId);
    requestAnimationFrame(() => listRef.current?.scrollTo({ top: listRef.current.scrollHeight }));
  }, [base, csrf, onSync, onSeen]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (canRead) void initial();
  }, [canRead, initial]);

  // Nouveaux messages (suivi par interrogation courte, seulement onglet visible) + rafraîchissement périodique (modifiés / supprimés).
  useEffect(() => {
    if (!canRead || !msgs) return;
    const poll = async () => {
      if (document.hidden) return;
      const cur = msgsRef.current;
      const last = cur?.at(-1)?.id;
      if (!last) return;
      const r = await api<Page>(`${base}?after=${last}&limit=50`, csrf);
      if (!r.ok) return onSync(r.status !== 0 && r.status !== 503);
      onSync(true);
      if (r.data.messages.length) {
        setMsgs((m) => [...(m ?? []), ...r.data.messages.filter((x) => !(m ?? []).some((y) => y.id === x.id))]);
        const el = listRef.current;
        const nearBottom = el ? el.scrollHeight - el.scrollTop - el.clientHeight < 120 : true;
        if (nearBottom) {
          requestAnimationFrame(() => el?.scrollTo({ top: el.scrollHeight }));
          const lastNew = r.data.messages.at(-1)?.id;
          if (lastNew) onSeen(lastNew);
        } else onUnread(r.data.messages.length);
        setAway(!nearBottom);
      }
    };
    const refresh = async () => {
      if (document.hidden) return;
      const r = await api<Page>(`${base}?limit=50&refresh=1`, csrf);
      if (!r.ok) return onSync(r.status !== 0 && r.status !== 503);
      const fresh = r.data.messages;
      const ids = new Set(fresh.map((m) => m.id));
      const oldest = fresh[0]?.id;
      setMsgs((m) =>
        (m ?? [])
          .filter((x) => !oldest || BigInt(x.id) < BigInt(oldest) || ids.has(x.id))
          .map((x) => fresh.find((f) => f.id === x.id) ?? x)
          .concat(fresh.filter((f) => !(m ?? []).some((x) => x.id === f.id))),
      );
      setRecent(r.data.recent ?? []);
    };
    // Temps réel actif : l'événement déclenche le rechargement (par les routes habituelles, droits revérifiés) ;
    // l'interrogation ralentit et ne sert plus que de filet de sécurité.
    let soon: ReturnType<typeof setTimeout> | null = null;
    const onEvt = (ev: CenterEvt | 'resync') => {
      if (ev !== 'resync' && ev.channelId !== channel.id) return;
      if (soon) return;
      soon = setTimeout(() => {
        soon = null;
        void poll();
        if (ev === 'resync' || ev.kind !== 'CREATE') void refresh();
      }, 250);
    };
    const set = bus.current;
    set.add(onEvt);
    const a = setInterval(() => void poll(), live ? LIVE_POLL_MS : POLL_MS);
    const b = setInterval(() => void refresh(), live ? LIVE_REFRESH_MS : REFRESH_MS);
    return () => {
      set.delete(onEvt);
      if (soon) clearTimeout(soon);
      clearInterval(a);
      clearInterval(b);
    };
  }, [canRead, msgs !== null, base, csrf, live, channel.id, bus]); // eslint-disable-line react-hooks/exhaustive-deps

  async function older() {
    const first = msgs?.[0]?.id;
    if (!first) return;
    const r = await api<Page>(`${base}?before=${first}&limit=50`, csrf);
    if (r.ok) {
      setMsgs((m) => [...r.data.messages, ...(m ?? [])]);
      setHasMore(r.data.hasMore);
    } else setErr(r.message);
  }

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t || !msgs) return msgs;
    return msgs.filter((m) =>
      `${m.content} ${m.author.displayName} ${m.attachments.map((a) => a.filename).join(' ')} ${m.embeds.map((e) => `${e.title ?? ''} ${e.description ?? ''}`).join(' ')}`
        .toLowerCase()
        .includes(t),
    );
  }, [msgs, q]);

  if (channel.container)
    return (
      <div className="flex min-h-48 flex-col items-center justify-center gap-2 text-center text-sm text-dim">
        <GameIcon id="vide-salon" size={72} />
        {KIND_LABEL[channel.kind]} : contenant de salons ou de fils, sans message à lire ici.
      </div>
    );
  if (!ov.can.read) return <p className="text-sm text-dim">La lecture des messages demande la permission « Lire les messages ».</p>;

  return (
    <div className="flex min-h-[28rem] flex-col gap-3 lg:h-full lg:min-h-0">
      <header className="flex flex-wrap items-center gap-2">
        <h2 className="text-base font-medium">
          {KIND_MARK[channel.kind]} {channel.name}
        </h2>
        {channel.archived && <Tag tone="warn">archivé</Tag>}
        <input
          className="input ml-auto w-full sm:max-w-56"
          type="search"
          placeholder="Rechercher"
          aria-label="Rechercher parmi les messages chargés"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </header>
      {hidden && (
        <p role="status" className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2 text-xs">
          Le texte des messages des membres est vide : l’intent « Message Content » n’est probablement pas activé pour El Zobbot (voir le
          guide de configuration).
        </p>
      )}
      {err && <ErrorBox message={err} onRetry={() => void initial()} />}
      {!msgs && !err && <Loading label="Lecture du salon…" />}
      {msgs && (
        <ol
          ref={listRef}
          className="dcc-feed max-h-[60vh] space-y-3 overflow-y-auto pr-1 lg:max-h-none lg:min-h-0 lg:flex-1"
          aria-live="polite"
          aria-label="Messages"
        >
          {hasMore && !q && (
            <li>
              <button type="button" className="btn-quiet w-full" onClick={() => void older()}>
                Charger des messages plus anciens
              </button>
            </li>
          )}
          {shown?.length === 0 && (
            <li className="py-8 text-center text-sm text-dim">
              {q ? 'Aucun message chargé ne correspond.' : 'Aucun message dans ce salon.'}
            </li>
          )}
          {shown?.map((m) => (
            <MessageRow
              key={m.id}
              m={m}
              mine={m.author.id === ov.botId}
              canEdit={ov.can.edit && ov.can.send}
              canDelete={ov.can.delete && ov.can.send}
              onReply={() => setReply(m)}
              onEdit={() => setEditing(m)}
              csrf={csrf}
              channelId={channel.id}
              onChanged={() => void initial()}
              emojis={ov.emojis}
              canReact={ov.can.react && channel.access.bot.react}
              canPin={ov.can.pin && channel.access.bot.pin}
            />
          ))}
        </ol>
      )}
      {away && (
        <button
          type="button"
          className="btn-quiet self-center"
          onClick={() => {
            listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
            setAway(false);
            onUnread(0);
          }}
        >
          ↓ Nouveaux messages
        </button>
      )}
      {recent.length > 0 && (
        <ul className="flex flex-wrap gap-1.5 text-xs" aria-label="Vos derniers envois">
          {recent.slice(0, 4).map((r) => (
            <li key={r.id}>
              <Tag tone={r.status === 'SENT' ? 'ok' : r.status === 'PENDING' ? 'warn' : 'bad'}>
                {r.status === 'SENT' ? 'Envoyé' : r.status === 'PENDING' ? 'En attente' : `Erreur${r.errorCode ? ` (${r.errorCode})` : ''}`}{' '}
                · {formatDate(r.at)}
              </Tag>
            </li>
          ))}
        </ul>
      )}
      {ov.can.send && ov.settings.sendEnabled && channel.access.bot.send ? (
        <Composer
          key={`${channel.id}:${editing?.id ?? 'new'}`}
          ov={ov}
          channel={channel}
          csrf={csrf}
          reply={reply}
          editing={editing}
          onCancel={() => {
            setReply(null);
            setEditing(null);
          }}
          onSent={() => {
            setReply(null);
            setEditing(null);
            void initial();
          }}
        />
      ) : (
        <div role="status" className="rounded-lg border border-dashed border-line p-3 text-xs text-dim">
          <p className="font-medium text-[color:var(--fg,inherit)]">Écriture indisponible dans ce salon</p>
          <ul className="mt-1 list-disc pl-5">
            {writeBlockers(ov, channel).map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
          {ov.can.settings && (
            <a className="mt-2 inline-block underline" href="/admin/discord/diagnostic">
              Ouvrir le diagnostic pour corriger
            </a>
          )}
        </div>
      )}
    </div>
  );
}

/** Toutes les raisons pour lesquelles l'écriture est indisponible (jamais un bouton inutilisable sans explication). */
function writeBlockers(ov: Overview, channel: Channel): string[] {
  const r: string[] = [];
  if (!ov.settings.sendEnabled)
    r.push('l’envoi est désactivé dans les réglages du centre (il l’est par défaut) : un administrateur doit l’activer');
  if (!ov.can.send) r.push('votre rôle n’a pas la permission du site « Discord : envoyer des messages »');
  if (channel.blocked) r.push('ce salon est exclu du centre par les réglages');
  if (channel.kind === 'thread' && (channel.archived || channel.locked))
    r.push('le fil est archivé ou verrouillé : rouvrez-le sur Discord');
  else {
    if (!channel.access.bot.send)
      r.push('le bot n’a pas « Voir le salon » et « Envoyer des messages » ici (règles du salon ou de sa catégorie)');
    if (!channel.access.you.send)
      r.push('vous n’avez pas le droit d’écrire dans ce salon sur Discord : le bot n’écrit jamais à votre place');
  }
  return r.length ? r : ['raison inconnue : relancez le diagnostic'];
}

function MessageRow({
  m,
  mine,
  canEdit,
  canDelete,
  onReply,
  onEdit,
  csrf,
  channelId,
  onChanged,
  emojis,
  canReact,
  canPin,
}: {
  emojis: Overview['emojis'];
  canReact: boolean;
  canPin: boolean;
  m: Msg;
  mine: boolean;
  canEdit: boolean;
  canDelete: boolean;
  onReply: () => void;
  onEdit: () => void;
  csrf: string;
  channelId: string;
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [picker, setPicker] = useState(false);
  const [member, setMember] = useState(false);
  const [zoom, setZoom] = useState<{ url: string; name: string } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  async function pin() {
    const r = await api(`/api/admin/discord/channels/${channelId}/messages/${m.id}/pin`, csrf, { method: 'PUT' });
    setNote(r.ok ? 'Message épinglé.' : r.message);
  }
  async function remove() {
    if (!window.confirm('Supprimer ce message d’El Zobbot sur Discord ?')) return;
    setBusy(true);
    await api(`/api/admin/discord/channels/${channelId}/messages/${m.id}`, csrf, {
      method: 'DELETE',
      json: { idempotencyKey: newKey(), confirm: true },
    });
    setBusy(false);
    onChanged();
  }
  return (
    <li className={`dcc-msg ${mine ? 'dcc-msg-bot' : ''}`}>
      <MsgAvatar url={m.avatarUrl} name={m.author.displayName} />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
          <button
            type="button"
            className="font-medium underline-offset-2 hover:underline"
            onClick={() => setMember((v) => !v)}
            aria-expanded={member}
          >
            {m.author.displayName}
          </button>
          {m.author.bot && <Tag tone="ok">BOT</Tag>}
          <time className="text-xs text-dim" dateTime={m.timestamp}>
            {formatDate(m.timestamp)}
          </time>
          {m.editedTimestamp && <span className="text-xs text-dim">(modifié)</span>}
        </p>
        {member && <MemberCard csrf={csrf} userId={m.author.id} onClose={() => setMember(false)} />}
        {m.replyTo && (
          <p className="my-1 truncate border-l-2 border-line pl-2 text-xs text-dim">
            ↪ {m.replyTo.authorName} : {m.replyTo.content || 'pièce jointe'}
          </p>
        )}
        {m.content && <p className="whitespace-pre-wrap break-words text-sm">{m.content}</p>}
        {m.poll && (
          <div className="my-1 max-w-md rounded-md border border-line p-2 text-sm">
            <PollPreview
              poll={{
                question: m.poll.question,
                answers: m.poll.answers.map((x) => x.text),
                durationHours: 0,
                multiselect: Boolean(m.poll.multiselect),
              }}
            />
          </div>
        )}
        {m.attachments.map((a) =>
          a.url && a.contentType?.startsWith('image/') ? (
            <button
              key={a.id}
              type="button"
              className="my-1 block text-xs underline"
              onClick={() => setZoom({ url: a.url!, name: a.filename })}
            >
              🖼 {a.filename} (agrandir)
            </button>
          ) : (
            <p key={a.id} className="text-xs">
              📎{' '}
              {a.url ? (
                <a className="underline" href={a.url} target="_blank" rel="noopener noreferrer">
                  {a.filename}
                </a>
              ) : (
                a.filename
              )}{' '}
              ({Math.ceil(a.size / 1024)} Ko)
            </p>
          ),
        )}
        {m.embeds.map((e, i) => (
          <div key={i} className="my-1 max-w-md rounded-md border-l-4 bg-white/5 p-2 text-sm" style={{ borderColor: hexOf(e.color) }}>
            {e.title && <p className="font-medium">{e.title}</p>}
            {e.description && <p className="whitespace-pre-wrap text-dim">{e.description}</p>}
            {e.fields.map((f, j) => (
              <p key={j} className="text-xs">
                <strong>{f.name}</strong> {f.value}
              </p>
            ))}
            {e.footerText && <p className="mt-1 text-xs text-dim">{e.footerText}</p>}
          </div>
        ))}
        {m.reactions.length > 0 && (
          <p className="mt-1 flex flex-wrap gap-1 text-xs">
            {m.reactions.map((r, i) => (
              <Tag key={i}>
                {r.emojiId ? `:${r.name}:` : r.name} {r.count}
              </Tag>
            ))}
          </p>
        )}
        <div className="dcc-actions mt-1 flex flex-wrap items-center gap-1 text-xs text-dim">
          <button type="button" className="btn-quiet !min-h-8 !px-2 !py-1" onClick={onReply}>
            Répondre
          </button>
          {canReact && (
            <button type="button" className="btn-quiet !min-h-8 !px-2 !py-1" aria-expanded={picker} onClick={() => setPicker((v) => !v)}>
              Réagir
            </button>
          )}
          <details className="dcc-more relative">
            <summary className="btn-quiet !min-h-8 cursor-pointer list-none !px-2 !py-1" aria-label="Autres actions sur ce message">
              ⋯
            </summary>
            <ul className="absolute left-0 z-20 mt-1 min-w-48 space-y-0.5 rounded-lg border border-line bg-panel p-1 shadow-lg">
              {canPin && (
                <li>
                  <button type="button" className="dcc-chan w-full" onClick={() => void pin()}>
                    Épingler
                  </button>
                </li>
              )}
              <li>
                <a className="dcc-chan w-full" href={m.jump} target="_blank" rel="noopener noreferrer">
                  Ouvrir dans Discord
                </a>
              </li>
              {mine && canEdit && (
                <li>
                  <button type="button" className="dcc-chan w-full" onClick={onEdit}>
                    Modifier
                  </button>
                </li>
              )}
              {mine && canDelete && (
                <li>
                  <button type="button" className="dcc-chan w-full text-signal" disabled={busy} onClick={() => void remove()}>
                    Supprimer
                  </button>
                </li>
              )}
            </ul>
          </details>
        </div>
        {picker && (
          <ReactionPicker
            csrf={csrf}
            channelId={channelId}
            messageId={m.id}
            emojis={emojis}
            onDone={() => {
              setPicker(false);
              onChanged();
            }}
          />
        )}
        {note && (
          <p role="status" className="text-xs text-dim">
            {note}
          </p>
        )}
        {zoom && <Lightbox url={zoom.url} name={zoom.name} onClose={() => setZoom(null)} />}
      </div>
    </li>
  );
}

// ----------------------------------------------------------------------------------------------------------------- éditeur

function Composer({
  ov,
  channel,
  csrf,
  reply,
  editing,
  onCancel,
  onSent,
}: {
  ov: Overview;
  channel: Channel;
  csrf: string;
  reply: Msg | null;
  editing: Msg | null;
  onCancel: () => void;
  onSent: () => void;
}) {
  const draftKey = `dcc.draft.${channel.id}`;
  const [content, setContent] = useState(() => {
    if (editing) return editing.content;
    try {
      return window.sessionStorage.getItem(draftKey) ?? '';
    } catch {
      return '';
    }
  });
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    if (editing) return;
    try {
      if (content) window.sessionStorage.setItem(draftKey, content);
      else window.sessionStorage.removeItem(draftKey);
    } catch {
      /* stockage indisponible : le brouillon reste en mémoire */
    }
  }, [content, draftKey, editing]);
  const [embeds, setEmbeds] = useState<EmbedForm[]>(
    editing?.embeds.length
      ? editing.embeds.map((e) => ({
          ...emptyEmbed,
          title: e.title ?? '',
          description: e.description ?? '',
          footer: e.footerText ?? '',
          color: e.color === null ? emptyEmbed.color : hexOf(e.color),
        }))
      : [],
  );
  const [roles, setRoles] = useState<string[]>([]);
  const [everyone, setEveryone] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [tpl, setTpl] = useState('');
  const [smart, setSmart] = useState<{ id: string; name: string }[]>([]);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [phrase, setPhrase] = useState('');
  const [sensitive, setSensitive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'bad'; text: string; jump?: string; retry?: boolean } | null>(null);
  const key = useRef(newKey());
  const previews = useMemo(
    () => files.map((f) => ({ name: f.name, size: f.size, url: f.type.startsWith('image/') ? URL.createObjectURL(f) : null })),
    [files],
  );
  useEffect(() => () => previews.forEach((p) => p.url && URL.revokeObjectURL(p.url)), [previews]);
  const area = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!ov.can.smart) return;
    void api<{ smartTemplates: { id: string; name: string }[] }>('/api/admin/discord/drafts', csrf).then(
      (r) => r.ok && setSmart(r.data.smartTemplates),
    );
  }, [ov.can.smart, csrf]);

  const compose = () => ({
    content,
    embeds: embeds.map((e) => ({
      ...(e.title && { title: e.title }),
      ...(e.description && { description: e.description }),
      ...(e.color && { color: e.color }),
      ...(e.url && { url: e.url }),
      ...(e.imageUrl && { imageUrl: e.imageUrl }),
      ...(e.footer && { footer: e.footer }),
    })),
    replyToId: editing ? null : (reply?.id ?? null),
    roleIds: roles,
    everyone,
    workshopTemplateId: tpl || null,
  });

  const body = (extra: Record<string, unknown>) => {
    if (files.length === 0) return { json: { compose: compose(), ...extra } };
    return null;
  };

  async function call(path: string, extra: Record<string, unknown>, method: 'POST' | 'PATCH' = 'POST') {
    const b = body(extra);
    if (b) return api<Record<string, unknown>>(path, csrf, { method, json: b.json });
    const form = new FormData();
    form.set('payload', JSON.stringify({ compose: compose(), ...extra }));
    files.forEach((f) => form.append('files', f));
    try {
      const res = await fetch(path, { method, credentials: 'same-origin', body: form, headers: { 'x-csrf-token': csrf } });
      const j = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      return res.ok
        ? ({ ok: true, data: j } as const)
        : ({
            ok: false,
            status: res.status,
            code: typeof j.erreur === 'string' ? j.erreur : null,
            message: typeof j.message === 'string' ? j.message : 'Erreur',
            body: j,
          } as const);
    } catch {
      return { ok: false, status: 0, code: null, message: 'Réseau indisponible.', body: {} } as const;
    }
  }

  async function doPreview() {
    setBusy(true);
    setMsg(null);
    const r = await call(`/api/admin/discord/channels/${channel.id}/preview`, { idempotencyKey: key.current });
    setBusy(false);
    if (r.ok) setPreview(r.data as unknown as Preview);
    else {
      setPreview(null);
      setMsg({ tone: 'bad', text: failureText(r) });
    }
  }

  async function doSend() {
    setBusy(true);
    setMsg(null);
    const r = editing
      ? await call(`/api/admin/discord/channels/${channel.id}/messages/${editing.id}`, { idempotencyKey: key.current }, 'PATCH')
      : await call(`/api/admin/discord/channels/${channel.id}/messages`, {
          idempotencyKey: key.current,
          confirm: { collective: phrase || null, sensitive },
        });
    setBusy(false);
    if (r.ok) {
      const jump =
        typeof (r.data as { outcome?: { jump?: unknown } }).outcome?.jump === 'string'
          ? (r.data as { outcome: { jump: string } }).outcome.jump
          : undefined;
      const hhmm = new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
      setMsg({
        tone: 'ok',
        text: `${editing ? 'Message modifié' : 'Reçu par Discord : message envoyé sous l’identité d’El Zobbot'} à ${hhmm}.`,
        ...(jump && { jump }),
      });
      key.current = newKey();
      setContent('');
      setEmbeds([]);
      setFiles([]);
      setPreview(null);
      setPhrase('');
      setSensitive(false);
      setEveryone(false);
      setRoles([]);
      onSent();
    } else {
      const retryable = r.status === 429 || r.status === 0 || r.status >= 500;
      key.current = retryable ? key.current : newKey();
      if (r.status === 422) await doPreview();
      setMsg({ tone: 'bad', text: failureText(r), retry: retryable });
    }
  }

  const need = preview ? preview.needsCollectiveConfirmation.length > 0 || preview.needsSensitiveConfirmation.length > 0 : false;
  const ready =
    !!preview &&
    (preview.needsCollectiveConfirmation.length === 0 || phrase === ov.collectivePhrase) &&
    (preview.needsSensitiveConfirmation.length === 0 || sensitive);
  const insert = (t: string) => {
    const el = area.current;
    const at = el?.selectionStart ?? content.length;
    setContent((c) => `${c.slice(0, at)}${t}${c.slice(at)}`);
    el?.focus();
  };

  return (
    <form
      className={`dcc-composer space-y-3 rounded-xl border p-3 ${dragging ? 'border-dashed border-[color:var(--u)]' : 'border-line'}`}
      onDragOver={(e) => {
        if (editing || !ov.can.attach || !channel.access.bot.attach) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        setDragging(false);
        if (editing || !ov.can.attach || !channel.access.bot.attach) return;
        e.preventDefault();
        // Même contrôle que le sélecteur de fichiers ; le serveur revérifie type, signature et taille.
        setFiles(Array.from(e.dataTransfer.files).slice(0, ov.limits.files));
        setPreview(null);
      }}
      onPaste={(e) => {
        // Coller une image (capture d'écran) l'ajoute comme pièce jointe ; mêmes limites et mêmes contrôles serveur que le glisser-déposer.
        if (editing || !ov.can.attach || !channel.access.bot.attach) return;
        const pasted = Array.from(e.clipboardData.files).filter((f) => f.type.startsWith('image/'));
        if (pasted.length === 0) return;
        e.preventDefault();
        setFiles((fs) => [...fs, ...pasted].slice(0, ov.limits.files));
        setPreview(null);
      }}
      onSubmit={(e) => {
        e.preventDefault();
        void doPreview();
      }}
      aria-label={editing ? 'Modifier le message' : 'Nouveau message'}
    >
      <p className="flex flex-wrap items-center gap-2 text-xs text-dim">
        {editing ? 'Modification d’un message d’El Zobbot' : `Publier dans #${channel.name} en tant qu’El Zobbot`}
        {reply && !editing && (
          <Tag>
            Réponse à {reply.author.displayName}{' '}
            <button type="button" className="ml-1 underline" onClick={onCancel}>
              annuler
            </button>
          </Tag>
        )}
        {editing && (
          <button type="button" className="underline" onClick={onCancel}>
            annuler
          </button>
        )}
      </p>
      <label className="sr-only" htmlFor="dcc-text">
        Message
      </label>
      <textarea
        id="dcc-text"
        ref={area}
        className="input min-h-24 w-full"
        maxLength={2000}
        placeholder="Votre message (2000 caractères maximum)"
        value={content}
        onChange={(e) => {
          setContent(e.target.value);
          setPreview(null);
        }}
      />
      <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Émojis">
        <EmojiPicker emojis={ov.emojis} onPick={insert} />
        {/* Raccourcis d'émojis : sur téléphone, le sélecteur suffit (le compositeur reste compact). */}
        <span className="hidden flex-wrap items-center gap-1 sm:flex">
          {EMOJIS.slice(0, 8).map((e) => (
            <button key={e} type="button" className="btn-quiet !px-2 !py-1" onClick={() => insert(e)} aria-label={`Insérer ${e}`}>
              {e}
            </button>
          ))}
        </span>
      </div>

      {embeds.map((e, i) => (
        <fieldset key={i} className="space-y-2 rounded-lg border border-line p-2">
          <legend className="px-1 text-xs text-dim">Embed {i + 1}</legend>
          <input
            className="input w-full"
            placeholder="Titre"
            maxLength={256}
            value={e.title}
            onChange={(ev) => setEmbeds((a) => a.map((x, j) => (j === i ? { ...x, title: ev.target.value } : x)))}
            aria-label="Titre de l’embed"
          />
          <textarea
            className="input w-full"
            placeholder="Description"
            maxLength={4096}
            value={e.description}
            onChange={(ev) => setEmbeds((a) => a.map((x, j) => (j === i ? { ...x, description: ev.target.value } : x)))}
            aria-label="Description de l’embed"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              className="input"
              type="color"
              value={e.color}
              onChange={(ev) => setEmbeds((a) => a.map((x, j) => (j === i ? { ...x, color: ev.target.value } : x)))}
              aria-label="Couleur"
            />
            <input
              className="input"
              placeholder="Pied de l’embed"
              maxLength={2048}
              value={e.footer}
              onChange={(ev) => setEmbeds((a) => a.map((x, j) => (j === i ? { ...x, footer: ev.target.value } : x)))}
              aria-label="Pied de l’embed"
            />
            <input
              className="input"
              placeholder="Lien (https)"
              value={e.url}
              onChange={(ev) => setEmbeds((a) => a.map((x, j) => (j === i ? { ...x, url: ev.target.value } : x)))}
              aria-label="Lien de l’embed"
            />
            <input
              className="input"
              placeholder="Image (https)"
              value={e.imageUrl}
              onChange={(ev) => setEmbeds((a) => a.map((x, j) => (j === i ? { ...x, imageUrl: ev.target.value } : x)))}
              aria-label="Image de l’embed"
            />
          </div>
          <button
            type="button"
            className="btn-quiet"
            onClick={() => {
              setEmbeds((a) => a.filter((_, j) => j !== i));
              setPreview(null);
            }}
          >
            Retirer l’embed
          </button>
        </fieldset>
      ))}

      <div className="flex flex-wrap items-center gap-2">
        {embeds.length < 3 && channel.access.bot.embed && (
          <button type="button" className="btn-quiet" onClick={() => setEmbeds((a) => [...a, { ...emptyEmbed }])}>
            + Embed
          </button>
        )}
        {ov.can.attach && channel.access.bot.attach && !editing && (
          <label className="btn-quiet cursor-pointer">
            + Fichier
            <input
              type="file"
              className="sr-only"
              multiple
              accept=".png,.jpg,.jpeg,.gif,.webp,.pdf,.txt"
              onChange={(e) => {
                setFiles(Array.from(e.target.files ?? []).slice(0, ov.limits.files));
                setPreview(null);
              }}
            />
          </label>
        )}
        {smart.length > 0 && (
          <select
            className="input !w-auto"
            aria-label="Modèle de l’atelier SMART"
            value={tpl}
            onChange={(e) => {
              setTpl(e.target.value);
              setPreview(null);
            }}
          >
            <option value="">Atelier SMART : aucun</option>
            {smart.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        )}
      </div>
      {files.length > 0 && (
        <ul className="flex flex-wrap gap-2 text-xs text-dim" aria-label="Pièces jointes">
          {previews.map((p, i) => (
            <li key={`${p.name}-${i}`} className="flex items-center gap-2 rounded-lg border border-line p-1.5">
              {p.url ? (
                // eslint-disable-next-line @next/next/no-img-element -- aperçu local (blob:) d'un fichier choisi par l'utilisateur
                <img src={p.url} alt="" width={40} height={40} className="size-10 rounded object-cover" />
              ) : (
                <span aria-hidden="true" className="flex size-10 items-center justify-center rounded bg-white/5">
                  ▤
                </span>
              )}
              <span className="max-w-40 truncate">{p.name}</span>
              <span>{Math.max(1, Math.round(p.size / 1024))} Ko</span>
              <button
                type="button"
                className="btn-quiet !px-2 !py-1"
                aria-label={`Retirer ${p.name}`}
                onClick={() => {
                  setFiles((fs) => fs.filter((_, j) => j !== i));
                  setPreview(null);
                }}
              >
                ✕
              </button>
            </li>
          ))}
          <li className="self-center">types et poids vérifiés à l’envoi</li>
        </ul>
      )}

      {!editing && (
        <details className="text-sm">
          <summary className="cursor-pointer py-1 text-dim">Mentions (rôles, @everyone)</summary>
          <div className="mt-2 flex flex-wrap gap-2">
            {ov.roles
              .filter((r) => r.mentionable)
              .slice(0, 20)
              .map((r) => (
                <label key={r.id} className="flex items-center gap-1 text-xs">
                  <input
                    type="checkbox"
                    checked={roles.includes(r.id)}
                    onChange={() => {
                      setRoles((a) => (a.includes(r.id) ? a.filter((x) => x !== r.id) : [...a, r.id].slice(0, 10)));
                      setContent((c) => (c.includes(`<@&${r.id}>`) ? c : `${c}${c ? ' ' : ''}<@&${r.id}>`));
                      setPreview(null);
                    }}
                  />
                  @{r.name}
                </label>
              ))}
            <label className="flex items-center gap-1 text-xs">
              <input
                type="checkbox"
                checked={everyone}
                onChange={(e) => {
                  setEveryone(e.target.checked);
                  setPreview(null);
                }}
                disabled={!channel.access.bot.mentionEveryone}
              />
              Autoriser @everyone / @here {!channel.access.bot.mentionEveryone && '(droit du bot manquant)'}
            </label>
          </div>
        </details>
      )}

      {preview && (
        <div className="rounded-lg border border-line bg-white/5 p-3 text-sm" aria-label="Aperçu">
          <p className="mb-1 text-xs text-dim">Aperçu (rien n’est encore envoyé)</p>
          {preview.body.content && <p className="whitespace-pre-wrap break-words">{preview.body.content}</p>}
          {preview.body.embeds?.map((e, i) => (
            <div
              key={i}
              className="my-1 rounded border-l-4 bg-black/20 p-2"
              style={{ borderColor: e.color !== undefined ? hexOf(e.color) : 'var(--u)' }}
            >
              {e.title && <p className="font-medium">{e.title}</p>}
              {e.description && <p className="whitespace-pre-wrap text-dim">{e.description}</p>}
            </div>
          ))}
          {preview.attachments.map((a) => (
            <p key={a.name} className="text-xs">
              📎 {a.name}
            </p>
          ))}
          {preview.issues.map((s) => (
            <p key={s} className="text-xs text-amber-300">
              ⚠ {s}
            </p>
          ))}
          {preview.needsCollectiveConfirmation.length > 0 && (
            <label className="mt-2 block text-xs">
              Mention collective ({preview.needsCollectiveConfirmation.join(', ')}). Recopiez : <code>{ov.collectivePhrase}</code>
              <input className="input mt-1 w-full" value={phrase} onChange={(e) => setPhrase(e.target.value)} autoComplete="off" />
            </label>
          )}
          {preview.needsSensitiveConfirmation.length > 0 && (
            <label className="mt-2 flex items-start gap-2 text-xs">
              <input type="checkbox" checked={sensitive} onChange={(e) => setSensitive(e.target.checked)} />
              <span>{preview.needsSensitiveConfirmation.join(' ')} Je confirme la publication.</span>
            </label>
          )}
        </div>
      )}
      {msg && (
        <p role="status" className={`text-sm ${msg.tone === 'ok' ? 'text-emerald-300' : 'text-signal'}`}>
          {msg.text}
          {msg.jump && (
            <>
              {' '}
              <a className="underline" href={msg.jump} target="_blank" rel="noreferrer noopener">
                Voir sur Discord
              </a>
            </>
          )}
          {msg.retry && (
            <>
              {' '}
              <button type="button" className="btn !py-1" disabled={busy} onClick={() => void doSend()}>
                Réessayer l’envoi (sans doublon)
              </button>
            </>
          )}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="btn" disabled={busy || (!content.trim() && embeds.length === 0 && files.length === 0)}>
          Prévisualiser (facultatif)
        </button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy || (!content.trim() && embeds.length === 0 && files.length === 0 && !editing) || (need && !ready)}
          onClick={() => void doSend()}
        >
          {busy ? 'Envoi…' : editing ? 'Enregistrer la modification' : 'Envoyer comme El Zobbot'}
        </button>
      </div>
    </form>
  );
}

// ----------------------------------------------------------------------------------------------------------------- brouillons, journal, réglages

function DraftsPanel({ csrf, channelId }: { csrf: string; channelId: string | null }) {
  const [list, setList] = useState<Draft[] | null>(null);
  const [name, setName] = useState('');
  const [text, setText] = useState('');
  const [kind, setKind] = useState<'DRAFT' | 'TEMPLATE'>('TEMPLATE');
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    const r = await api<{ drafts: Draft[] }>('/api/admin/discord/drafts', csrf);
    if (r.ok) setList(r.data.drafts);
    else setErr(r.message);
  }, [csrf]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);
  async function save() {
    const r = await api('/api/admin/discord/drafts', csrf, {
      method: 'POST',
      json: { kind, name, channelId: kind === 'DRAFT' ? channelId : null, compose: { content: text } },
    });
    if (r.ok) {
      setName('');
      setText('');
      setErr(null);
      void load();
    } else setErr(r.message);
  }
  async function del(id: string) {
    await api(`/api/admin/discord/drafts?id=${id}`, csrf, { method: 'DELETE' });
    void load();
  }
  if (err && !list) return <ErrorBox message={err} onRetry={() => void load()} />;
  if (!list) return <Loading />;
  return (
    <div className="space-y-3 text-sm">
      <p className="text-xs text-dim">
        Brouillons et modèles : seul le texte que vous écrivez ici est enregistré, jamais une conversation.
      </p>
      {list.length === 0 && <p className="text-dim">Aucun brouillon ni modèle.</p>}
      <ul className="space-y-2">
        {list.map((d) => (
          <li key={d.id} className="rounded-lg border border-line p-2">
            <p className="flex items-center gap-2">
              <strong className="font-medium">{d.name}</strong>
              <Tag>{d.kind === 'TEMPLATE' ? 'modèle' : 'brouillon'}</Tag>
            </p>
            <p className="line-clamp-2 text-xs text-dim">{d.compose.content}</p>
            <button type="button" className="mt-1 text-xs underline" onClick={() => void navigator.clipboard.writeText(d.compose.content)}>
              Copier le texte
            </button>{' '}
            <button type="button" className="mt-1 text-xs underline" onClick={() => void del(d.id)}>
              Supprimer
            </button>
          </li>
        ))}
      </ul>
      <div className="space-y-2 border-t border-line pt-3">
        <input
          className="input w-full"
          placeholder="Nom (80 car. max)"
          maxLength={80}
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-label="Nom du brouillon"
        />
        <textarea
          className="input w-full"
          placeholder="Texte"
          maxLength={2000}
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label="Texte du brouillon"
        />
        <select className="input w-full" value={kind} onChange={(e) => setKind(e.target.value as 'DRAFT' | 'TEMPLATE')} aria-label="Type">
          <option value="TEMPLATE">Modèle réutilisable</option>
          <option value="DRAFT">Brouillon (lié au salon ouvert)</option>
        </select>
        {err && <p className="text-xs text-signal">{err}</p>}
        <button type="button" className="btn" disabled={!name.trim() || !text.trim()} onClick={() => void save()}>
          Enregistrer
        </button>
      </div>
    </div>
  );
}

function JournalPanel({ csrf }: { csrf: string }) {
  const [rows, setRows] = useState<LogEntry[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    void api<{ entries: LogEntry[] }>('/api/admin/discord/log', csrf).then((r) => (r.ok ? setRows(r.data.entries) : setErr(r.message)));
  }, [csrf]);
  if (err) return <ErrorBox message={err} />;
  if (!rows) return <Loading />;
  if (rows.length === 0) return <p className="text-sm text-dim">Aucune action enregistrée.</p>;
  const label: Record<string, string> = {
    SEND: 'Envoi',
    REPLY: 'Réponse',
    EDIT: 'Modification',
    DELETE: 'Suppression',
    SETTINGS: 'Réglages',
    OPEN: 'Ouverture',
  };
  return (
    <ul className="space-y-2 text-xs">
      {rows.slice(0, 40).map((r, i) => (
        <li key={i} className="rounded-lg border border-line p-2">
          <p>
            <strong className="font-medium">{r.actor}</strong> · {label[r.action] ?? r.action}{' '}
            {r.status && (
              <Tag tone={r.status === 'SENT' ? 'ok' : r.status === 'PENDING' ? 'warn' : 'bad'}>
                {r.status === 'SENT' ? 'réussi' : r.status === 'PENDING' ? 'en attente' : 'erreur'}
              </Tag>
            )}
          </p>
          <p className="text-dim">
            {formatDate(r.at)}
            {r.channelId ? ` · salon ${r.channelId}` : ''}
            {r.collective ? ' · mention collective' : ''}
            {r.attachments ? ` · ${r.attachments} fichier(s)` : ''}
            {r.errorCode ? ` · ${r.errorCode}` : ''}
          </p>
        </li>
      ))}
    </ul>
  );
}

function SettingsPanel({ ov, csrf, onSaved }: { ov: Overview; csrf: string; onSaved: () => void }) {
  const [read, setRead] = useState(ov.settings.readEnabled);
  const [send, setSend] = useState(ov.settings.sendEnabled);
  const [blocked, setBlocked] = useState(ov.settings.blockedChannelIds.join('\n'));
  const [msg, setMsg] = useState<string | null>(null);
  async function save() {
    const ids = blocked.split(/[\s,]+/).filter(Boolean);
    const r = await api('/api/admin/discord/settings', csrf, {
      method: 'PUT',
      json: { readEnabled: read, sendEnabled: send, blockedChannelIds: ids },
    });
    setMsg(r.ok ? 'Réglages enregistrés (journalisés).' : r.message);
    if (r.ok) onSaved();
  }
  return (
    <div className="space-y-3 text-sm">
      <label className="flex items-start gap-2">
        <input
          type="checkbox"
          checked={read}
          onChange={(e) => {
            setRead(e.target.checked);
            if (!e.target.checked) setSend(false);
          }}
        />
        <span>
          Autoriser la lecture à la demande des salons{' '}
          <span className="block text-xs text-dim">Rien n’est stocké : les messages ne transitent que vers votre navigateur.</span>
        </span>
      </label>
      <label className="flex items-start gap-2">
        <input type="checkbox" checked={send} disabled={!read} onChange={(e) => setSend(e.target.checked)} />
        <span>
          Autoriser l’envoi sous l’identité d’El Zobbot{' '}
          <span className="block text-xs text-dim">Chaque action est attribuée à l’administrateur qui l’a faite.</span>
        </span>
      </label>
      <label className="block">
        <span className="text-xs text-dim">Salons exclus (identifiants, un par ligne)</span>
        <textarea className="input mt-1 w-full" value={blocked} onChange={(e) => setBlocked(e.target.value)} />
      </label>
      {msg && (
        <p role="status" className="text-xs">
          {msg}
        </p>
      )}
      <button type="button" className="btn btn-primary" onClick={() => void save()}>
        Enregistrer
      </button>
    </div>
  );
}
