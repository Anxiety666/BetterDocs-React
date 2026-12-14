'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api } from '@/lib/client-api';
import { formatDate } from '@/lib/format';
import { formatAmountText, toLocalInput } from '@/lib/money';
import { Amount } from './coin';
import { FinanceDisclaimer, FinanceIndicators, type Figures } from './finance-ui';
import { Icon } from './icons';
import { Modal } from './ui/modal';
import { Empty, ErrorBox, Loading } from './ui/states';

interface Revision {
  kind: 'CORRECTED' | 'CANCELLED';
  version: number;
  previousAmount: string;
  newAmount: string | null;
  previousContributedAt: string;
  newContributedAt: string | null;
  previousComment: string | null;
  newComment: string | null;
  reason: string;
  by: string;
  at: string;
}
type Kind = 'CONTRIBUTION' | 'EXPENSE';
interface Contribution {
  id: string;
  kind: Kind;
  amount: string;
  originalAmount: string;
  contributedAt: string;
  comment: string | null;
  status: 'ACTIVE' | 'CANCELLED';
  version: number;
  recordedAt: string;
  recordedBy: string;
  lastModifiedAt: string | null;
  lastModifiedBy: string | null;
  revisions: Revision[];
}
interface View {
  summary?: {
    total: string;
    count: number;
    last: { amount: string; contributedAt: string } | null;
    finance: Figures;
    lastExpense: { amount: string; contributedAt: string } | null;
  };
  rank?: number | null;
  profitRank?: number | null;
  history?: { items: Contribution[]; total: number; page: number; pageSize: number; pageCount: number; cancelledCount: number };
  inGuild: boolean;
  capabilities: { canCreate: boolean; canCorrect: boolean };
}

const MAX_COMMENT = 300;

/** Libellés par catégorie : « argent rapporté » (donné au clan) / « argent dépensé » (fourni au joueur par le clan). */
const WORDS = {
  CONTRIBUTION: {
    add: 'Ajouter de l’argent rapporté',
    title: 'Ajouter de l’argent rapporté',
    intro: 'Argent virtuel rapporté au clan par',
    date: 'Date et heure de la contribution',
    submit: 'Enregistrer l’argent rapporté',
    done: 'Argent rapporté enregistré.',
    noun: 'cette contribution',
    badge: 'Rapporté',
    tone: 'border-ok/40 text-ok',
  },
  EXPENSE: {
    add: 'Ajouter de l’argent dépensé',
    title: 'Ajouter de l’argent dépensé',
    intro: 'Argent virtuel fourni par le clan à',
    date: 'Date et heure de la dépense',
    submit: 'Enregistrer l’argent dépensé',
    done: 'Argent dépensé enregistré.',
    noun: 'cette dépense',
    badge: 'Dépensé',
    tone: 'border-crimson/40 text-signal',
  },
} as const satisfies Record<Kind, Record<string, string>>;
const newKey = () => crypto.randomUUID();

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-line bg-panel-2 px-3 py-3">
      <dt className="text-xs text-dim">{label}</dt>
      <dd className="mt-1 text-base font-semibold">{children}</dd>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ saisie d'un don

