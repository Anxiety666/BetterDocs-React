'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/client-api';
import { UNSAVED_MESSAGE } from '@/lib/use-unsaved-guard';
import { formatDate } from '@/lib/format';
import { IMPORTANCE_LABEL, IMPORTANCE_STYLE } from './announcement-card';
import { useFeedback } from './feedback';
import { Icon } from './icons';
import { RoleChip } from './role-chip';
import { Empty, ErrorBox, Loading } from './ui/states';

type Importance = 'INFO' | 'IMPORTANT' | 'URGENT';
type Status = 'active' | 'scheduled' | 'expired' | 'archived' | 'all';
interface Ann {
  id: string;
  title: string;
  content: string;
  importance: Importance;
  pinned: boolean;
  publishAt: string;
  expiresAt: string | null;
  archivedAt: string | null;
  status: Exclude<Status, 'all'>;
  version: number;
  author: string;
  updatedBy: string | null;
  roles: { id: string; name: string; missing: boolean }[];
  discord: DiscordState | null;
}
interface DiscordState {
  status: 'PENDING' | 'PUBLISHED' | 'ERROR' | 'DELETED';
  channelId: string;
  mentionRoleId: string | null;
  lastError: string | null;
  messageUrl: string | null;
  deleteRequested: boolean;
}
interface Listing {
  announcements: Ann[];
  total: number;
  page: number;
  pageCount: number;
  can: { create: boolean; update: boolean; archive: boolean };
  discordConfigured: boolean;
}
interface RoleOpt {
  id: string;
  name: string;
  color: number;
}

const TABS: [Status, string][] = [
  ['active', 'En cours'],
  ['scheduled', 'Programmées'],
  ['expired', 'Expirées'],
  ['archived', 'Archivées'],
  ['all', 'Toutes'],
];
const DISCORD_STATUS: Record<DiscordState['status'], string> = {
  PENDING: 'Discord : en attente',
  PUBLISHED: 'Discord : publiée',
  ERROR: 'Discord : en erreur',
  DELETED: 'Discord : retirée',
};
const DISCORD_ERRORS: Record<string, string> = {
  channel_not_found: 'Le salon est introuvable.',
  missing_permissions: 'Le bot n’a pas les droits nécessaires dans le salon.',
  channel_not_private: 'Le salon est accessible à des membres non ciblés : annonce non publiée (ou message retiré).',
  mention_not_allowed: 'Le rôle à mentionner n’est plus autorisé.',
  message_missing: 'Le message a été supprimé sur Discord.',
  discord_unavailable: 'Discord est injoignable.',
  rejected: 'Discord a refusé le message.',
  unknown: 'Erreur inattendue.',
};
const STATUS_LABEL = { active: 'En cours', scheduled: 'Programmée', expired: 'Expirée', archived: 'Archivée' } as const;

/** Date ISO -> valeur d'un champ datetime-local (heure locale du navigateur). */
function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
const fromLocalInput = (v: string): string | null => (v ? new Date(v).toISOString() : null);

interface Draft {
  id: string | null;
  version: number;
  title: string;
  content: string;
  importance: Importance;
  pinned: boolean;
  publishAt: string;
  expiresAt: string;
  roleIds: string[];
  /** Publier aussi sur Discord (case cochée à l'ouverture si l'annonce l'est déjà). */
  discord: boolean;
  hadDiscord: boolean;
  mentionRoleId: string;
}
const blank = (): Draft => ({
  id: null,
  version: 0,
  title: '',
  content: '',
  importance: 'INFO',
  pinned: false,
  publishAt: '',
  expiresAt: '',
  roleIds: [],
  discord: false,
  hadDiscord: false,
  mentionRoleId: '',
});

interface PreviewData {
  message: {
    content?: string;
    embeds: {
      title: string;
      description: string;
      color: number;
      author?: { name: string };
      footer?: { text: string };
      timestamp?: string;
      url?: string;
      fields?: { name: string; value: string }[];
    }[];
  };
  channel: { id: string; name: string | null } | null;
  verdict:
    { state: 'not_configured' | 'unavailable' } | { state: 'ok'; warnings: string[] } | { state: 'refused'; code: string; message: string };
}

