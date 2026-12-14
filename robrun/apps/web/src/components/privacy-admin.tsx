'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  type AdminPrivacyRequestDto,
  type ErasureSimulation,
  type PrivacyLogDto,
  type PrivacySettingsDto,
  type RetentionStats,
} from '@robrun/core';
import {
  OPEN_STATUSES,
  PURGE_LABELS,
  REQUEST_STATUS_LABELS,
  REQUEST_TYPE_LABELS,
  SINGLE_APPROVAL_AFTER_DAYS,
} from '@robrun/core/src/privacy/constants';
import { api } from '@/lib/client-api';
import { formatDate } from '@/lib/format';
import { useFeedback } from './feedback';
import { Icon } from './icons';
import { Modal } from './ui/modal';

interface Initial {
  requests: AdminPrivacyRequestDto[];
  stats: RetentionStats;
  settings: PrivacySettingsDto;
  log: PrivacyLogDto[];
  /** Simulation par catégorie de purge (durées enregistrées). */
  previews: Record<string, number>;
  /** Simulation de la proposition en attente (durées proposées). */
  proposed: Record<string, number>;
  attestation: { database: boolean; site: boolean };
}

type Dialog =
  | { kind: 'close'; req: AdminPrivacyRequestDto; outcome: 'resolve' | 'reject' }
  | { kind: 'approve'; req: AdminPrivacyRequestDto }
  | { kind: 'execute'; req: AdminPrivacyRequestDto }
  | { kind: 'simulate'; req: AdminPrivacyRequestDto; sim: ErasureSimulation };

const RETENTION: { key: keyof PrivacySettingsDto; flag: keyof PrivacySettingsDto; label: string }[] = [
  { key: 'ipRetentionDays', flag: 'purgeIpEnabled', label: PURGE_LABELS.ip },
  { key: 'authRetentionDays', flag: 'purgeAuthEnabled', label: PURGE_LABELS.auth },
  { key: 'auditRetentionDays', flag: 'purgeAuditEnabled', label: PURGE_LABELS.audit },
  { key: 'announcementRetentionDays', flag: 'purgeAnnouncementsEnabled', label: PURGE_LABELS.announcements },
  { key: 'formerMemberRetentionDays', flag: 'anonymizeFormerEnabled', label: PURGE_LABELS.former_members },
];

const FIELD_LABELS: Record<string, string> = {
  ipRetentionDays: 'Durée des adresses IP',
  authRetentionDays: 'Durée des événements de connexion',
  auditRetentionDays: 'Durée du journal d’audit',
  announcementRetentionDays: 'Durée des annonces archivées',
  formerMemberRetentionDays: 'Durée des fiches d’anciens membres',
  coolingOffDays: 'Délai de rétractation',
  purgeIpEnabled: 'Purge des adresses IP',
  purgeAuthEnabled: 'Purge des connexions',
  purgeAuditEnabled: 'Purge du journal d’audit',
  purgeAnnouncementsEnabled: 'Purge des annonces',
  anonymizeFormerEnabled: 'Anonymisation des anciens membres',
  auditExtensionReason: 'Justification',
};

function Stat({ label, value, warn }: { label: string; value: number; warn?: boolean }) {
  return (
    <div className={`rounded-lg border p-3 ${warn && value > 0 ? 'border-crimson/50 bg-crimson/10' : 'border-line bg-panel-2'}`}>
      <p className="text-2xl font-semibold tabular-nums">{value}</p>
      <p className="text-xs text-dim">{label}</p>
    </div>
  );
}

