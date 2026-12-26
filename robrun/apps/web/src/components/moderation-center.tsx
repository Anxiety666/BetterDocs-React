'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/client-api';
import { formatDate } from '@/lib/format';
import { ErrorBox, Loading } from './ui/states';
import { GameIcon } from './ui/game-icon';
import { ModerationGlyph, type ModerationGlyphKind } from './ui/discord-signals';

const ACTION_ICON: Record<ModerationGlyphKind, string> = {
  WARN: 'mod-avertir',
  TIMEOUT: 'mod-exclure-temporaire',
  KICK: 'mod-expulser',
  BAN: 'mod-bannir',
  DELETE_MESSAGE: 'mod-supprimer-message',
  REPORT: 'mod-signaler',
};

/** Centre de modération (13.7.4) : espace distinct, chaque sanction est prévisualisée, confirmée et attribuée. */

type Action = 'WARN' | 'TIMEOUT' | 'UNTIMEOUT' | 'KICK' | 'BAN' | 'UNBAN' | 'DELETE_MESSAGE';
interface Overview {
  enabled: { read: boolean; write: boolean };
  you: Record<'timeout' | 'kick' | 'ban' | 'audit', boolean>;
  bot: Record<'timeout' | 'kick' | 'ban' | 'audit', boolean>;
  reasons: { id: string; label: string; active: boolean }[];
  phrases: Record<string, string>;
  note: string;
  can: Record<Action, boolean>;
  manage: boolean;
  canReport: boolean;
}
interface CaseV {
  id: string;
  action: Action;
  status: 'PENDING' | 'DONE' | 'FAILED';
  targetLabel: string;
  targetDiscordId: string;
  reason: string;
  expiresAt: string | null;
  errorCode: string | null;
  createdAt: string;
}
interface Report {
  id: string;
  channelId: string;
  messageId: string;
  note: string;
  status: 'OPEN' | 'DISMISSED' | 'ACTIONED';
  createdAt: string;
}
interface Preview {
  target: { id: string; label: string; present: boolean; topRole: string | null };
  reason: string;
  expiresAt: string | null;
  effects: string[];
  confirmPhrase: string | null;
}
interface AuditEntry {
  id: string;
  type: string;
  userId: string | null;
  targetId: string | null;
  reason: string | null;
}

const GLYPH: Record<Action, ModerationGlyphKind> = {
  WARN: 'WARN',
  TIMEOUT: 'TIMEOUT',
  UNTIMEOUT: 'TIMEOUT',
  KICK: 'KICK',
  BAN: 'BAN',
  UNBAN: 'BAN',
  DELETE_MESSAGE: 'DELETE_MESSAGE',
};
const LABEL: Record<Action, string> = {
  WARN: 'Avertissement interne',
  TIMEOUT: 'Exclusion temporaire',
  UNTIMEOUT: 'Lever l’exclusion',
  KICK: 'Expulsion',
  BAN: 'Bannissement',
  UNBAN: 'Lever le bannissement',
  DELETE_MESSAGE: 'Supprimer un message',
};
const ERR: Record<string, string> = {
  droit_discord_manquant: 'Votre compte n’a pas ce droit sur Discord.',
  bot_sans_droit: 'Le bot n’a pas ce droit sur Discord : rien n’a été fait.',
  hierarchie: 'Votre rôle le plus haut n’est pas strictement supérieur à celui de la cible.',
  hierarchie_bot: 'Le rôle du bot n’est pas strictement supérieur à celui de la cible.',
  confirmation_renforcee: 'Recopiez la phrase de confirmation.',
  trop_de_sanctions: 'Trop de sanctions en 10 minutes : patientez.',
  module_desactive: 'Le module Discord est désactivé ou en lecture seule.',
};
const why = (code: string | null, fallback: string) => ERR[code ?? ''] ?? fallback;
const key = () => `mod${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`.slice(0, 40).padEnd(16, '0');
const TABS = [
  ['sanction', 'Sanctionner'],
  ['cases', 'Historique'],
  ['reports', 'Signalements'],
  ['reasons', 'Motifs'],
  ['audit', 'Journal Discord'],
] as const;