function RecordDialog({
  kind,
  memberId,
  memberName,
  csrf,
  onClose,
  onDone,
}: {
  kind: Kind;
  memberId: string;
  memberName: string;
  csrf: string;
  onClose: () => void;
  onDone: () => void;
}) {
  // La clé d'idempotence est créée à l'ouverture de la fenêtre : un double clic ou un renvoi réseau ne crée JAMAIS deux dons.
  const [key] = useState(newKey);
  const [amount, setAmount] = useState('');
  const [when, setWhen] = useState(() => toLocalInput(new Date(Date.now() - 60_000)));
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const w = WORDS[kind];

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    setFieldErrors({});
    const r = await api<{ contribution: Contribution; duplicate: boolean }>(`/api/contributions/members/${memberId}`, csrf, {
      method: 'POST',
      json: {
        kind,
        amount: amount.trim(),
        contributedAt: new Date(when).toISOString(),
        comment: comment.trim() === '' ? null : comment.trim(),
        idempotencyKey: key,
      },
    });
    setBusy(false);
    if (r.ok) {
      onDone();
      return;
    }
    const champs = (r.body as { champs?: { field: string; message: string }[] } | null)?.champs;
    if (champs?.length) setFieldErrors(Object.fromEntries(champs.map((c) => [c.field, c.message])));
    setError(r.message);
  }

  return (
    <Modal title={w.title} labelId="don-titre" onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} className="space-y-4" noValidate>
        <p className="text-sm text-dim">
          {w.intro} <strong className="text-fg">{memberName}</strong>. L&apos;enregistrement est conservé dans l&apos;historique avec votre
          nom ; il ne se supprime pas, il se corrige ou s&apos;annule avec un motif.
        </p>
        <div>
          <label htmlFor="don-montant" className="label">
            Montant (nombre entier)
          </label>
          <input
            id="don-montant"
            className="input"
            inputMode="numeric"
            autoComplete="off"
            autoFocus
            required
            placeholder="ex. 25000"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            aria-invalid={fieldErrors.amount ? true : undefined}
            aria-describedby="don-montant-aide"
          />
          <p id="don-montant-aide" className={`hint ${fieldErrors.amount ? 'text-signal' : ''}`}>
            {fieldErrors.amount ??
              (amount.trim() ? `Vous enregistrez : ${formatAmountText(amount.replace(/\s/g, ''))}` : 'Chiffres uniquement, sans décimale.')}
          </p>
        </div>
        <div>
          <label htmlFor="don-date" className="label">
            {w.date}
          </label>
          <input
            id="don-date"
            type="datetime-local"
            className="input"
            required
            value={when}
            onChange={(e) => setWhen(e.target.value)}
            aria-invalid={fieldErrors.contributedAt ? true : undefined}
          />
          {fieldErrors.contributedAt && <p className="hint text-signal">{fieldErrors.contributedAt}</p>}
        </div>
        <div>
          <label htmlFor="don-commentaire" className="label">
            Motif (facultatif)
          </label>
          <textarea
            id="don-commentaire"
            className="input min-h-20"
            maxLength={MAX_COMMENT}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            aria-invalid={fieldErrors.comment ? true : undefined}
          />
          <p className={`hint ${fieldErrors.comment ? 'text-signal' : ''}`}>
            {fieldErrors.comment ?? `${comment.length} / ${MAX_COMMENT} caractères`}
          </p>
        </div>
        {error && <ErrorBox message={error} />}
        <div className="flex flex-wrap justify-end gap-3">
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Annuler
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy || amount.trim() === ''}>
            <Icon name="check" className="size-4" /> {busy ? 'Enregistrement…' : w.submit}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ------------------------------------------------------------------------------------------- correction / annulation