function Counts({ title, data }: { title: string; data: Record<string, number> }) {
  const rows = Object.entries(data).filter(([, n]) => n > 0);
  return (
    <div>
      <h3 className="text-sm font-medium">{title}</h3>
      {rows.length === 0 ? (
        <p className="mt-1 text-sm text-dim">Aucune ligne.</p>
      ) : (
        <ul className="mt-1 text-sm">
          {rows.map(([k, n]) => (
            <li key={k} className="flex justify-between gap-4 border-b border-line py-1">
              <span className="text-dim">{k}</span>
              <span className="tabular-nums">{n}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function PrivacyAdmin({ csrfToken, me, initial }: { csrfToken: string; me: string; initial: Initial }) {
  const fb = useFeedback();
  const router = useRouter();
  const [nowMs] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [text, setText] = useState('');
  const [scrub, setScrub] = useState(false);
  const [draft, setDraft] = useState<PrivacySettingsDto>(initial.settings);
  const [reason, setReason] = useState(initial.settings.auditExtensionReason ?? '');
  const { requests, stats, settings, log, proposed, attestation } = initial;
  const [ack, setAck] = useState(false);
  const proposedTotal = Object.values(proposed).reduce((a, b) => a + b, 0);
  const pending = settings.pendingChange;

  function close() {
    setDialog(null);
    setText('');
    setScrub(false);
  }

  async function call<T>(url: string, init: Parameters<typeof api<T>>[2], okMsg: string) {
    setBusy(true);
    const r = await api<T>(url, csrfToken, init);
    setBusy(false);
    if (r.ok) {
      fb.success(okMsg);
      close();
      router.refresh();
    } else fb.error(r.message);
    return r;
  }

  const act = (id: string, json: object, okMsg: string) => call(`/api/admin/privacy/requests/${id}`, { method: 'POST', json }, okMsg);

  async function simulate(req: AdminPrivacyRequestDto) {
    setBusy(true);
    const r = await api<{ simulation: ErasureSimulation }>(`/api/admin/privacy/requests/${req.id}/simulate`, csrfToken);
    setBusy(false);
    if (r.ok) setDialog({ kind: 'simulate', req, sim: r.data.simulation });
    else fb.error(r.message);
  }

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    const change: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(draft)) {
      if (k in FIELD_LABELS && k !== 'auditExtensionReason' && v !== (settings as unknown as Record<string, unknown>)[k]) change[k] = v;
    }
    if (reason !== (settings.auditExtensionReason ?? '')) change.auditExtensionReason = reason.trim() === '' ? null : reason.trim();
    if (Object.keys(change).length === 0) return fb.info('Aucun changement.');
    if (draft.auditRetentionDays > 365 && reason.trim() === '')
      return fb.error('Une durée d’audit supérieure à 365 jours doit être justifiée.');
    const r = await call<{ status: string }>('/api/admin/privacy/settings', { method: 'PUT', json: change }, 'Réglage enregistré.');
    if (r.ok && r.data.status === 'pending') fb.info('Proposition enregistrée : un autre administrateur doit la confirmer.');
  }

  const settle = (action: 'confirm' | 'cancel') =>
    call(
      '/api/admin/privacy/settings',
      { method: 'POST', json: action === 'confirm' ? { action, acknowledged: proposed } : { action } },
      action === 'confirm' ? 'Proposition confirmée.' : 'Proposition annulée.',
    );

  const elapsedDays = (r: AdminPrivacyRequestDto) => Math.floor((nowMs - new Date(r.receivedAt).getTime()) / 86_400_000);
  const justificationRequired = (r: AdminPrivacyRequestDto) => r.approvals === 0 && elapsedDays(r) >= SINGLE_APPROVAL_AFTER_DAYS;
  const open = (r: AdminPrivacyRequestDto) => OPEN_STATUSES.includes(r.status);
  const ready = (r: AdminPrivacyRequestDto) =>
    r.status === 'APPROVED' && r.executeAfter !== null && new Date(r.executeAfter).getTime() <= nowMs;

  return (
    <div className="space-y-8">
      <section className="card p-6" aria-labelledby="pa-demandes">
        <h2 id="pa-demandes" className="eyebrow">
          Demandes
        </h2>
        {requests.length === 0 ? (
          <p className="mt-3 rounded-lg border border-dashed border-line p-4 text-sm text-dim">Aucune demande.</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {requests.map((r) => (
              <li
                key={r.id}
                className={`rounded-lg border p-4 text-sm ${r.overdue ? 'border-crimson/60 bg-crimson/10' : 'border-line bg-panel-2'}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium">
                    {REQUEST_TYPE_LABELS[r.type]} · {r.subjectName}
                  </p>
                  <span className="rounded-full border border-line px-2.5 py-0.5 text-xs">{REQUEST_STATUS_LABELS[r.status]}</span>
                </div>
                <p className="mt-1 text-dim">
                  Reçue le {formatDate(r.receivedAt)} · échéance {formatDate(r.dueAt)}
                  {open(r) && (
                    <>
                      {' · '}
                      {r.overdue ? (
                        <strong className="text-signal">en retard de {Math.abs(r.daysLeft)} j</strong>
                      ) : (
                        <span>{r.daysLeft} j restants</span>
                      )}
                    </>
                  )}
                  {r.type === 'ERASURE' && ` · ${r.approvals} validation${r.approvals > 1 ? 's' : ''}`}
                  {!r.stillInGuild && ' · a quitté le serveur'}
                </p>
                {r.message && <p className="mt-2 whitespace-pre-line rounded border border-line bg-panel p-2">{r.message}</p>}
                {r.executeAfter && r.status === 'APPROVED' && (
                  <p className="mt-1 text-dim">Exécutable à partir du {formatDate(r.executeAfter)}.</p>
                )}
                {r.resolutionNote && <p className="mt-1 whitespace-pre-line text-dim">Réponse : {r.resolutionNote}</p>}
                <div className="mt-3 flex flex-wrap gap-2">
                  {r.status === 'RECEIVED' && (
                    <button
                      type="button"
                      className="btn !py-1.5"
                      disabled={busy}
                      onClick={() => void act(r.id, { action: 'acknowledge' }, 'Accusé de réception enregistré.')}
                    >
                      Accuser réception
                    </button>
                  )}
                  {(r.type === 'ACCESS' || r.type === 'PORTABILITY') && open(r) && (
                    <a className="btn !py-1.5" href={`/api/admin/privacy/requests/${r.id}/export`} download>
                      Exporter les données
                    </a>
                  )}
                  {r.type === 'ERASURE' && open(r) && (
                    <button type="button" className="btn !py-1.5" disabled={busy} onClick={() => void simulate(r)}>
                      Simuler l’effacement
                    </button>
                  )}
                  {r.type === 'ERASURE' && open(r) && !r.approverIds.includes(me) && r.status !== 'APPROVED' && (
                    <button type="button" className="btn !py-1.5" onClick={() => setDialog({ kind: 'approve', req: r })}>
                      Valider l’effacement
                    </button>
                  )}
                  {r.type === 'ERASURE' && ready(r) && (
                    <button type="button" className="btn btn-danger !py-1.5" onClick={() => setDialog({ kind: 'execute', req: r })}>
                      Exécuter l’effacement
                    </button>
                  )}
                  {r.type === 'ERASURE' && r.status === 'COMPLETED' && (
                    <button
                      type="button"
                      className="btn !py-1.5"
                      disabled={busy}
                      onClick={() =>
                        void fb
                          .confirm({
                            title: 'Lever l’exclusion ?',
                            message: 'La personne pourra de nouveau se connecter et être recréée par la synchronisation Discord.',
                            confirmLabel: 'Lever l’exclusion',
                          })
                          .then((ok) => (ok ? act(r.id, { action: 'lift_exclusion', confirm: true }, 'Exclusion levée.') : undefined))
                      }
                    >
                      Lever l’exclusion
                    </button>
                  )}
                  {open(r) && (
                    <>
                      <button
                        type="button"
                        className="btn !py-1.5"
                        onClick={() => setDialog({ kind: 'close', req: r, outcome: 'resolve' })}
                      >
                        Clore avec une réponse
                      </button>
                      <button type="button" className="btn !py-1.5" onClick={() => setDialog({ kind: 'close', req: r, outcome: 'reject' })}>
                        Refuser
                      </button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card p-6" aria-labelledby="pa-conservation">
        <h2 id="pa-conservation" className="eyebrow">
          Conservation
        </h2>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="Membres sur le serveur" value={stats.members.inGuild} />
          <Stat label="Anciens membres" value={stats.members.former} />
          <Stat label="Anciens membres au-delà de la durée" value={stats.members.formerEligible} warn />
          <Stat label="Entrées d’audit" value={stats.audit.total} />
          <Stat label="Entrées avec adresse IP" value={stats.audit.withIp} />
          <Stat label="Adresses IP au-delà de la durée" value={stats.audit.ipOlderThanRetention} warn />
          <Stat label="Connexions au-delà de la durée" value={stats.audit.authOlderThanRetention} warn />
          <Stat label="Audit purgeable au-delà de la durée" value={stats.audit.adminOlderThanRetention} warn />
          <Stat label="Annonces archivées" value={stats.announcements.archived} />
          <Stat label="Annonces au-delà de la durée" value={stats.announcements.olderThanRetention} warn />
          <Stat label="Demandes en cours" value={stats.requests.open} />
          <Stat label="Demandes en retard" value={stats.requests.overdue} warn />
          <Stat label="Échéance sous 7 jours" value={stats.requests.dueSoon} />
          <Stat label="Demandes closes" value={stats.requests.completed} />
          <Stat label="Exclusions actives" value={stats.exclusions} />
        </div>
        <p className="hint mt-3">
          Sauvegardes : leur durée de conservation n’est pas gérée ici. Les valeurs « au-delà de la durée » s’appliquent aux durées réglées
          ci-dessous, même si la purge est désactivée.
        </p>
      </section>

      <section className="card p-6" aria-labelledby="pa-purges">
        <h2 id="pa-purges" className="eyebrow">
          Purges automatiques
        </h2>
        {(!attestation.site || !attestation.database) && (
          <p role="alert" className="mt-3 rounded-lg border border-signal/50 bg-signal/10 p-3 text-sm">
            La clé d’attestation n’est pas configurée ({!attestation.site ? 'côté site : PRIVACY_ATTEST_KEY' : 'côté base de données'}) :
            aucune validation d’effacement ni confirmation de réglage n’est possible tant qu’elle ne l’est pas.
          </p>
        )}
        <p className="mt-2 max-w-3xl text-sm text-dim">
          Les permissions, les opérations financières et le RGPD ne sont jamais purgés du journal d’audit : seules les catégories techniques
          le sont. Toutes les purges sont désactivées par défaut. Activer une purge ou réduire une durée crée une proposition qu’un autre
          administrateur doit confirmer.
        </p>
        {pending && (
          <div role="status" className="mt-4 rounded-lg border border-gold/50 bg-gold/10 p-4 text-sm">
            <p className="font-medium">Proposition en attente de confirmation</p>
            <ul className="mt-2 list-disc pl-5">
              {Object.entries(pending).map(([k, v]) => (
                <li key={k}>
                  {FIELD_LABELS[k] ?? k} : {typeof v === 'boolean' ? (v ? 'activée' : 'désactivée') : String(v ?? '—')}
                </li>
              ))}
            </ul>
            <div className="mt-3 rounded-md border border-line bg-panel-2 p-3">
              <p className="font-medium">Simulation (rien n’a encore été supprimé)</p>
              {Object.keys(proposed).length === 0 ? (
                <p className="hint mt-1">Cette proposition ne supprime ni n’anonymise aucune donnée existante.</p>
              ) : (
                <>
                  <ul className="mt-1 list-disc pl-5">
                    {Object.entries(proposed).map(([k, n]) => (
                      <li key={k}>
                        {PURGE_LABELS[k as keyof typeof PURGE_LABELS]} : <strong>{n}</strong> élément{n > 1 ? 's' : ''} concerné
                        {n > 1 ? 's' : ''}
                      </li>
                    ))}
                  </ul>
                  <label className="mt-2 flex items-start gap-2">
                    <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />
                    <span>
                      Je confirme explicitement : {proposedTotal} élément
                      {proposedTotal > 1 ? 's seront supprimés ou anonymisés' : ' sera supprimé ou anonymisé'} dès la prochaine exécution du
                      bot, puis la purge s’appliquera automatiquement.
                    </span>
                  </label>
                </>
              )}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                className="btn btn-primary !py-1.5"
                disabled={
                  busy ||
                  settings.pendingBy === me ||
                  (Object.keys(proposed).length > 0 && !ack) ||
                  !attestation.site ||
                  !attestation.database
                }
                onClick={() => void settle('confirm')}
              >
                Confirmer
              </button>
              <button type="button" className="btn !py-1.5" disabled={busy} onClick={() => void settle('cancel')}>
                Annuler la proposition
              </button>
              {settings.pendingBy === me ? (
                <p className="w-full text-xs text-dim" role="note">
                  Vous avez fait cette proposition : un autre administrateur doit la confirmer.
                </p>
              ) : Object.keys(proposed).length > 0 && !ack ? (
                <p className="w-full text-xs text-dim" role="note">
                  Cochez l’accusé de réception des nombres simulés pour pouvoir confirmer.
                </p>
              ) : null}
            </div>
            {settings.pendingBy === me && (
              <p className="hint mt-2">Vous êtes l’auteur de cette proposition : un autre administrateur doit la confirmer.</p>
            )}
          </div>
        )}
        <form onSubmit={(e) => void saveSettings(e)} className="mt-5 space-y-3" noValidate>
          {RETENTION.map(({ key, flag, label }) => (
            <div key={key} className="grid items-center gap-3 rounded-lg border border-line bg-panel-2 p-3 sm:grid-cols-[1fr_9rem_auto]">
              <label htmlFor={`pa-${key}`} className="text-sm">
                {label}
              </label>
              <div className="flex items-center gap-2">
                <input
                  id={`pa-${key}`}
                  type="number"
                  inputMode="numeric"
                  className="input"
                  value={draft[key] as number}
                  onChange={(e) => setDraft({ ...draft, [key]: Number(e.target.value) })}
                />
                <span className="text-sm text-dim">jours</span>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={draft[flag] as boolean}
                  onChange={(e) => setDraft({ ...draft, [flag]: e.target.checked })}
                />
                Activée
              </label>
            </div>
          ))}
          <div className="grid items-center gap-3 rounded-lg border border-line bg-panel-2 p-3 sm:grid-cols-[1fr_9rem_auto]">
            <label htmlFor="pa-cooling" className="text-sm">
              Délai de rétractation avant un effacement
            </label>
            <div className="flex items-center gap-2">
              <input
                id="pa-cooling"
                type="number"
                inputMode="numeric"
                className="input"
                value={draft.coolingOffDays}
                onChange={(e) => setDraft({ ...draft, coolingOffDays: Number(e.target.value) })}
              />
              <span className="text-sm text-dim">jours</span>
            </div>
            <span />
          </div>
          <div>
            <label htmlFor="pa-reason" className="label">
              Justification d’une durée d’audit supérieure à 365 jours
            </label>
            <textarea
              id="pa-reason"
              className="input min-h-20"
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          <button type="submit" className="btn btn-primary" disabled={busy || Boolean(pending)}>
            Proposer ces réglages
          </button>
        </form>
      </section>

      <section className="card p-6" aria-labelledby="pa-journal">
        <h2 id="pa-journal" className="eyebrow">
          Historique des traitements
        </h2>
        {log.length === 0 ? (
          <p className="mt-3 rounded-lg border border-dashed border-line p-4 text-sm text-dim">Aucun traitement enregistré.</p>
        ) : (
          <ul className="mt-4 divide-y divide-line text-sm">
            {log.map((l) => (
              <li key={l.id} className="flex flex-wrap gap-x-4 gap-y-1 py-2">
                <time className="w-44 shrink-0 text-dim" dateTime={l.at}>
                  {formatDate(l.at)}
                </time>
                <span className="font-mono">{l.kind}</span>
                {l.details !== null && l.details !== undefined && (
                  <span className="min-w-0 break-words text-dim">{JSON.stringify(l.details).slice(0, 160)}</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {dialog?.kind === 'close' && (
        <Modal title={dialog.outcome === 'resolve' ? 'Clore la demande' : 'Refuser la demande'} labelId="pa-close" onClose={close}>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (text.trim() === '') return fb.error('Une réponse est obligatoire.');
              void act(dialog.req.id, { action: dialog.outcome, note: text.trim() }, 'Demande traitée.');
            }}
          >
            <label htmlFor="pa-note" className="label">
              Réponse envoyée à la personne
            </label>
            <textarea id="pa-note" className="input min-h-28" maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} />
            <div className="flex justify-end gap-2">
              <button type="button" className="btn" onClick={close}>
                Retour
              </button>
              <button type="submit" className={dialog.outcome === 'reject' ? 'btn btn-danger' : 'btn btn-primary'} disabled={busy}>
                {dialog.outcome === 'resolve' ? 'Clore' : 'Refuser'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {dialog?.kind === 'approve' && (
        <Modal title="Valider l’effacement" labelId="pa-approve" onClose={close}>
          <form
            className="space-y-3 text-sm"
            onSubmit={(e) => {
              e.preventDefault();
              const j = text.trim();
              if (justificationRequired(dialog.req) && j.length < 10) return fb.error('Justification obligatoire (10 caractères minimum).');
              if (j !== '' && j.length < 10) return fb.error('La justification doit faire au moins 10 caractères.');
              void act(dialog.req.id, { action: 'approve', justification: j === '' ? null : j }, 'Validation enregistrée.');
            }}
          >
            <p className="text-dim">
              L’effacement exige deux validations de deux administrateurs différents. Passé {SINGLE_APPROVAL_AFTER_DAYS} jours, une seule
              validation justifiée suffit afin de respecter le délai légal.
            </p>
            <label htmlFor="pa-just" className="label">
              Justification {justificationRequired(dialog.req) ? '(obligatoire)' : '(facultative)'}
            </label>
            <textarea id="pa-just" className="input min-h-24" maxLength={500} value={text} onChange={(e) => setText(e.target.value)} />
            <div className="flex justify-end gap-2">
              <button type="button" className="btn" onClick={close}>
                Retour
              </button>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                Valider
              </button>
            </div>
          </form>
        </Modal>
      )}

      {dialog?.kind === 'execute' && (
        <Modal title="Exécuter l’effacement" labelId="pa-exec" onClose={close}>
          <div className="space-y-3 text-sm">
            <p>
              Cette action est <strong>irréversible</strong> pour {dialog.req.subjectName} : l’identité est remplacée par un pseudonyme dans
              l’historique, le texte libre est effacé et la personne est ajoutée à la liste d’exclusion. Les montants et totaux sont
              conservés sans identification.
            </p>
            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-1" checked={scrub} onChange={(e) => setScrub(e.target.checked)} />
              <span>Nettoyer aussi les mentions de son nom dans le texte libre d’autres personnes.</span>
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn" onClick={close}>
                Retour
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={busy}
                onClick={() => void act(dialog.req.id, { action: 'execute', scrubMentions: scrub, confirm: true }, 'Effacement exécuté.')}
              >
                Exécuter définitivement
              </button>
            </div>
          </div>
        </Modal>
      )}

      {dialog?.kind === 'simulate' && (
        <Modal title="Simulation d’effacement" labelId="pa-sim" onClose={close}>
          <div className="space-y-4">
            <p className="text-sm text-dim">Lecture seule : rien n’a été modifié.</p>
            <Counts title="Lignes pseudonymisées" data={dialog.sim.rows} />
            <Counts title="Lignes supprimées" data={dialog.sim.deleted} />
            <Counts title="Mentions dans le texte d’autres personnes" data={dialog.sim.mentions} />
            {dialog.sim.publishedAnnouncementsToEdit > 0 && (
              <p className="text-sm">{dialog.sim.publishedAnnouncementsToEdit} annonce(s) publiée(s) sur Discord à modifier.</p>
            )}
            {dialog.sim.warnings.length > 0 && (
              <ul className="space-y-1 text-sm">
                {dialog.sim.warnings.map((w) => (
                  <li key={w} className="flex gap-2 text-gold">
                    <Icon name="alert" className="mt-0.5 size-4 shrink-0" /> {w}
                  </li>
                ))}
              </ul>
            )}
            <div className="flex justify-end">
              <button type="button" className="btn" onClick={close}>
                Fermer
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
