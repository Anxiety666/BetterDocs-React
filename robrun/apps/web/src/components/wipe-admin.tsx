'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { WipePreview, WipeRequestDto } from '@robrun/core';
import { api } from '@/lib/client-api';
import { formatDate } from '@/lib/format';
import { Amount } from './coin';
import { useFeedback } from './feedback';
import { NetAmount } from './finance-ui';
import { Icon } from './icons';
import { ErrorBox, Loading } from './ui/states';

interface WipeData {
  preview: WipePreview | null;
  pending: WipeRequestDto | null;
  history: WipeRequestDto[];
  viewerId: string;
}
type Fields = Record<string, string>;
const fieldsOf = (body: unknown): Fields => {
  const champs = (body as { champs?: { field: string; message: string }[] } | null)?.champs;
  return champs?.length ? Object.fromEntries(champs.map((c) => [c.field, c.message])) : {};
};
const STATUS: Record<WipeRequestDto['status'], string> = {
  PENDING: 'En attente',
  EXECUTED: 'Exécuté',
  CANCELLED: 'Annulé',
  REFUSED: 'Refusé',
  EXPIRED: 'Expiré',
};

function Consequences({ preview }: { preview: WipePreview }) {
  const s = preview.stats;
  return (
    <div className="space-y-3">
      <p className="text-sm">
        La session <strong>{preview.session.name}</strong> ({preview.session.serverName}) sera <strong>archivée en lecture seule</strong> et
        une nouvelle session démarrera à zéro.
      </p>
      <ul className="grid gap-2 text-sm sm:grid-cols-2">
        <li className="rounded-lg border border-line bg-panel-2 px-3 py-2">
          Argent rapporté : <Amount value={s.earned} /> ({s.contributionCount} contributions, {s.contributors} membres)
        </li>
        <li className="rounded-lg border border-line bg-panel-2 px-3 py-2">
          Argent dépensé pour les membres : <Amount value={s.spent} />
        </li>
        <li className="rounded-lg border border-line bg-panel-2 px-3 py-2">
          Bilan : <NetAmount value={s.net} strong={false} />
        </li>
        <li className="rounded-lg border border-line bg-panel-2 px-3 py-2">
          Banque : {s.bankBalance === null ? 'non initialisée' : <Amount value={s.bankBalance} />} (recettes{' '}
          <Amount value={s.collectiveIncome} />, dépenses <Amount value={s.collectiveExpense} />)
        </li>
      </ul>
      <ul className="list-disc space-y-1 pl-5 text-sm text-dim">
        <li>Banque, contributions individuelles, finances, revenus, dépenses et classement repartent de zéro dans la nouvelle session.</li>
        <li>
          Aucune écriture n’est supprimée ni modifiée : tout reste consultable dans les archives. Profils, grades, permissions et journaux
          sont conservés.
        </li>
        <li>
          {preview.pendingDiscordConfirmations} confirmation(s) Discord financière(s) en attente seront refusées ; la banque devra être
          ré-initialisée dans la nouvelle session.
        </li>
      </ul>
    </div>
  );
}

