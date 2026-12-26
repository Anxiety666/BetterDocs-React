'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/client-api';
import { formatDate } from '@/lib/format';
import { ErrorBox, Loading } from './ui/states';
import { GameIcon } from './ui/game-icon';

/** Outils du centre Discord (13.7.4) : réactions, épingles, profil de membre, sondages, annonces programmées. */

export const newKey = () => `dcc${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`.slice(0, 40).padEnd(16, '0');

const ERR: Record<string, string> = {
  module_desactive: 'Le module est désactivé dans les réglages.',
  bot_sans_droit: 'Le bot n’a pas le droit nécessaire dans ce salon.',
  droit_discord_manquant: 'Votre compte n’a pas ce droit sur Discord.',
  discord_indisponible: 'Discord est injoignable pour le moment.',
  confirmation_mention_collective: 'Mention collective : recopiez la phrase de confirmation.',
  date_trop_proche: 'La publication doit être programmée au moins une minute à l’avance.',
  date_trop_lointaine: 'La publication ne peut pas être programmée à plus de 90 jours.',
  trop_d_annonces: 'Trop d’annonces en attente de publication.',
  trop_d_annonces_salon: 'Trop d’annonces en attente pour ce salon.',
  sondage_invalide: 'Sondage invalide (2 à 10 réponses, 55 caractères au plus).',
  deja_annulee_ou_publiee: 'Cette annonce est déjà publiée, annulée ou en cours de publication.',
};
export const explain = (code: string | null | undefined, fallback: string) => ERR[code ?? ''] ?? fallback;

function Note({ tone, children }: { tone: 'ok' | 'bad'; children: React.ReactNode }) {
  return (
    <p role={tone === 'bad' ? 'alert' : 'status'} className={`text-sm ${tone === 'ok' ? 'text-emerald-300' : 'text-red-300'}`}>
      {children}
    </p>
  );
}

// ----------------------------------------------------------------------------------------------------------------- réactions

const QUICK = ['👍', '🎉', '🔥', '✅', '⚠️', '📣', '🛡️', '⚔️', '💬', '🙏', '👀', '❤️', '🚀', '📌', '⏰', '😀'];

/** Sélecteur d'émojis (usuels + émojis du serveur) pour la réaction d'El Zobbot ; elle n'imite jamais celle d'un membre. */
export function ReactionPicker({
  csrf,
  channelId,
  messageId,
  emojis,
  onDone,
}: {
  csrf: string;
  channelId: string;
  messageId: string;
  emojis: { id: string; name: string; animated: boolean }[];
  onDone: () => void;
}) {
  const [on, setOn] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  async function pick(emoji: { unicode: string } | { emojiId: string }) {
    setMsg(null);
    const r = await api(`/api/admin/discord/channels/${channelId}/messages/${messageId}/reaction`, csrf, {
      method: 'POST',
      json: { emoji, on },
    });
    if (r.ok) onDone();
    else setMsg(explain(r.code, r.message));
  }
  return (
    <div className="mt-1 rounded-md border border-line bg-white/5 p-2" role="group" aria-label="Choisir une réaction d’El Zobbot">
      <label className="mb-1 flex items-center gap-2 text-xs text-dim">
        <input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} />
        {on ? 'Ajouter la réaction d’El Zobbot' : 'Retirer la réaction d’El Zobbot'}
      </label>
      <div className="flex flex-wrap gap-1">
        {QUICK.map((e) => (
          <button
            key={e}
            type="button"
            className="btn-quiet !min-h-9 px-2"
            aria-label={`Réaction ${e}`}
            onClick={() => void pick({ unicode: e })}
          >
            {e}
          </button>
        ))}
        {emojis.slice(0, 24).map((e) => (
          <button key={e.id} type="button" className="btn-quiet !min-h-9 px-2 text-xs" onClick={() => void pick({ emojiId: e.id })}>
            :{e.name}:
          </button>
        ))}
      </div>
      {msg && <Note tone="bad">{msg}</Note>}
    </div>
  );
}

// ----------------------------------------------------------------------------------------------------------------- épingles

interface Pin {
  id: string;
  content: string;
  author: { displayName: string };
  timestamp: string;
  jump: string;
}