export function ModerationCenter({ csrfToken }: { csrfToken: string }) {
  const [ov, setOv] = useState<Overview | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('sanction');
  const load = useCallback(async () => {
    const r = await api<Overview>('/api/admin/discord/moderation', csrfToken);
    if (r.ok) setOv(r.data);
    else setErr(why(r.code, r.message));
  }, [csrfToken]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- chargement des données à l’ouverture du panneau
    void load();
  }, [load]);
  if (err) return <ErrorBox message={err} />;
  if (!ov) return <Loading />;
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 rounded-xl border border-line p-3 text-sm">
        <GameIcon id="vide-salon" size={48} />
        <p className="text-dim">{ov.note}</p>
      </div>
      <div className="grid gap-2 text-xs sm:grid-cols-2" aria-label="Droits Discord">
        {(['you', 'bot'] as const).map((who) => (
          <p key={who} className="rounded-md border border-line p-2">
            <strong>{who === 'you' ? 'Votre compte' : 'El Zobbot'}</strong> : exclure {ov[who].timeout ? 'oui' : 'non'} · expulser{' '}
            {ov[who].kick ? 'oui' : 'non'} · bannir {ov[who].ban ? 'oui' : 'non'} · journal {ov[who].audit ? 'oui' : 'non'}
          </p>
        ))}
      </div>
      {!ov.enabled.write && (
        <p role="status" className="text-sm text-amber-300">
          Le module est en lecture seule : aucune sanction ne peut être appliquée.
        </p>
      )}
      <div role="tablist" className="flex flex-wrap gap-2">
        {TABS.map(([id, label]) => (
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
      {tab === 'sanction' && <SanctionForm ov={ov} csrf={csrfToken} />}
      {tab === 'cases' && <Cases csrf={csrfToken} />}
      {tab === 'reports' && <Reports csrf={csrfToken} ov={ov} />}
      {tab === 'reasons' && <Reasons csrf={csrfToken} ov={ov} />}
      {tab === 'audit' && <AuditLog csrf={csrfToken} />}
    </div>
  );
}

function SanctionForm({ ov, csrf }: { ov: Overview; csrf: string }) {
  const allowed = (Object.keys(LABEL) as Action[]).filter((a) => ov.can[a]);
  const [action, setAction] = useState<Action>(allowed[0] ?? 'WARN');
  const [target, setTarget] = useState('');
  const [reasonId, setReasonId] = useState('');
  const [reason, setReason] = useState('');
  const [minutes, setMinutes] = useState(60);
  const [deleteDays, setDeleteDays] = useState(0);
  const [channelId, setChannelId] = useState('');
  const [messageId, setMessageId] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [phrase, setPhrase] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const [idem, setIdem] = useState(key());
  const body = (dryRun: boolean) => ({
    action,
    targetId: target.trim(),
    reasonId: reasonId || null,
    reason,
    ...(action === 'TIMEOUT' && { durationMinutes: minutes }),
    ...(action === 'BAN' && { deleteDays }),
    ...(action === 'DELETE_MESSAGE' && { channelId: channelId.trim(), messageId: messageId.trim() }),
    dryRun,
    ...(dryRun ? {} : { idempotencyKey: idem, confirm: true, phrase: phrase || null }),
  });
  async function doPreview() {
    setBusy(true);
    setMsg(null);
    const r = await api<Preview>('/api/admin/discord/moderation/sanctions', csrf, { method: 'POST', json: body(true) });
    setBusy(false);
    if (r.ok) setPreview(r.data);
    else {
      setPreview(null);
      setMsg({ tone: 'bad', text: why(r.code, r.message) });
    }
  }
  async function apply() {
    setBusy(true);
    const r = await api('/api/admin/discord/moderation/sanctions', csrf, { method: 'POST', json: body(false) });
    setBusy(false);
    if (r.ok) {
      setMsg({ tone: 'ok', text: 'Sanction enregistrée et attribuée à votre compte.' });
      setPreview(null);
      setPhrase('');
      setReason('');
      setIdem(key());
    } else setMsg({ tone: 'bad', text: why(r.code, r.message) });
  }
  if (allowed.length === 0)
    return (
      <div className="flex items-center gap-3 text-sm text-dim">
        <GameIcon id="vide-droits" size={64} />
        <p>Aucune action de modération ne vous est accordée : demandez les permissions correspondantes.</p>
      </div>
    );
  return (
    <div className="max-w-xl space-y-3">
      <label className="block text-sm">
        <span className="inline-flex items-center gap-1.5">
          <GameIcon id={ACTION_ICON[GLYPH[action]]} size={28} />
          <ModerationGlyph kind={GLYPH[action]} /> Action
        </span>
        <select
          className="input w-full"
          value={action}
          onChange={(e) => {
            setAction(e.target.value as Action);
            setPreview(null);
          }}
        >
          {allowed.map((a) => (
            <option key={a} value={a}>
              {LABEL[a]}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm">
        Identifiant Discord de la cible
        <input
          className="input w-full"
          inputMode="numeric"
          autoComplete="off"
          value={target}
          onChange={(e) => {
            setTarget(e.target.value);
            setPreview(null);
          }}
        />
      </label>
      {action === 'DELETE_MESSAGE' && (
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="block text-sm">
            Salon (identifiant)
            <input className="input w-full" value={channelId} onChange={(e) => setChannelId(e.target.value)} />
          </label>
          <label className="block text-sm">
            Message (identifiant)
            <input className="input w-full" value={messageId} onChange={(e) => setMessageId(e.target.value)} />
          </label>
        </div>
      )}
      {action === 'TIMEOUT' && (
        <label className="block text-sm">
          Durée (minutes, 28 jours au plus)
          <input
            type="number"
            className="input w-full"
            min={1}
            max={40320}
            value={minutes}
            onChange={(e) => setMinutes(Number(e.target.value) || 1)}
          />
        </label>
      )}
      {action === 'BAN' && (
        <label className="block text-sm">
          Supprimer les messages des (jours, 0 à 7)
          <input
            type="number"
            className="input w-full"
            min={0}
            max={7}
            value={deleteDays}
            onChange={(e) => setDeleteDays(Math.max(0, Math.min(7, Number(e.target.value) || 0)))}
          />
        </label>
      )}
      <label className="block text-sm">
        Motif enregistré
        <select
          className="input w-full"
          value={reasonId}
          onChange={(e) => {
            setReasonId(e.target.value);
            setReason(ov.reasons.find((r) => r.id === e.target.value)?.label ?? reason);
          }}
        >
          <option value="">— motif libre —</option>
          {ov.reasons.map((r) => (
            <option key={r.id} value={r.id}>
              {r.label}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm">
        Précision (5 à 300 caractères, transmise au journal Discord)
        <textarea
          className="input min-h-20 w-full"
          maxLength={300}
          value={reason}
          onChange={(e) => {
            setReason(e.target.value);
            setPreview(null);
          }}
        />
      </label>
      <button type="button" className="btn-quiet" disabled={busy || !target || reason.trim().length < 5} onClick={() => void doPreview()}>
        Aperçu de la sanction
      </button>
      {preview && (
        <div className="space-y-2 rounded-lg border border-line p-3 text-sm" aria-label="Aperçu de la sanction">
          <p>
            <ModerationGlyph kind={GLYPH[action]} /> <strong>{LABEL[action]}</strong> · {preview.target.label}{' '}
            {preview.target.topRole && <span className="text-dim">(rôle le plus haut : {preview.target.topRole})</span>}
          </p>
          <ul className="list-disc pl-5 text-dim">
            {preview.effects.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
          {preview.confirmPhrase && (
            <label className="block">
              Confirmation renforcée : recopiez <code>{preview.confirmPhrase}</code>
              <input className="input w-full" autoComplete="off" value={phrase} onChange={(e) => setPhrase(e.target.value)} />
            </label>
          )}
          <button
            type="button"
            className="btn"
            disabled={busy || (!!preview.confirmPhrase && phrase !== preview.confirmPhrase)}
            onClick={() => void apply()}
          >
            Confirmer et appliquer
          </button>
        </div>
      )}
      {msg && (
        <p role={msg.tone === 'bad' ? 'alert' : 'status'} className={`text-sm ${msg.tone === 'ok' ? 'text-emerald-300' : 'text-red-300'}`}>
          {msg.text}
        </p>
      )}
    </div>
  );
}

function useList<T>(path: string, csrf: string, field: string) {
  const [items, setItems] = useState<T[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    const r = await api<Record<string, T[]>>(path, csrf);
    if (r.ok) setItems(r.data[field] ?? []);
    else setErr(why(r.code, r.message));
  }, [path, csrf, field]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- chargement des données à l’ouverture du panneau
    void load();
  }, [load]);
  return { items, err, load };
}

function Cases({ csrf }: { csrf: string }) {
  const { items, err } = useList<CaseV>('/api/admin/discord/moderation/cases', csrf, 'items');
  if (err) return <ErrorBox message={err} />;
  if (!items) return <Loading />;
  return (
    <ul className="space-y-2">
      {items.length === 0 && (
        <li className="flex items-center gap-3 text-sm text-dim">
          <GameIcon id="vide-historique" size={56} /> Aucune sanction enregistrée.
        </li>
      )}
      {items.map((c) => (
        <li key={c.id} className="rounded-md border border-line p-2 text-sm">
          <p>
            <strong>{LABEL[c.action]}</strong> · {c.targetLabel}{' '}
            <span className="text-xs text-dim">
              ({c.status === 'DONE' ? 'appliquée' : c.status === 'FAILED' ? `échec ${c.errorCode ?? ''}` : 'en cours'})
            </span>
          </p>
          <p className="text-xs text-dim">
            {formatDate(c.createdAt)}
            {c.expiresAt && ` · jusqu’au ${formatDate(c.expiresAt)}`}
          </p>
          <p className="text-xs">{c.reason}</p>
        </li>
      ))}
    </ul>
  );
}

function Reports({ csrf, ov }: { csrf: string; ov: Overview }) {
  const { items, err, load } = useList<Report>('/api/admin/discord/moderation/reports', csrf, 'items');
  const [ch, setCh] = useState('');
  const [mid, setMid] = useState('');
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  async function create() {
    const r = await api('/api/admin/discord/moderation/reports', csrf, {
      method: 'POST',
      json: { channelId: ch.trim(), messageId: mid.trim(), note },
    });
    setMsg(r.ok ? 'Signalement enregistré.' : why(r.code, r.message));
    if (r.ok) {
      setNote('');
      void load();
    }
  }
  async function close(id: string, status: 'DISMISSED' | 'ACTIONED') {
    const r = await api(`/api/admin/discord/moderation/reports/${id}`, csrf, { method: 'PATCH', json: { status } });
    if (r.ok) void load();
    else setMsg(why(r.code, r.message));
  }
  if (err) return <ErrorBox message={err} />;
  return (
    <div className="space-y-3">
      <p className="text-xs text-dim">
        Signalements internes : Discord n’offre aucune API de signalement aux bots. Seuls des identifiants et votre note sont enregistrés,
        jamais le contenu du message.
      </p>
      {ov.canReport && (
        <div className="grid max-w-xl gap-2">
          <input
            className="input"
            placeholder="Identifiant du salon"
            value={ch}
            onChange={(e) => setCh(e.target.value)}
            aria-label="Identifiant du salon"
          />
          <input
            className="input"
            placeholder="Identifiant du message"
            value={mid}
            onChange={(e) => setMid(e.target.value)}
            aria-label="Identifiant du message"
          />
          <textarea
            className="input"
            maxLength={600}
            placeholder="Note (3 à 600 caractères)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            aria-label="Note"
          />
          <button type="button" className="btn-quiet w-fit" disabled={!ch || !mid || note.trim().length < 3} onClick={() => void create()}>
            Enregistrer un signalement
          </button>
        </div>
      )}
      {msg && (
        <p role="status" className="text-sm">
          {msg}
        </p>
      )}
      {!items ? (
        <Loading />
      ) : (
        <ul className="space-y-2">
          {items.length === 0 && <li className="text-sm text-dim">Aucun signalement ouvert.</li>}
          {items.map((r) => (
            <li key={r.id} className="rounded-md border border-line p-2 text-sm">
              <p className="text-xs text-dim">
                {formatDate(r.createdAt)} · salon {r.channelId}
              </p>
              <p>{r.note}</p>
              {ov.manage && r.status === 'OPEN' && (
                <p className="mt-1 flex gap-3 text-xs">
                  <button type="button" className="underline" onClick={() => void close(r.id, 'DISMISSED')}>
                    Classer sans suite
                  </button>
                  <button type="button" className="underline" onClick={() => void close(r.id, 'ACTIONED')}>
                    Marquer traité
                  </button>
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Reasons({ csrf, ov }: { csrf: string; ov: Overview }) {
  const { items, err, load } = useList<{ id: string; label: string; active: boolean }>(
    `/api/admin/discord/moderation/reasons${ov.manage ? '?tous=1' : ''}`,
    csrf,
    'items',
  );
  const [label, setLabel] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  async function add() {
    const r = await api('/api/admin/discord/moderation/reasons', csrf, { method: 'POST', json: { label } });
    setMsg(r.ok ? 'Motif ajouté.' : why(r.code, r.message));
    if (r.ok) {
      setLabel('');
      void load();
    }
  }
  async function toggle(id: string, active: boolean) {
    const r = await api(`/api/admin/discord/moderation/reasons/${id}`, csrf, { method: 'PATCH', json: { active } });
    if (r.ok) void load();
  }
  if (err) return <ErrorBox message={err} />;
  if (!items) return <Loading />;
  return (
    <div className="space-y-3">
      {ov.manage && (
        <div className="flex max-w-xl gap-2">
          <input
            className="input flex-1"
            maxLength={80}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            aria-label="Nouveau motif"
            placeholder="Nouveau motif"
          />
          <button type="button" className="btn-quiet" disabled={label.trim().length < 3} onClick={() => void add()}>
            Ajouter
          </button>
        </div>
      )}
      {msg && (
        <p role="status" className="text-sm">
          {msg}
        </p>
      )}
      <ul className="space-y-1 text-sm">
        {items.map((r) => (
          <li key={r.id} className="flex items-center gap-3">
            <span className={r.active ? '' : 'text-dim line-through'}>{r.label}</span>
            {ov.manage && (
              <button type="button" className="text-xs underline" onClick={() => void toggle(r.id, !r.active)}>
                {r.active ? 'Désactiver' : 'Réactiver'}
              </button>
            )}
          </li>
        ))}
        {items.length === 0 && <li className="text-dim">Aucun motif enregistré.</li>}
      </ul>
    </div>
  );
}

function AuditLog({ csrf }: { csrf: string }) {
  const { items, err } = useList<AuditEntry>('/api/admin/discord/moderation/audit', csrf, 'entries');
  if (err) return <ErrorBox message={err} />;
  if (!items) return <Loading />;
  return (
    <ul className="space-y-1 text-sm">
      {items.length === 0 && (
        <li className="flex items-center gap-3 text-dim">
          <GameIcon id="vide-historique" size={56} /> Aucune entrée de modération accessible.
        </li>
      )}
      {items.map((e) => (
        <li key={e.id} className="rounded-md border border-line p-2">
          <strong>{e.type}</strong> {e.targetId && <span className="text-xs text-dim">cible {e.targetId}</span>}
          {e.reason && <p className="text-xs">{e.reason}</p>}
        </li>
      ))}
    </ul>
  );
}