/** Wipe (administrateurs principaux) : aperçu, proposition motivée, validation par un second administrateur. Aucun Wipe sans les deux. */
export function WipeAdmin({ csrf }: { csrf: string }) {
  const fb = useFeedback();
  const [data, setData] = useState<WipeData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Fields>({});
  const [reason, setReason] = useState('');
  const [newName, setNewName] = useState('');
  const [serverName, setServerName] = useState('');
  const [serverId, setServerId] = useState('');
  const [word, setWord] = useState('');

  const load = useCallback(async () => {
    const r = await api<WipeData>('/api/admin/wipe', csrf);
    if (r.ok) {
      setError(null);
      setData(r.data);
    } else setError(r.message);
  }, [csrf]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function call(url: string, json: unknown, okText: string) {
    if (busy) return;
    setBusy(true);
    setFormError(null);
    setErrors({});
    const r = await api(url, csrf, { method: 'POST', json });
    setBusy(false);
    if (!r.ok) {
      setErrors(fieldsOf(r.body));
      setFormError(r.message);
      if (r.code === 'apercu_obsolete') void load();
      return;
    }
    fb.success(okText);
    setWord('');
    setReason('');
    void load();
  }

  const request = (e: FormEvent) => {
    e.preventDefault();
    if (!data?.preview) return;
    void call(
      '/api/admin/wipe',
      {
        reason,
        newName,
        newServerName: serverName,
        newServerId: serverId || undefined,
        confirmation: word,
        fingerprint: data.preview.fingerprint,
      },
      'Demande de Wipe enregistrée : un second administrateur principal doit la valider.',
    );
  };

  if (error) return <ErrorBox message={error} onRetry={() => void load()} />;
  if (!data) return <Loading />;
  const { preview, pending } = data;
  const mine = pending?.requestedBy.id === data.viewerId;

  return (
    <div className="space-y-6">
      <p className="rounded-lg border border-gold/40 bg-gold/5 p-3 text-sm">
        <Icon name="alert" className="mr-1 inline size-4 text-gold" />
        Le Wipe est une opération exceptionnelle, réservée aux administrateurs principaux : <strong>
          deux administrateurs différents
        </strong>{' '}
        doivent la demander puis la valider. Rien n’est effacé.
      </p>

      {preview && (
        <section className="card space-y-3 p-4" aria-labelledby="wipe-preview">
          <h2 id="wipe-preview" className="eyebrow">
            Conséquences
          </h2>
          <Consequences preview={preview} />
        </section>
      )}

      {pending && (
        <section className="card space-y-3 p-4" aria-labelledby="wipe-pending">
          <h2 id="wipe-pending" className="eyebrow">
            Demande en attente
          </h2>
          <p className="text-sm">
            Proposée par <strong>{pending.requestedBy.name}</strong> le {formatDate(pending.requestedAt)} (expire le{' '}
            {formatDate(pending.expiresAt)}).
          </p>
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            <div className="rounded-lg border border-line bg-panel-2 px-3 py-2 sm:col-span-2">
              <dt className="text-xs text-dim">Motif</dt>
              <dd className="whitespace-pre-wrap">{pending.reason}</dd>
            </div>
            <div className="rounded-lg border border-line bg-panel-2 px-3 py-2">
              <dt className="text-xs text-dim">Nouvelle session</dt>
              <dd>{pending.newName}</dd>
            </div>
            <div className="rounded-lg border border-line bg-panel-2 px-3 py-2">
              <dt className="text-xs text-dim">Nouveau serveur</dt>
              <dd>
                {pending.newServerName}
                {pending.newServerId ? ` (${pending.newServerId})` : ''}
              </dd>
            </div>
          </dl>
          {mine ? (
            <div className="space-y-2">
              <p className="text-sm text-dim">Vous avez proposé ce Wipe : un autre administrateur principal doit le valider.</p>
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() => void call(`/api/admin/wipe/${pending.id}`, { action: 'cancel' }, 'Demande annulée.')}
              >
                Annuler ma demande
              </button>
            </div>
          ) : (
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (!preview) return;
                void call(
                  `/api/admin/wipe/${pending.id}`,
                  { action: 'approve', confirmation: word, fingerprint: preview.fingerprint },
                  'Wipe effectué : nouvelle session ouverte.',
                );
              }}
            >
              <div>
                <label htmlFor="wipe-approve" className="label">
                  Pour valider, tapez WIPE
                </label>
                <input id="wipe-approve" className="input" autoComplete="off" value={word} onChange={(e) => setWord(e.target.value)} />
              </div>
              {formError && <ErrorBox message={formError} />}
              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  className="btn"
                  disabled={busy}
                  onClick={() => void call(`/api/admin/wipe/${pending.id}`, { action: 'refuse' }, 'Demande refusée.')}
                >
                  Refuser
                </button>
                <button type="submit" className="btn btn-primary" disabled={busy || word !== 'WIPE' || !preview}>
                  <Icon name="check" className="size-4" /> {busy ? 'Exécution…' : 'Valider le Wipe'}
                </button>
              </div>
            </form>
          )}
        </section>
      )}

      {!pending && preview && (
        <section className="card p-4" aria-labelledby="wipe-request">
          <h2 id="wipe-request" className="eyebrow">
            Proposer un Wipe
          </h2>
          <form onSubmit={request} className="mt-3 space-y-4" noValidate>
            <div>
              <label htmlFor="wipe-reason" className="label">
                Motif obligatoire
              </label>
              <textarea
                id="wipe-reason"
                className="input min-h-20"
                maxLength={500}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
              <p className={`hint ${errors.reason ? 'text-signal' : ''}`}>
                {errors.reason ?? 'Ex. « Le clan change de serveur le 12 : repartir de zéro ». 10 à 500 caractères.'}
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="wipe-name" className="label">
                  Nom de la nouvelle session
                </label>
                <input id="wipe-name" className="input" maxLength={80} value={newName} onChange={(e) => setNewName(e.target.value)} />
                {errors.newName && <p className="hint text-signal">{errors.newName}</p>}
              </div>
              <div>
                <label htmlFor="wipe-server" className="label">
                  Nom du serveur
                </label>
                <input
                  id="wipe-server"
                  className="input"
                  maxLength={80}
                  value={serverName}
                  onChange={(e) => setServerName(e.target.value)}
                />
                {errors.newServerName && <p className="hint text-signal">{errors.newServerName}</p>}
              </div>
              <div>
                <label htmlFor="wipe-server-id" className="label">
                  Identifiant du serveur (facultatif)
                </label>
                <input
                  id="wipe-server-id"
                  className="input"
                  maxLength={64}
                  value={serverId}
                  onChange={(e) => setServerId(e.target.value)}
                />
              </div>
            </div>
            <div>
              <label htmlFor="wipe-word" className="label">
                Pour confirmer, tapez WIPE
              </label>
              <input id="wipe-word" className="input" autoComplete="off" value={word} onChange={(e) => setWord(e.target.value)} />
            </div>
            {formError && <ErrorBox message={formError} />}
            <div className="flex justify-end">
              <button
                type="submit"
                className="btn btn-primary"
                disabled={busy || word !== 'WIPE' || reason.trim().length < 10 || !newName.trim() || !serverName.trim()}
              >
                <Icon name="alert" className="size-4" /> {busy ? 'Envoi…' : 'Proposer le Wipe'}
              </button>
            </div>
          </form>
        </section>
      )}

      {data.history.length > 0 && (
        <section className="space-y-2" aria-labelledby="wipe-history">
          <h2 id="wipe-history" className="eyebrow">
            Historique des demandes
          </h2>
          <ul className="space-y-1 text-sm">
            {data.history.map((h) => (
              <li key={h.id} className="rounded-lg border border-line bg-panel-2 px-3 py-2">
                <strong>{STATUS[h.status]}</strong> — {h.newName} · proposé par {h.requestedBy.name} le {formatDate(h.requestedAt)}
                {h.resolvedBy ? ` · traité par ${h.resolvedBy.name} le ${formatDate(h.resolvedAt)}` : ''}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
