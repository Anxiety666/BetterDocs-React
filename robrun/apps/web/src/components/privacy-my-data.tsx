'use client';

import { useCallback, useState } from 'react';
import { type PrivacyRequestDto } from '@robrun/core';
import {
  OPEN_STATUSES,
  PRIVACY_REQUEST_TYPES,
  REQUEST_STATUS_LABELS,
  REQUEST_TYPE_LABELS,
  MESSAGE_MAX,
} from '@robrun/core/src/privacy/constants';
import { api } from '@/lib/client-api';
import { formatDate } from '@/lib/format';
import { useFeedback } from './feedback';
import { Icon } from './icons';
import { Modal } from './ui/modal';

export interface MyDataSummary {
  username: string;
  robPseudo: string | null;
  hasBio: boolean;
  sessions: number;
  entriesAboutMe: number;
  entriesRecorded: number;
  announcementsAuthored: number;
  securityEvents: number;
}

const HINTS: Record<string, string> = {
  ACCESS: 'Obtenir une copie de vos données.',
  RECTIFICATION: 'Faire corriger une donnée inexacte.',
  ERASURE: 'Faire effacer vos données. Une confirmation est demandée.',
  RESTRICTION: 'Demander la suspension de certains traitements.',
  OBJECTION: 'Vous opposer à un traitement.',
  PORTABILITY: 'Récupérer vos données dans un format réutilisable.',
};