export function PinsPanel({ csrf, channelId, canPin }: { csrf: string; channelId: string | null; canPin: boolean }) {
  const [pins, setPins] = useState<Pin[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!channelId) return;
    setErr(null);
    const r = await api<{ pins: Pin[] }>(`/api/admin/discord/channels/${channelId}/pins`, csrf);
    if (r.ok) setPins(r.data.pins);
    else setErr(explain(r.code, r.message));
  }, [channelId, csrf]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- chargement des données à l’ouverture du panneau
    setPins(null);
    void load();
  }, [load]);
  async function unpin(id: string) {
    const r = await api(`/api/admin/discord/channels/${channelId}/messages/${id}/pin`, csrf, { method: 'DELETE' });
    if (r.ok) void load();
    else setErr(explain(r.code, r.message));
  }
  if (!channelId) return <p className="p-3 text-sm text-dim">Choisissez un salon.</p>;
  if (err) return <ErrorBox message={err} />;
  if (!pins) return <Loading />;
  return (
    <div className="space-y-2 p-1">
      <p className="text-xs text-dim">Messages épinglés du salon, lus à la demande sur Discord.</p>
      {pins.length === 0 && <p className="text-sm text-dim">Aucun message épinglé.</p>}
      <ul className="space-y-2">
        {pins.map((p) => (
          <li key={p.id} className="rounded-md border border-line p-2 text-sm">
            <p className="text-xs text-dim">
              {p.author.displayName} · {formatDate(p.timestamp)}
            </p>
            <p className="whitespace-pre-wrap break-words">{p.content || 'Message sans texte'}</p>
            <p className="mt-1 flex gap-3 text-xs">
              <a className="underline" href={p.jump} target="_blank" rel="noopener noreferrer">
                Ouvrir dans Discord
              </a>
              {canPin && (
                <button type="button" className="underline" onClick={() => void unpin(p.id)}>
                  Désépingler
                </button>
              )}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ----------------------------------------------------------------------------------------------------------------- profil membre

interface MemberView {
  id: string;
  username: string;
  displayName: string;
  avatar: string | null;
  bot: boolean;
  joinedAt: string | null;
  timeoutUntil: string | null;
  roles: { id: string; name: string; color: number }[];
}

/** Aperçu d'un membre : seulement ce que le bot peut lire (pseudo, rôles, arrivée). Jamais de message privé ni d'historique. */
export function MemberCard({ csrf, userId, onClose }: { csrf: string; userId: string; onClose: () => void }) {
  const [m, setM] = useState<MemberView | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void api<MemberView>(`/api/admin/discord/members/${userId}`, csrf).then((r) => {
      if (!live) return;
      if (r.ok) setM(r.data);
      else setErr(explain(r.code, r.message));
    });
    return () => {
      live = false;
    };
  }, [userId, csrf]);
  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-label="Profil du membre"
      className="dcc-pop rounded-lg border border-line bg-[color:var(--surface,#14161c)] p-3 text-sm shadow-lg"
    >
      <p className="flex items-center justify-between">
        <strong className="font-medium">Profil</strong>
        <button type="button" className="btn-quiet !min-h-9" onClick={onClose}>
          Fermer
        </button>
      </p>
      {err && <ErrorBox message={err} />}
      {!m && !err && <Loading />}
      {m && (
        <div className="mt-2 space-y-1">
          <p>
            <strong>{m.displayName}</strong> <span className="text-dim">@{m.username}</span>{' '}
            {m.bot && <span className="text-xs">(bot)</span>}
          </p>
          {m.joinedAt && <p className="text-xs text-dim">Arrivé le {formatDate(m.joinedAt)}</p>}
          {m.timeoutUntil && <p className="text-xs text-amber-300">Exclu temporairement jusqu’au {formatDate(m.timeoutUntil)}</p>}
          <p className="flex flex-wrap gap-1 pt-1">
            {m.roles.length === 0 && <span className="text-xs text-dim">Aucun rôle</span>}
            {m.roles.map((r) => (
              <span key={r.id} className="rounded-full border border-line px-2 py-0.5 text-xs">
                {r.name}
              </span>
            ))}
          </p>
          <p className="text-xs text-dim">Informations accessibles au bot uniquement ; aucun message privé n’est jamais lu.</p>
        </div>
      )}
    </div>
  );
}

// ----------------------------------------------------------------------------------------------------------------- sondage + programmation

export interface PollDraft {
  question: string;
  answers: string[];
  durationHours: number;
  multiselect: boolean;
}
export const emptyPoll = (): PollDraft => ({ question: '', answers: ['', ''], durationHours: 24, multiselect: false });

/** Création d'un sondage Discord natif : aperçu fidèle, 2 à 10 réponses. */
export function PollFields({ poll, onChange }: { poll: PollDraft; onChange: (p: PollDraft) => void }) {
  return (
    <fieldset className="space-y-2 rounded-md border border-line p-2">
      <legend className="px-1 text-xs text-dim">Sondage Discord</legend>
      <label className="block text-sm">
        Question
        <input
          className="input w-full"
          maxLength={300}
          value={poll.question}
          onChange={(e) => onChange({ ...poll, question: e.target.value })}
        />
      </label>
      {poll.answers.map((a, i) => (
        <label key={i} className="block text-sm">
          Réponse {i + 1}
          <input
            className="input w-full"
            maxLength={55}
            value={a}
            onChange={(e) => onChange({ ...poll, answers: poll.answers.map((x, j) => (j === i ? e.target.value : x)) })}
          />
        </label>
      ))}
      <div className="flex flex-wrap items-center gap-3 text-sm">
        {poll.answers.length < 10 && (
          <button type="button" className="btn-quiet" onClick={() => onChange({ ...poll, answers: [...poll.answers, ''] })}>
            + Réponse
          </button>
        )}
        {poll.answers.length > 2 && (
          <button type="button" className="btn-quiet" onClick={() => onChange({ ...poll, answers: poll.answers.slice(0, -1) })}>
            − Réponse
          </button>
        )}
        <label className="flex items-center gap-1">
          Durée (h)
          <input
            type="number"
            className="input !w-24"
            min={1}
            max={768}
            value={poll.durationHours}
            onChange={(e) => onChange({ ...poll, durationHours: Math.max(1, Math.min(768, Number(e.target.value) || 24)) })}
          />
        </label>
        <label className="flex items-center gap-1">
          <input type="checkbox" checked={poll.multiselect} onChange={(e) => onChange({ ...poll, multiselect: e.target.checked })} />
          Choix multiples
        </label>
      </div>
      <PollPreview poll={poll} />
    </fieldset>
  );
}

export function PollPreview({ poll }: { poll: PollDraft }) {
  return (
    <div className="rounded-md bg-white/5 p-2 text-sm" aria-label="Aperçu du sondage">
      <GameIcon id="sondage" size={40} />
      <p className="font-medium">{poll.question || 'Votre question'}</p>
      <ul className="mt-1 space-y-1">
        {poll.answers.map((a, i) => (
          <li key={i} className="rounded border border-line px-2 py-1 text-dim">
            {a || `Réponse ${i + 1}`}
          </li>
        ))}
      </ul>
      <p className="mt-1 text-xs text-dim">
        {poll.multiselect ? 'Plusieurs réponses possibles' : 'Une seule réponse'} · {poll.durationHours} h
      </p>
    </div>
  );
}

const pollBody = (p: PollDraft) => ({
  question: p.question.trim(),
  answers: p.answers.map((a) => a.trim()).filter(Boolean),
  durationHours: p.durationHours,
  multiselect: p.multiselect,
});

interface Scheduled {
  id: string;
  channelId: string;
  channelName: string | null;
  title: string;
  status: 'SCHEDULED' | 'PUBLISHING' | 'PUBLISHED' | 'CANCELLED' | 'FAILED';
  scheduledFor: string;
  hasPoll: boolean;
  excerpt: string;
  collectiveMention: boolean;
  errorCode: string | null;
  attempts: number;
  maxAttempts: number;
  nextAttemptAt: string | null;
  jump: string | null;
}
const ERROR_LABEL: Record<string, string> = {
  discord_unavailable: 'Discord est resté injoignable : abandon après les tentatives autorisées',
  author_revoked: 'Droits de l’auteur retirés : annonce non publiée',
  center_disabled: 'Envoi désactivé ou salon exclu : annonce non publiée',
  missing_permissions: 'Le bot n’a plus les droits nécessaires dans ce salon',
  channel_not_found: 'Salon introuvable',
  collective_not_confirmed: 'Mention collective non confirmée',
};
const STATUS: Record<Scheduled['status'], string> = {
  SCHEDULED: 'Programmée',
  PUBLISHING: 'Publication en cours',
  PUBLISHED: 'Publiée',
  CANCELLED: 'Annulée',
  FAILED: 'Échec',
};

/** Atelier de communication : annonces programmées (file SMART AUTOMATION), sondages, historique, annulation avant publication. */
export function SchedulePanel({
  csrf,
  channelId,
  channelName,
  canPoll,
  collectivePhrase,
  onPublished,
}: {
  csrf: string;
  channelId: string | null;
  channelName: string | null;
  canPoll: boolean;
  collectivePhrase: string;
  onPublished: () => void;
}) {
  const [tab, setTab] = useState<'new' | 'open' | 'history'>('new');
  const [items, setItems] = useState<Scheduled[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [when, setWhen] = useState('');
  const [withPoll, setWithPoll] = useState(false);
  const [poll, setPoll] = useState<PollDraft>(emptyPoll());
  const [everyone, setEveryone] = useState(false);
  const [phrase, setPhrase] = useState('');
  const [busy, setBusy] = useState(false);
  const [needSensitive, setNeedSensitive] = useState(false);
  const [sensitive, setSensitive] = useState(false);
  const [key, setKey] = useState(newKey());

  const load = useCallback(
    async (history: boolean) => {
      setErr(null);
      const r = await api<{ items: Scheduled[] }>(`/api/admin/discord/schedule${history ? '?vue=historique' : ''}`, csrf);
      if (r.ok) setItems(r.data.items);
      else setErr(explain(r.code, r.message));
    },
    [csrf],
  );
  useEffect(() => {
    if (tab === 'new') return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- chargement des données à l’ouverture du panneau
    setItems(null);
    void load(tab === 'history');
  }, [tab, load]);

  async function submit(now: boolean) {
    if (!channelId) return;
    setBusy(true);
    setMsg(null);
    const compose = { content: text, embeds: [], replyToId: null, roleIds: [], everyone, workshopTemplateId: null };
    const pollPayload = withPoll ? pollBody(poll) : undefined;
    const r = now
      ? await api(`/api/admin/discord/channels/${channelId}/messages`, csrf, {
          method: 'POST',
          json: {
            idempotencyKey: key,
            compose,
            ...(pollPayload && { poll: pollPayload }),
            confirm: { collective: everyone ? phrase : undefined, sensitive },
          },
        })
      : await api(`/api/admin/discord/schedule`, csrf, {
          method: 'POST',
          json: {
            channelId,
            title: title || 'Annonce',
            compose,
            ...(pollPayload && { poll: pollPayload }),
            scheduledFor: new Date(when).toISOString(),
            idempotencyKey: key,
            confirm: { collective: everyone ? phrase : undefined, sensitive },
          },
        });
    setBusy(false);
    if (!r.ok && r.code === 'confirmation_requise') setNeedSensitive(true);
    if (r.ok) {
      setNeedSensitive(false);
      setSensitive(false);
      setMsg({ tone: 'ok', text: now ? 'Publié sous l’identité d’El Zobbot.' : 'Annonce programmée.' });
      setKey(newKey());
      setText('');
      setTitle('');
      setPhrase('');
      setEveryone(false);
      setWithPoll(false);
      setPoll(emptyPoll());
      if (now) onPublished();
      else setTab('open');
    } else setMsg({ tone: 'bad', text: explain(r.code, r.message) });
  }
  async function cancel(id: string) {
    if (!window.confirm('Annuler cette annonce avant sa publication ?')) return;
    const r = await api(`/api/admin/discord/schedule/${id}`, csrf, { method: 'DELETE' });
    if (r.ok) void load(false);
    else setErr(explain(r.code, r.message));
  }
  const valid = Boolean(channelId) && (text.trim() || (withPoll && poll.question.trim())) && (!everyone || phrase === collectivePhrase);
  return (
    <div className="space-y-3 p-1" aria-label="Atelier de communication">
      <div className="flex items-center gap-2 text-sm text-dim">
        <GameIcon id="annonce-programmee" size={36} />
        <span>Annonces, sondages et publications programmées</span>
      </div>
      <div role="tablist" className="flex gap-2 text-sm">
        {(
          [
            ['new', 'Créer'],
            ['open', 'En attente'],
            ['history', 'Historique'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            role="tab"
            type="button"
            aria-selected={tab === id}
            className={`btn-quiet ${tab === id ? 'ring-1 ring-[color:var(--u)]' : ''}`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === 'new' && (
        <div className="space-y-2">
          <p className="text-xs text-dim">
            Salon : {channelName ? `#${channelName}` : 'choisissez un salon dans la liste'}. Les envois passent par la file d’automatisation
            existante.
          </p>
          <label className="block text-sm">
            Titre interne
            <input className="input w-full" maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label className="block text-sm">
            Texte
            <textarea className="input min-h-24 w-full" maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          <div className="rounded-md bg-white/5 p-2 text-sm" aria-label="Aperçu du message">
            <p className="text-xs text-dim">Aperçu</p>
            <p className="whitespace-pre-wrap break-words">{text || 'Votre message'}</p>
          </div>
          {canPoll && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={withPoll} onChange={(e) => setWithPoll(e.target.checked)} />
              Ajouter un sondage
            </label>
          )}
          {withPoll && <PollFields poll={poll} onChange={setPoll} />}
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={everyone} onChange={(e) => setEveryone(e.target.checked)} />
            Mention collective (@everyone / @here)
          </label>
          {everyone && (
            <label className="block text-sm">
              Recopiez : <code>{collectivePhrase}</code>
              <input className="input w-full" value={phrase} onChange={(e) => setPhrase(e.target.value)} autoComplete="off" />
            </label>
          )}
          {needSensitive && (
            <label className="flex items-center gap-2 text-sm text-amber-300">
              <input type="checkbox" checked={sensitive} onChange={(e) => setSensitive(e.target.checked)} />
              Je confirme la publication dans ce salon sensible
            </label>
          )}
          <label className="block text-sm">
            Publier le
            <input type="datetime-local" className="input w-full" value={when} onChange={(e) => setWhen(e.target.value)} />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn" disabled={busy || !valid || !when} onClick={() => void submit(false)}>
              Programmer
            </button>
            <button type="button" className="btn-quiet" disabled={busy || !valid} onClick={() => void submit(true)}>
              Publier maintenant
            </button>
          </div>
          {msg && <Note tone={msg.tone}>{msg.text}</Note>}
        </div>
      )}
      {tab !== 'new' && err && <ErrorBox message={err} />}
      {tab !== 'new' && !err && !items && <Loading />}
      {tab !== 'new' && items && (
        <ul className="space-y-2">
          {items.length === 0 && (
            <li className="flex items-center gap-3 text-sm text-dim">
              <GameIcon id={tab === 'open' ? 'vide-annonces' : 'vide-historique'} size={56} />
              {tab === 'open' ? 'Aucune annonce en attente.' : 'Aucune publication.'}
            </li>
          )}
          {items.map((a) => (
            <li key={a.id} className="rounded-md border border-line p-2 text-sm">
              <p className="flex flex-wrap items-center gap-2">
                <strong className="font-medium">{a.title}</strong>
                <span className="rounded-full border border-line px-2 text-xs">{STATUS[a.status]}</span>
                {a.hasPoll && <span className="text-xs">Sondage</span>}
                {a.collectiveMention && <span className="text-xs text-amber-300">Mention collective</span>}
              </p>
              <p className="text-xs text-dim">
                #{a.channelName ?? a.channelId} · {formatDate(a.scheduledFor)}
              </p>
              {a.excerpt && <p className="truncate text-xs">{a.excerpt}</p>}
              {a.attempts > 0 && (a.status === 'SCHEDULED' || a.status === 'PUBLISHING') && (
                <p className="text-xs text-amber-300" role="status">
                  Discord injoignable : tentative {a.attempts} sur {a.maxAttempts}
                  {a.nextAttemptAt ? ` · prochaine à ${formatDate(a.nextAttemptAt)}` : ''}. Les droits de l’auteur sont revérifiés à chaque
                  tentative.
                </p>
              )}
              {a.errorCode && (
                <p className="text-xs text-red-300">
                  {ERROR_LABEL[a.errorCode] ?? 'Échec'} (code : {a.errorCode})
                </p>
              )}
              <p className="mt-1 flex gap-3 text-xs">
                {a.status === 'SCHEDULED' && (
                  <button type="button" className="underline" onClick={() => void cancel(a.id)}>
                    Annuler avant publication
                  </button>
                )}
                {a.jump && (
                  <a className="underline" href={a.jump} target="_blank" rel="noopener noreferrer">
                    Ouvrir dans Discord
                  </a>
                )}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ----------------------------------------------------------------------------------------------------------------- image plein écran

export function Lightbox({ url, name, onClose }: { url: string; name: string; onClose: () => void }) {
  useEffect(() => {
    const h = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Image ${name}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
      onClick={onClose}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt={name} className="max-h-full max-w-full rounded-md object-contain" referrerPolicy="no-referrer" />
      <button type="button" className="btn absolute right-4 top-4" onClick={onClose}>
        Fermer
      </button>
    </div>
  );
}