/** Aperçu fidèle du message Discord (même constructeur que l'envoi) et verdict du salon. */
function DiscordPreview({ data, roles }: { data: PreviewData; roles: RoleOpt[] }) {
  const e = data.message.embeds[0];
  const mention = data.message.content?.match(/<@&(\d+)>/)?.[1];
  const v = data.verdict;
  return (
    <div className="space-y-3" aria-live="polite">
      {v.state === 'not_configured' && (
        <p className="hint !text-gold">Aucun salon Discord n&apos;est configuré (Administration → Configuration).</p>
      )}
      {v.state === 'unavailable' && <p className="hint !text-gold">Discord est injoignable : le salon n&apos;a pas pu être vérifié.</p>}
      {v.state === 'refused' && <p className="rounded-lg border border-crimson/50 bg-crimson/10 p-3 text-sm">{v.message}</p>}
      {v.state === 'ok' &&
        v.warnings.map((w) => (
          <p key={w} className="hint !text-gold">
            {w === 'public_channel'
              ? `Le salon #${data.channel?.name ?? ''} est visible de tous les membres du serveur Discord.`
              : 'Aucun des rôles ciblés ne voit ce salon : personne n’y lira l’annonce.'}
          </p>
        ))}
      {data.channel && v.state !== 'not_configured' && (
        <p className="text-xs text-dim">Salon de destination : #{data.channel.name ?? 'inconnu'}</p>
      )}
      {e && (
        <div className="rounded-lg bg-[#2b2d31] p-3 text-[#dbdee1]" role="group" aria-label="Aperçu du message Discord">
          {mention && (
            <p className="mb-2 text-sm">
              <span className="rounded bg-[#5865f2]/30 px-1 text-[#c9cdfb]">@{roles.find((r) => r.id === mention)?.name ?? 'rôle'}</span>
            </p>
          )}
          <div className="flex overflow-hidden rounded border-l-4" style={{ borderColor: `#${e.color.toString(16).padStart(6, '0')}` }}>
            <div className="min-w-0 flex-1 space-y-1.5 bg-[#2f3136] p-3">
              {e.author && <p className="text-xs font-semibold text-[#b5bac1]">{e.author.name}</p>}
              <p className="font-semibold text-white">{e.title}</p>
              <p className="whitespace-pre-line break-words text-sm">{e.description}</p>
              {e.fields?.map((f) => (
                <p key={f.name} className="text-sm">
                  <span className="block text-xs font-semibold text-[#b5bac1]">{f.name}</span>
                  <span className="text-[#00a8fc]">{f.value.replace(/\[(.*?)\]\(.*?\)/, '$1')}</span>
                </p>
              ))}
              <p className="pt-1 text-xs text-[#949ba4]">
                {e.footer?.text}
                {e.timestamp && ` · ${formatDate(e.timestamp)}`}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Editor({
  draft,
  roles,
  csrf,
  discordConfigured,
  onClose,
  onSaved,
}: {
  draft: Draft;
  roles: RoleOpt[];
  csrf: string;
  discordConfigured: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const fb = useFeedback();
  const ref = useRef<HTMLDialogElement>(null);
  const [d, setD] = useState(draft);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<PreviewData | null>(null);
  useEffect(() => ref.current?.showModal(), []);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));

  const [initial] = useState(() => JSON.stringify(d));
  const dirty = JSON.stringify(d) !== initial;
  const askClose = () => {
    if (dirty && !window.confirm(UNSAVED_MESSAGE)) return;
    ref.current?.close();
  };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return; // protection contre le double envoi
    setBusy(true);
    setErrors({});
    const common = {
      title: d.title,
      content: d.content,
      importance: d.importance,
      pinned: d.pinned,
      publishAt: fromLocalInput(d.publishAt),
      expiresAt: fromLocalInput(d.expiresAt),
      roleIds: d.roleIds,
    };
    // `discord` : absent = pas de changement (une annonce déjà publiée sur Discord y est mise à jour automatiquement).
    const mention =
      d.mentionRoleId && d.roleIds.length === 0 ? d.mentionRoleId : d.roleIds.includes(d.mentionRoleId) ? d.mentionRoleId : null;
    const discord = d.discord
      ? d.hadDiscord
        ? undefined
        : { publish: true, mentionRoleId: mention }
      : d.hadDiscord
        ? { publish: false }
        : undefined;
    const r = d.id
      ? await api(`/api/announcements/manage/${d.id}`, csrf, {
          method: 'PATCH',
          json: { expectedVersion: d.version, ...common, publishAt: common.publishAt ?? undefined, ...(discord ? { discord } : {}) },
        })
      : await api('/api/announcements/manage', csrf, { method: 'POST', json: { ...common, ...(discord ? { discord } : {}) } });
    setBusy(false);
    if (r.ok) {
      fb.success(
        d.id
          ? 'Annonce modifiée.'
          : d.discord
            ? 'Annonce publiée sur le site ; envoi sur Discord en cours.'
            : 'Annonce publiée sur le site.',
      );
      onSaved();
      ref.current?.close();
      return;
    }
    const champs = (r.body as { champs?: { field: string; message: string }[] } | null)?.champs;
    if (champs) setErrors(Object.fromEntries(champs.map((c) => [c.field, c.message])));
    fb.error(r.message);
    if (r.status === 409) onSaved(); // la liste est rechargée pour montrer l'état actuel
  }

  async function showPreview() {
    setBusy(true);
    const mention = d.mentionRoleId && (d.roleIds.length === 0 || d.roleIds.includes(d.mentionRoleId)) ? d.mentionRoleId : null;
    const r = await api<PreviewData>('/api/announcements/manage/preview', csrf, {
      method: 'POST',
      json: {
        title: d.title,
        content: d.content,
        importance: d.importance,
        publishAt: fromLocalInput(d.publishAt),
        roleIds: d.roleIds,
        mentionRoleId: d.discord ? mention : null,
      },
    });
    setBusy(false);
    if (r.ok) setPreview(r.data);
    else fb.error(r.message);
  }
  const mentionable = d.roleIds.length ? roles.filter((r) => d.roleIds.includes(r.id)) : roles;
  const toggleRole = (id: string) => set('roleIds', d.roleIds.includes(id) ? d.roleIds.filter((x) => x !== id) : [...d.roleIds, id]);
  const err = (k: string) => errors[k];

  return (
    <dialog
      ref={ref}
      aria-labelledby="ann-edit-titre"
      onClose={onClose}
      onCancel={(e) => {
        if (dirty && !window.confirm(UNSAVED_MESSAGE)) e.preventDefault();
      }}
      className="card m-auto max-h-[92vh] w-[min(44rem,calc(100vw-1.5rem))] overflow-y-auto !bg-panel p-0 text-fg backdrop:bg-black/70"
    >
      <form onSubmit={(e) => void save(e)} className="space-y-5 p-6" noValidate>
        <div className="flex items-start justify-between gap-4">
          <h2 id="ann-edit-titre" className="text-lg font-display font-medium">
            {d.id ? "Modifier l'annonce" : 'Nouvelle annonce'}
          </h2>
          <button type="button" className="btn !p-2" aria-label="Fermer" onClick={askClose}>
            <Icon name="close" className="size-4" />
          </button>
        </div>
        <fieldset className="space-y-3 rounded-lg border border-line bg-panel-2 p-3">
          <legend className="label px-1">Diffusion</legend>
          <label className="flex items-start gap-3 text-sm">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-[var(--color-crimson)]"
              checked={d.discord}
              disabled={!discordConfigured && !d.hadDiscord}
              onChange={(e) => {
                set('discord', e.target.checked);
                setPreview(null);
              }}
            />
            <span>
              Publier aussi sur Discord
              <span className="hint block !mt-0.5">
                {discordConfigured
                  ? 'Le message est envoyé par le bot dans le salon configuré, puis suit les modifications et l’archivage de l’annonce.'
                  : 'Aucun salon configuré : choisissez-en un dans Administration → Configuration. L’annonce reste sur le site uniquement.'}
              </span>
            </span>
          </label>
          {d.discord && !d.hadDiscord && (
            <div>
              <label htmlFor="a-mention" className="label">
                Mentionner un rôle (facultatif)
              </label>
              <select id="a-mention" className="input" value={d.mentionRoleId} onChange={(e) => set('mentionRoleId', e.target.value)}>
                <option value="">Aucune mention</option>
                {mentionable.map((r) => (
                  <option key={r.id} value={r.id}>
                    @{r.name}
                  </option>
                ))}
              </select>
              <p className="hint">
                Une notification n&apos;est envoyée que si vous choisissez un rôle ici. Un rôle non mentionnable sera refusé.
              </p>
            </div>
          )}
          {d.roleIds.length > 0 && (
            <p className="hint !text-gold">
              Annonce réservée à certains rôles : elle ne sera publiée sur Discord que dans un salon réservé à ces rôles.
            </p>
          )}
          <div>
            <button
              type="button"
              className="btn !py-1.5"
              disabled={busy || !d.title.trim() || !d.content.trim()}
              onClick={() => void showPreview()}
            >
              <Icon name="eye" className="size-4" /> Aperçu du message Discord
            </button>
          </div>
          {preview && <DiscordPreview data={preview} roles={roles} />}
        </fieldset>
        <div>
          <label htmlFor="a-title" className="label">
            Titre
          </label>
          <input
            id="a-title"
            className="input"
            value={d.title}
            maxLength={120}
            onChange={(e) => set('title', e.target.value)}
            aria-invalid={Boolean(err('title'))}
            required
          />
          {err('title') && <p className="hint !text-signal">{err('title')}</p>}
        </div>
        <div>
          <label htmlFor="a-content" className="label">
            Contenu
          </label>
          <textarea
            id="a-content"
            className="input min-h-36"
            value={d.content}
            maxLength={5000}
            onChange={(e) => set('content', e.target.value)}
            aria-invalid={Boolean(err('content'))}
            required
          />
          <p className={err('content') ? 'hint !text-signal' : 'hint'}>
            {err('content') ?? `${[...d.content].length} / 5000 caractères. Texte brut : aucune mise en forme HTML.`}
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="a-imp" className="label">
              Niveau d&apos;importance
            </label>
            <select id="a-imp" className="input" value={d.importance} onChange={(e) => set('importance', e.target.value as Importance)}>
              {(Object.keys(IMPORTANCE_LABEL) as Importance[]).map((k) => (
                <option key={k} value={k}>
                  {IMPORTANCE_LABEL[k]}
                </option>
              ))}
            </select>
          </div>
          <label className="flex items-center gap-3 self-end pb-2 text-sm">
            <input
              type="checkbox"
              className="size-4 accent-[var(--color-crimson)]"
              checked={d.pinned}
              onChange={(e) => set('pinned', e.target.checked)}
            />
            Épingler en haut de la liste
          </label>
          <div>
            <label htmlFor="a-pub" className="label">
              Publication
            </label>
            <input
              id="a-pub"
              type="datetime-local"
              className="input"
              value={d.publishAt}
              onChange={(e) => set('publishAt', e.target.value)}
              aria-invalid={Boolean(err('publishAt'))}
            />
            <p className={err('publishAt') ? 'hint !text-signal' : 'hint'}>
              {err('publishAt') ?? 'Vide : publication immédiate. Une date future programme l’annonce.'}
            </p>
          </div>
          <div>
            <label htmlFor="a-exp" className="label">
              Expiration (facultative)
            </label>
            <input
              id="a-exp"
              type="datetime-local"
              className="input"
              value={d.expiresAt}
              onChange={(e) => set('expiresAt', e.target.value)}
              aria-invalid={Boolean(err('expiresAt'))}
            />
            <p className={err('expiresAt') ? 'hint !text-signal' : 'hint'}>{err('expiresAt') ?? "Vide : l'annonce n'expire pas."}</p>
          </div>
        </div>
        <fieldset>
          <legend className="label">Visibilité par rôle Discord</legend>
          <p className="hint !mt-0 mb-2">
            Aucun rôle coché : visible de tous ceux qui peuvent consulter les annonces. Sinon : uniquement des détenteurs d&apos;au moins un
            rôle coché.
          </p>
          {err('roleIds') && <p className="hint !text-signal">{err('roleIds')}</p>}
          <div className="grid max-h-44 gap-2 overflow-y-auto rounded-lg border border-line bg-ink p-3 sm:grid-cols-2">
            {roles.length === 0 && <p className="text-sm text-dim">Aucun rôle synchronisé.</p>}
            {roles.map((r) => (
              <label key={r.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="size-4 accent-[var(--color-crimson)]"
                  checked={d.roleIds.includes(r.id)}
                  onChange={() => toggleRole(r.id)}
                />
                <RoleChip name={r.name} color={r.color} />
              </label>
            ))}
          </div>
        </fieldset>
        <div className="flex justify-end gap-3">
          <button type="button" className="btn" onClick={askClose}>
            Annuler
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Enregistrement…' : d.id ? 'Enregistrer' : d.discord ? 'Publier (site + Discord)' : 'Publier sur le site'}
          </button>
        </div>
      </form>
    </dialog>
  );
}

export function AnnouncementsAdmin({ csrfToken, roles }: { csrfToken: string; roles: RoleOpt[] }) {
  const fb = useFeedback();
  const [status, setStatus] = useState<Status>('active');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Listing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Draft | null>(null);

  const load = useCallback(async () => {
    const r = await api<Listing>(`/api/announcements/manage?status=${status}&page=${page}&pageSize=20`, csrfToken);
    if (r.ok) {
      setError(null);
      setData(r.data);
    } else setError(r.message);
  }, [csrfToken, status, page]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function archive(a: Ann, archived: boolean) {
    const ok = await fb.confirm({
      title: archived ? "Archiver l'annonce ?" : "Restaurer l'annonce ?",
      message: archived
        ? `« ${a.title} » ne sera plus visible des membres. Elle reste consultable ici et peut être restaurée.`
        : `« ${a.title} » redeviendra visible selon ses dates et ses rôles ciblés.`,
      confirmLabel: archived ? 'Archiver' : 'Restaurer',
      danger: archived,
    });
    if (!ok) return;
    const r = await api(`/api/announcements/manage/${a.id}/archive`, csrfToken, {
      method: 'POST',
      json: { expectedVersion: a.version, archived },
    });
    if (r.ok) fb.success(archived ? 'Annonce archivée.' : 'Annonce restaurée.');
    else fb.error(r.message);
    void load();
  }

  async function retryDiscord(a: Ann) {
    const r = await api(`/api/announcements/manage/${a.id}/discord-retry`, csrfToken, { method: 'POST', json: {} });
    if (r.ok) fb.success('Nouvelle tentative de publication Discord lancée.');
    else fb.error(r.message);
    void load();
  }

  const edit = (a: Ann) =>
    setEditing({
      id: a.id,
      version: a.version,
      title: a.title,
      content: a.content,
      importance: a.importance,
      pinned: a.pinned,
      publishAt: toLocalInput(a.publishAt),
      expiresAt: toLocalInput(a.expiresAt),
      roleIds: a.roles.filter((r) => !r.missing).map((r) => r.id),
      discord: a.discord !== null && !a.discord.deleteRequested && a.discord.status !== 'DELETED',
      hadDiscord: a.discord !== null && !a.discord.deleteRequested && a.discord.status !== 'DELETED',
      mentionRoleId: '',
    });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Filtrer par état" className="flex flex-wrap gap-2">
          {TABS.map(([k, label]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={status === k}
              className={`btn !py-1.5 ${status === k ? '!border-crimson/60 !bg-crimson/10' : ''}`}
              onClick={() => {
                setStatus(k);
                setPage(1);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        {data?.can.create && (
          <button type="button" className="btn btn-primary" onClick={() => setEditing(blank())}>
            <Icon name="plus" className="size-4" /> Nouvelle annonce
          </button>
        )}
      </div>

      {error && <ErrorBox message={error} onRetry={() => void load()} />}
      {!data && !error && <Loading />}
      {data?.announcements.length === 0 && <Empty>Aucune annonce dans cet état.</Empty>}
      {data && (
        <ul className="space-y-3">
          {data.announcements.map((a) => (
            <li key={a.id} className="card p-4">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className={`rounded-full border px-2 py-0.5 font-semibold ${IMPORTANCE_STYLE[a.importance]}`}>
                  {IMPORTANCE_LABEL[a.importance]}
                </span>
                <span className="rounded-full border border-line px-2 py-0.5">{STATUS_LABEL[a.status]}</span>
                {a.pinned && (
                  <span className="inline-flex items-center gap-1 text-gold">
                    <Icon name="pin" className="size-3.5" /> Épinglée
                  </span>
                )}
                <span className="text-dim">
                  Publication {formatDate(a.publishAt)}
                  {a.expiresAt && ` · expire ${formatDate(a.expiresAt)}`} · par {a.author}
                  {a.updatedBy && ` · modifiée par ${a.updatedBy}`}
                </span>
              </div>
              {a.discord && (
                <p className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className={`rounded-full border px-2 py-0.5 font-semibold ${
                      a.discord.status === 'ERROR'
                        ? 'border-crimson/60 text-signal'
                        : a.discord.status === 'PUBLISHED'
                          ? 'border-emerald-500/50 text-emerald-400'
                          : 'border-line text-dim'
                    }`}
                  >
                    {DISCORD_STATUS[a.discord.status]}
                  </span>
                  {a.discord.status === 'ERROR' && (
                    <span className="text-dim">{DISCORD_ERRORS[a.discord.lastError ?? 'unknown'] ?? DISCORD_ERRORS.unknown}</span>
                  )}
                  {a.discord.messageUrl && (
                    <a
                      className="inline-flex min-h-11 items-center underline lg:min-h-9"
                      href={a.discord.messageUrl}
                      target="_blank"
                      rel="noreferrer noopener"
                    >
                      Voir le message
                    </a>
                  )}
                  {a.discord.status === 'ERROR' && data.can.update && (
                    <button type="button" className="btn !py-1 !text-xs" onClick={() => void retryDiscord(a)}>
                      Réessayer
                    </button>
                  )}
                </p>
              )}
              <h3 className="mt-2 font-semibold">{a.title}</h3>
              <p className="mt-1 line-clamp-3 whitespace-pre-line text-sm text-dim">{a.content}</p>
              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-dim">
                <span>Visible par :</span>
                {a.roles.length === 0 ? (
                  <span className="text-fg">tous les lecteurs d&apos;annonces</span>
                ) : (
                  a.roles.map((r) =>
                    r.missing ? (
                      <span key={r.id} className="rounded-full border border-dashed border-line px-2 py-0.5">
                        Rôle supprimé
                      </span>
                    ) : (
                      <RoleChip key={r.id} name={r.name} color={roles.find((x) => x.id === r.id)?.color ?? 0} />
                    ),
                  )
                )}
              </div>
              {(data.can.update || data.can.archive) && (
                <div className="mt-4 flex flex-wrap gap-2">
                  {data.can.update && !a.archivedAt && (
                    <button type="button" className="btn !py-1.5" onClick={() => edit(a)}>
                      <Icon name="edit" className="size-4" /> Modifier
                    </button>
                  )}
                  {data.can.archive && (
                    <button type="button" className="btn !py-1.5" onClick={() => void archive(a, !a.archivedAt)}>
                      <Icon name="archive" className="size-4" /> {a.archivedAt ? 'Restaurer' : 'Archiver'}
                    </button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {data !== null && data.pageCount > 1 && (
        <nav aria-label="Pagination" className="flex items-center justify-between gap-3">
          <button type="button" className="btn" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            <Icon name="chevronLeft" className="size-4" /> Précédent
          </button>
          <p className="text-sm text-dim">
            Page {data.page} / {data.pageCount}
          </p>
          <button type="button" className="btn" disabled={page >= data.pageCount} onClick={() => setPage((p) => p + 1)}>
            Suivant <Icon name="chevronRight" className="size-4" />
          </button>
        </nav>
      )}
      {editing && (
        <Editor
          draft={editing}
          roles={roles}
          csrf={csrfToken}
          discordConfigured={data?.discordConfigured ?? false}
          onClose={() => setEditing(null)}
          onSaved={() => void load()}
        />
      )}
    </div>
  );
}