function ReviseDialog({
  mode,
  item,
  csrf,
  onClose,
  onDone,
}: {
  mode: 'correct' | 'cancel';
  item: Contribution;
  csrf: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const [amount, setAmount] = useState(item.amount);
  const [when, setWhen] = useState(() => toLocalInput(new Date(item.contributedAt)));
  const [comment, setComment] = useState(item.comment ?? '');
  const [reason, setReason] = useState('');
  const [step, setStep] = useState<'form' | 'confirm'>('form');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const newIso = new Date(when).toISOString();
  const changed = {
    amount: amount.replace(/\s/g, '') !== item.amount,
    date: Math.abs(new Date(newIso).getTime() - new Date(item.contributedAt).getTime()) >= 60_000,
    comment: (comment.trim() || null) !== item.comment,
  };
  const anyChange = changed.amount || changed.date || changed.comment;
  const reasonOk = reason.trim().length >= 5;

  async function send() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const r =
      mode === 'cancel'
        ? await api(`/api/contributions/${item.id}/cancel`, csrf, {
            method: 'POST',
            json: { expectedVersion: item.version, reason: reason.trim() },
          })
        : await api(`/api/contributions/${item.id}`, csrf, {
            method: 'PATCH',
            json: {
              expectedVersion: item.version,
              ...(changed.amount ? { amount: amount.replace(/\s/g, '') } : {}),
              ...(changed.date ? { contributedAt: newIso } : {}),
              ...(changed.comment ? { comment: comment.trim() || null } : {}),
              reason: reason.trim(),
            },
          });
    setBusy(false);
    if (r.ok) {
      onDone();
      return;
    }
    setError(r.message);
    if (r.status === 409) setStep('form');
  }

  const w = WORDS[item.kind];
  const title = mode === 'cancel' ? `Annuler ${w.noun}` : `Corriger ${w.noun}`;
  return (
    <Modal title={title} labelId="revise-titre" onClose={onClose}>
      <div className="space-y-4">
        <p className="rounded-lg border border-line bg-panel-2 p-3 text-sm">
          {item.kind === 'EXPENSE' ? 'Argent dépensé' : 'Argent rapporté'} enregistré par {item.recordedBy} le {formatDate(item.recordedAt)}{' '}
          : <Amount value={item.originalAmount} strong /> le {formatDate(item.contributedAt)}.
        </p>
        {mode === 'correct' && step === 'form' && (
          <>
            <div>
              <label htmlFor="rev-montant" className="label">
                Montant
              </label>
              <input id="rev-montant" className="input" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </div>
            <div>
              <label htmlFor="rev-date" className="label">
                Date et heure
              </label>
              <input id="rev-date" type="datetime-local" className="input" value={when} onChange={(e) => setWhen(e.target.value)} />
            </div>
            <div>
              <label htmlFor="rev-comm" className="label">
                Motif de la transaction
              </label>
              <textarea
                id="rev-comm"
                className="input min-h-16"
                maxLength={MAX_COMMENT}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
              />
            </div>
          </>
        )}
        {step === 'form' && (
          <div>
            <label htmlFor="rev-motif" className="label">
              Motif (obligatoire, conservé dans l&apos;historique)
            </label>
            <textarea
              id="rev-motif"
              className="input min-h-16"
              maxLength={300}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="ex. Erreur de saisie du montant"
              autoFocus={mode === 'cancel'}
            />
            <p className="hint">Au moins 5 caractères.</p>
          </div>
        )}
        {step === 'confirm' && (
          <div
            role="group"
            aria-label="Récapitulatif de la correction"
            className="space-y-2 rounded-lg border border-gold/40 bg-gold/5 p-3 text-sm"
          >
            <p className="font-semibold">Vérifiez avant de confirmer :</p>
            <ul className="list-disc space-y-1 pl-5">
              {changed.amount && (
                <li>
                  Montant : <Amount value={item.amount} /> → <Amount value={amount.replace(/\s/g, '')} strong />
                </li>
              )}
              {changed.date && (
                <li>
                  Date : {formatDate(item.contributedAt)} → {formatDate(newIso)}
                </li>
              )}
              {changed.comment && <li>Commentaire modifié.</li>}
            </ul>
            <p>Motif : « {reason.trim()} »</p>
            <p className="text-dim">L&apos;ancienne valeur reste visible dans l&apos;historique des modifications.</p>
          </div>
        )}
        {mode === 'cancel' && step === 'form' && (
          <p className="text-sm text-dim">
            La transaction ne sera pas supprimée : elle restera visible, marquée « annulée », et ne comptera plus dans les totaux ni les
            classements (elle n’est jamais comptée deux fois). Une annulation est définitive.
          </p>
        )}
        {error && <ErrorBox message={error} />}
        <div className="flex flex-wrap justify-end gap-3">
          {step === 'confirm' ? (
            <button type="button" className="btn" onClick={() => setStep('form')} disabled={busy}>
              Retour
            </button>
          ) : (
            <button type="button" className="btn" onClick={onClose} disabled={busy}>
              Fermer
            </button>
          )}
          {mode === 'cancel' ? (
            <>
              {!reasonOk && (
                <p className="mr-auto self-center text-xs text-dim" role="note">
                  Saisissez le motif de l’annulation (5 caractères minimum) pour continuer.
                </p>
              )}
              <button type="button" className="btn btn-danger" disabled={busy || !reasonOk} onClick={() => void send()}>
                {busy ? 'Annulation…' : `Confirmer l’annulation de ${w.noun}`}
              </button>
            </>
          ) : step === 'form' ? (
            <>
              {(!anyChange || !reasonOk) && (
                <p className="mr-auto self-center text-xs text-dim" role="note">
                  {!anyChange ? 'Modifiez au moins un champ (montant, date ou commentaire).' : 'Saisissez le motif (5 caractères minimum).'}
                </p>
              )}
              <button type="button" className="btn btn-primary" disabled={!anyChange || !reasonOk} onClick={() => setStep('confirm')}>
                Vérifier la correction
              </button>
            </>
          ) : (
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void send()}>
              {busy ? 'Enregistrement…' : 'Confirmer la correction'}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}

// ----------------------------------------------------------------------------------------------------- panneau

function RevisionList({ revisions }: { revisions: Revision[] }) {
  return (
    <ol className="mt-2 space-y-2 border-l border-line pl-3 text-xs text-dim">
      {revisions.map((r) => (
        <li key={r.version}>
          <p className="text-fg">
            {r.kind === 'CANCELLED' ? 'Annulé' : 'Corrigé'} par {r.by} le {formatDate(r.at)}
          </p>
          {r.kind === 'CORRECTED' && r.newAmount !== null && r.newAmount !== r.previousAmount && (
            <p>
              Montant : {formatAmountText(r.previousAmount)} → {formatAmountText(r.newAmount)}
            </p>
          )}
          {r.newContributedAt && r.newContributedAt !== r.previousContributedAt && (
            <p>
              Date : {formatDate(r.previousContributedAt)} → {formatDate(r.newContributedAt)}
            </p>
          )}
          {r.kind === 'CORRECTED' && r.newComment !== r.previousComment && <p>Commentaire modifié.</p>}
          <p>Motif : {r.reason}</p>
        </li>
      ))}
    </ol>
  );
}

export function ContributionsPanel({ memberId, memberName, csrf }: { memberId: string; memberName: string; csrf: string }) {
  const [view, setView] = useState<View | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState<'all' | Kind>('all');
  const [dialog, setDialog] = useState<{ kind: 'record'; category: Kind } | { kind: 'correct' | 'cancel'; item: Contribution } | null>(
    null,
  );
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await api<View>(`/api/contributions/members/${memberId}?page=${page}&pageSize=10&kind=${filter}`, csrf);
    if (r.ok) {
      setError(null);
      setView(r.data);
    } else setError(r.message);
  }, [memberId, csrf, page, filter]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const done = (msg: string) => {
    setDialog(null);
    setNotice(msg);
    void load();
  };

  return (
    <section aria-labelledby="contrib-titre" className="space-y-4 border-t border-line pt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id="contrib-titre" className="eyebrow">
          Finances du joueur
        </h3>
        {view?.capabilities.canCreate && (
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary" onClick={() => setDialog({ kind: 'record', category: 'CONTRIBUTION' })}>
              <Icon name="plus" className="size-4" /> {WORDS.CONTRIBUTION.add}
            </button>
            <button type="button" className="btn" onClick={() => setDialog({ kind: 'record', category: 'EXPENSE' })}>
              <Icon name="plus" className="size-4" /> {WORDS.EXPENSE.add}
            </button>
          </div>
        )}
      </div>
      {error && <ErrorBox message={error} onRetry={() => void load()} />}
      {!view && !error && <Loading label="Chargement des contributions…" />}
      {notice && (
        <p role="status" className="rounded-lg border border-ok/40 bg-ok/10 p-3 text-sm">
          {notice}
        </p>
      )}
      {view && (
        <>
          {view.summary && (
            <>
              <FinanceIndicators f={view.summary.finance} />
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <Stat label="Rang de rentabilité">
                  {view.profitRank ? `n° ${view.profitRank}` : <span className="text-dim">Non classé</span>}
                </Stat>
                <Stat label="Dernière contribution">
                  {view.summary.last ? (
                    <span className="block">
                      <Amount value={view.summary.last.amount} />
                      <span className="block text-xs font-normal text-dim">{formatDate(view.summary.last.contributedAt)}</span>
                    </span>
                  ) : (
                    <span className="text-dim">Aucune</span>
                  )}
                </Stat>
                <Stat label="Dernière dépense">
                  {view.summary.lastExpense ? (
                    <span className="block">
                      <Amount value={view.summary.lastExpense.amount} />
                      <span className="block text-xs font-normal text-dim">{formatDate(view.summary.lastExpense.contributedAt)}</span>
                    </span>
                  ) : (
                    <span className="text-dim">Aucune</span>
                  )}
                </Stat>
              </dl>
            </>
          )}
          {!view.summary && view.profitRank !== undefined && (
            <p className="text-sm">Rang de rentabilité : {view.profitRank ? `n° ${view.profitRank}` : 'non classé'}</p>
          )}
          <FinanceDisclaimer />
          {!view.inGuild && <p className="text-xs text-gold">Ce membre a quitté le serveur : son historique reste consultable.</p>}

          {view.history && (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="flex items-center gap-2 text-sm font-semibold">
                  <Icon name="history" className="size-4" /> Historique ({view.history.total.toLocaleString('fr-FR')})
                </h4>
                <div role="group" aria-label="Catégorie de transactions" className="flex flex-wrap gap-2">
                  {(
                    [
                      ['all', 'Tout'],
                      ['CONTRIBUTION', 'Argent rapporté'],
                      ['EXPENSE', 'Argent dépensé'],
                    ] as const
                  ).map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      className={`btn !px-2.5 !py-1 text-xs ${filter === k ? '!border-crimson/60 !bg-crimson/15' : ''}`}
                      aria-pressed={filter === k}
                      onClick={() => {
                        setFilter(k);
                        setPage(1);
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              {view.history.items.length === 0 ? (
                <div className="mt-2">
                  <Empty>Aucune transaction enregistrée.</Empty>
                </div>
              ) : (
                <ul className="mt-3 space-y-2">
                  {view.history.items.map((c) => (
                    <li
                      key={c.id}
                      className={`rounded-lg border p-3 text-sm ${c.status === 'CANCELLED' ? 'border-line/60 bg-panel-2/40' : 'border-line bg-panel-2'}`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className={`flex flex-wrap items-center gap-2 ${c.status === 'CANCELLED' ? 'text-dim line-through' : ''}`}>
                            <span className={`rounded-full border px-2 py-0.5 text-xs no-underline ${WORDS[c.kind].tone}`}>
                              {WORDS[c.kind].badge}
                            </span>
                            <Amount
                              value={c.amount}
                              strong
                              className={c.status === 'ACTIVE' ? (c.kind === 'EXPENSE' ? 'text-signal' : 'text-ok') : ''}
                            />
                          </p>
                          <p className="text-xs text-dim">
                            Transaction du {formatDate(c.contributedAt)} · enregistrée le {formatDate(c.recordedAt)} par {c.recordedBy}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {c.status === 'CANCELLED' && (
                            <span className="rounded-full border border-crimson/40 px-2 py-0.5 text-xs text-signal">Annulé</span>
                          )}
                          {c.revisions.length > 0 && c.status === 'ACTIVE' && (
                            <span className="rounded-full border border-gold/40 px-2 py-0.5 text-xs text-gold">
                              Corrigé (initial : {formatAmountText(c.originalAmount)})
                            </span>
                          )}
                          {view.capabilities.canCorrect && c.status === 'ACTIVE' && (
                            <>
                              <button
                                type="button"
                                className="btn !px-2.5 !py-1 text-xs"
                                onClick={() => setDialog({ kind: 'correct', item: c })}
                              >
                                <Icon name="edit" className="size-3.5" /> Corriger
                              </button>
                              <button
                                type="button"
                                className="btn btn-danger !px-2.5 !py-1 text-xs"
                                onClick={() => setDialog({ kind: 'cancel', item: c })}
                              >
                                Annuler
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                      {c.comment && <p className="mt-2 whitespace-pre-line text-sm">{c.comment}</p>}
                      {c.revisions.length > 0 && (
                        <details className="mt-2">
                          <summary className="cursor-pointer text-xs text-dim hover:text-fg">
                            Historique des modifications ({c.revisions.length})
                          </summary>
                          <RevisionList revisions={c.revisions} />
                        </details>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {view.history.pageCount > 1 && (
                <nav aria-label="Pagination de l’historique" className="mt-3 flex items-center justify-between gap-3">
                  <button type="button" className="btn" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                    <Icon name="chevronLeft" className="size-4" /> Précédent
                  </button>
                  <p className="text-sm text-dim">
                    Page {view.history.page} / {view.history.pageCount}
                  </p>
                  <button type="button" className="btn" disabled={page >= view.history.pageCount} onClick={() => setPage((p) => p + 1)}>
                    Suivant <Icon name="chevronRight" className="size-4" />
                  </button>
                </nav>
              )}
            </div>
          )}
          {!view.history && view.summary && (
            <p className="text-xs text-dim">Le détail des transactions n&apos;est pas accessible avec vos permissions.</p>
          )}
        </>
      )}

      {dialog?.kind === 'record' && (
        <RecordDialog
          kind={dialog.category}
          memberId={memberId}
          memberName={memberName}
          csrf={csrf}
          onClose={() => setDialog(null)}
          onDone={() => done(WORDS[dialog.category].done)}
        />
      )}
      {dialog && dialog.kind !== 'record' && (
        <ReviseDialog
          mode={dialog.kind}
          item={dialog.item}
          csrf={csrf}
          onClose={() => setDialog(null)}
          onDone={() =>
            done(
              dialog.kind === 'cancel'
                ? 'Transaction annulée (elle reste visible dans l’historique).'
                : 'Transaction corrigée (l’ancienne valeur est conservée).',
            )
          }
        />
      )}
    </section>
  );
}