/** Espace « Mes données personnelles » : résumé, export, dépôt et suivi des demandes. */
export function PrivacyMyData({
  csrfToken,
  summary,
  initial,
}: {
  csrfToken: string;
  summary: MyDataSummary;
  initial: PrivacyRequestDto[];
}) {
  const fb = useFeedback();
  const [requests, setRequests] = useState(initial);
  const [type, setType] = useState<string>('ACCESS');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const reload = useCallback(async () => {
    const r = await api<{ requests: PrivacyRequestDto[] }>('/api/privacy/requests', csrfToken);
    if (r.ok) setRequests(r.data.requests);
  }, [csrfToken]);

  async function send() {
    setBusy(true);
    const r = await api<unknown>('/api/privacy/requests', csrfToken, {
      method: 'POST',
      json: { type, message: message.trim() === '' ? null : message.trim() },
    });
    setBusy(false);
    setConfirming(false);
    if (r.ok) {
      setMessage('');
      fb.success('Votre demande est enregistrée. Un administrateur y répondra dans le délai légal de 30 jours.');
      await reload();
    } else fb.error(r.message);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (type === 'ERASURE') setConfirming(true);
    else void send();
  }

  async function cancel(id: string) {
    const ok = await fb.confirm({
      title: 'Annuler cette demande ?',
      message: 'La demande sera retirée. Vous pourrez en déposer une nouvelle.',
      confirmLabel: 'Annuler la demande',
    });
    if (!ok) return;
    const r = await api<unknown>(`/api/privacy/requests/${id}/cancel`, csrfToken, { method: 'POST' });
    if (r.ok) {
      fb.success('Demande annulée.');
      await reload();
    } else fb.error(r.message);
  }

  const stats: [string, number][] = [
    ['Sessions actives ou récentes', summary.sessions],
    ['Écritures de ressources virtuelles à votre nom', summary.entriesAboutMe],
    ['Écritures saisies par vous pour d’autres', summary.entriesRecorded],
    ['Annonces rédigées', summary.announcementsAuthored],
    ['Événements de sécurité', summary.securityEvents],
  ];

  return (
    <section className="card p-6 lg:col-span-3" aria-labelledby="mes-donnees">
      <h2 id="mes-donnees" className="eyebrow">
        Mes données personnelles
      </h2>
      <p className="mt-2 max-w-3xl text-sm text-dim">
        Vous pouvez consulter vos données, les télécharger, demander leur correction ou leur effacement, et suivre vos demandes. Vous n’avez
        pas besoin de quitter le serveur Discord pour exercer ces droits.
      </p>

      <div className="mt-5 grid gap-6 lg:grid-cols-2">
        <div>
          <h3 className="text-sm font-medium">Ce que le site conserve sur vous</h3>
          <dl className="mt-3 divide-y divide-line rounded-lg border border-line text-sm">
            <div className="flex justify-between gap-4 px-3 py-2">
              <dt className="text-dim">Profil</dt>
              <dd className="text-right">
                {summary.username}
                {summary.robPseudo ? ` · ${summary.robPseudo}` : ''}
                {summary.hasBio ? ' · présentation renseignée' : ''}
              </dd>
            </div>
            {stats.map(([label, n]) => (
              <div key={label} className="flex justify-between gap-4 px-3 py-2">
                <dt className="text-dim">{label}</dt>
                <dd className="tabular-nums">{n}</dd>
              </div>
            ))}
          </dl>
          <a className="btn mt-4" href="/api/privacy/export" download>
            <Icon name="archive" className="size-4" /> Télécharger mon export JSON
          </a>
          <p className="hint mt-2">L’export contient uniquement vos données. Il ne contient aucune donnée d’un autre membre.</p>
        </div>

        <form onSubmit={submit} className="space-y-4" noValidate>
          <h3 className="text-sm font-medium">Exercer un droit</h3>
          <div>
            <label htmlFor="pd-type" className="label">
              Type de demande
            </label>
            <select id="pd-type" className="input" value={type} onChange={(e) => setType(e.target.value)}>
              {PRIVACY_REQUEST_TYPES.map((t) => (
                <option key={t} value={t}>
                  {REQUEST_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
            <p className="hint mt-1">{HINTS[type]}</p>
          </div>
          <div>
            <label htmlFor="pd-msg" className="label">
              Message (facultatif)
            </label>
            <textarea
              id="pd-msg"
              className="input min-h-24"
              maxLength={MESSAGE_MAX}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
            <p className="hint mt-1">
              {message.length} / {MESSAGE_MAX}
            </p>
          </div>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            Envoyer la demande
          </button>
        </form>
      </div>

      <h3 className="mt-8 text-sm font-medium">Suivi de mes demandes</h3>
      {requests.length === 0 ? (
        <p className="mt-3 rounded-lg border border-dashed border-line p-4 text-sm text-dim">Aucune demande pour le moment.</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {requests.map((r) => {
            const open = OPEN_STATUSES.includes(r.status);
            return (
              <li key={r.id} className="rounded-lg border border-line bg-panel-2 p-4 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium">{REQUEST_TYPE_LABELS[r.type]}</p>
                  <span className="rounded-full border border-line px-2.5 py-0.5 text-xs">{REQUEST_STATUS_LABELS[r.status]}</span>
                </div>
                <p className="mt-1 text-dim">
                  Reçue le {formatDate(r.receivedAt)}
                  {open && <> · réponse attendue avant le {formatDate(r.dueAt)}</>}
                </p>
                {r.type === 'ERASURE' && r.status === 'APPROVED' && r.executeAfter && (
                  <p className="mt-1">
                    Délai de rétractation : l’effacement ne sera pas exécuté avant le {formatDate(r.executeAfter)}. Vous pouvez annuler
                    d’ici là.
                  </p>
                )}
                {r.resolutionNote && <p className="mt-1 whitespace-pre-line">Réponse : {r.resolutionNote}</p>}
                {open && (
                  <button type="button" className="btn mt-3 !py-1.5" onClick={() => void cancel(r.id)}>
                    Annuler la demande
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {confirming && (
        <Modal title="Confirmer la demande d’effacement" labelId="pd-erase" onClose={() => setConfirming(false)}>
          <div className="space-y-3 text-sm">
            <p>Vous demandez l’effacement de vos données personnelles. Voici ce que cela implique :</p>
            <ul className="list-disc space-y-1 pl-5 text-dim">
              <li>
                Votre demande est examinée par des administrateurs, puis un délai de rétractation s’applique avant toute exécution. Vous
                pouvez l’annuler pendant ce délai.
              </li>
              <li>
                L’historique financier des ressources virtuelles est conservé, sans vous identifier : les montants et totaux restent, votre
                nom disparaît.
              </li>
              <li>Si l’effacement est exécuté, vous perdez l’accès au site. Vous restez libre de rester sur le serveur Discord.</li>
              <li>Tant qu’il n’est pas exécuté, votre accès au site n’est pas modifié.</li>
            </ul>
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button type="button" className="btn" onClick={() => setConfirming(false)}>
                Retour
              </button>
              <button type="button" className="btn btn-danger" disabled={busy} onClick={() => void send()}>
                Confirmer la demande d’effacement
              </button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}
