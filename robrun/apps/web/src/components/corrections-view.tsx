'use client';

import { useCallback, useEffect, useState } from 'react';
import type { CategoryDto, CorrectionAction, CorrectionHistoryPage, CorrectionPreview, CorrectionScope } from '@robrun/core';
import { api } from '@/lib/client-api';
import { formatDate } from '@/lib/format';
import { formatAmountText, toLocalInput } from '@/lib/money';
import { Amount } from './coin';
import { useFeedback } from './feedback';
import { NetAmount } from './finance-ui';
import { Icon } from './icons';
import { Empty, ErrorBox, Loading } from './ui/states';

// Libellés recopiés ici : un composant client ne peut pas importer de VALEUR de @robrun/core (accès à la base).
const CORRECTION_LABELS: Record<CorrectionAction, string> = {
  ADD: 'Ajout',
  REMOVE: 'Retrait',
  CANCEL: 'Annulation',
  CORRECT: 'Correction',
  REDO: 'Reprise',
};

interface Target {
  id: string;
  kind: string;
  label: string;
  amount: string;
  occurredAt: string;
  comment: string | null;
  status: 'ACTIVE' | 'CANCELLED';
  version: number;
  redone: boolean;
}
type Fields = Record<string, string>;
const fieldsOf = (body: unknown): Fields => {
  const champs = (body as { champs?: { field: string; message: string }[] } | null)?.champs;
  return champs?.length ? Object.fromEntries(champs.map((c) => [c.field, c.message])) : {};
};
const newKey = () => crypto.randomUUID();

const ACTIONS: { value: CorrectionAction; label: string; help: string }[] = [
  { value: 'ADD', label: 'Ajouter un montant', help: 'Crée une nouvelle écriture (rien n’est modifié).' },
  { value: 'REMOVE', label: 'Retirer un montant', help: 'Diminue une écriture existante ; l’ancien montant reste dans l’historique.' },
  { value: 'CORRECT', label: 'Corriger une écriture', help: 'Change le montant, la date ou le commentaire.' },
  { value: 'CANCEL', label: 'Annuler une écriture erronée', help: 'L’écriture n’est plus comptée mais reste visible. Définitif.' },
  { value: 'REDO', label: 'Refaire une écriture annulée', help: 'Crée une nouvelle écriture à la place d’une annulée (une seule fois).' },
];

export function CorrectionsView({ csrf, canView, canApply }: { csrf: string; canView: boolean; canApply: boolean }) {
  const [tab, setTab] = useState<'new' | 'history'>(canApply ? 'new' : 'history');
  const [refresh, setRefresh] = useState(0);
  return (
    <div className="space-y-6">
      <div role="tablist" className="flex gap-2">
        {canApply && (
          <button
            role="tab"
            aria-selected={tab === 'new'}
            className={`btn ${tab === 'new' ? 'btn-primary' : ''}`}
            onClick={() => setTab('new')}
          >
            Nouvelle correction
          </button>
        )}
        {canView && (
          <button
            role="tab"
            aria-selected={tab === 'history'}
            className={`btn ${tab === 'history' ? 'btn-primary' : ''}`}
            onClick={() => setTab('history')}
          >
            Historique
          </button>
        )}
      </div>
      {tab === 'new' && canApply && <NewCorrection csrf={csrf} onDone={() => setRefresh((n) => n + 1)} />}
      {tab === 'history' && canView && <History csrf={csrf} refresh={refresh} />}
    </div>
  );
}

function NewCorrection({ csrf, onDone }: { csrf: string; onDone: () => void }) {
  const fb = useFeedback();
  const [scope, setScope] = useState<CorrectionScope>('MEMBER');
  const [action, setAction] = useState<CorrectionAction>('ADD');
  const [search, setSearch] = useState('');
  const [found, setFound] = useState<{ discordId: string; name: string }[]>([]);
  const [member, setMember] = useState<{ discordId: string; name: string } | null>(null);
  const [targets, setTargets] = useState<Target[]>([]);
  const [targetId, setTargetId] = useState('');
  const [categories, setCategories] = useState<CategoryDto[]>([]);
  const [categoryId, setCategoryId] = useState('');
  const [entryKind, setEntryKind] = useState<'INCOME' | 'EXPENSE'>('INCOME');
  const [contributionKind, setContributionKind] = useState<'CONTRIBUTION' | 'EXPENSE'>('CONTRIBUTION');
  const [amount, setAmount] = useState('');
  const [when, setWhen] = useState(() => toLocalInput(new Date(Date.now() - 60_000)));
  const [comment, setComment] = useState('');
  const [reason, setReason] = useState('');
  const [shown, setPreview] = useState<{ sig: string; data: CorrectionPreview } | null>(null);
  const [confirmed, setConfirm] = useState<string | null>(null);
  const [key, setKey] = useState(newKey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Fields>({});

  const target = targets.find((t) => t.id === targetId) ?? null;
  const needsTarget = action !== 'ADD';
  const create = action === 'ADD' || action === 'REDO';

  useEffect(() => {
    if (scope !== 'BANK') return;
    void api<{ categories: CategoryDto[] }>('/api/treasury/categories', csrf).then((r) => {
      if (r.ok) setCategories(r.data.categories);
    });
  }, [scope, csrf]);

  useEffect(() => {
    if (search.trim().length < 2 || member) return;
    const t = setTimeout(() => {
      void api<{ members: { discordId: string; name: string }[] }>(
        `/api/corrections/members?q=${encodeURIComponent(search.trim())}`,
        csrf,
      ).then((r) => {
        if (r.ok) setFound(r.data.members);
      });
    }, 250);
    return () => clearTimeout(t);
  }, [search, member, csrf]);

  const loadTargets = useCallback(async () => {
    if (!needsTarget) return setTargets([]);
    if (scope === 'MEMBER' && !member) return setTargets([]);
    const qs = scope === 'BANK' ? 'scope=BANK' : `scope=MEMBER&member=${member!.discordId}`;
    const r = await api<{ targets: Target[] }>(`/api/corrections/targets?${qs}`, csrf);
    if (r.ok) setTargets(r.data.targets);
    else setError(r.message);
  }, [needsTarget, scope, member, csrf]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadTargets();
    setTargetId('');
  }, [loadTargets]);

  const eligible = targets.filter((t) => (action === 'REDO' ? t.status === 'CANCELLED' && !t.redone : t.status === 'ACTIVE'));

  const body = () => ({
    scope,
    action,
    memberDiscordId: scope === 'MEMBER' && action === 'ADD' ? member?.discordId : undefined,
    targetId: needsTarget ? targetId || undefined : undefined,
    expectedVersion: needsTarget ? target?.version : undefined,
    amount: action === 'CANCEL' ? undefined : amount.replace(/\s/g, '') || undefined,
    occurredAt: create || action === 'CORRECT' ? new Date(when).toISOString() : undefined,
    comment: create || action === 'CORRECT' ? comment.trim() || null : undefined,
    categoryId: scope === 'BANK' && (action === 'ADD' || action === 'REDO' || action === 'CORRECT') ? categoryId || undefined : undefined,
    entryKind: scope === 'BANK' && action === 'ADD' ? entryKind : undefined,
    contributionKind: scope === 'MEMBER' && action === 'ADD' ? contributionKind : undefined,
    reason: reason.trim(),
  });

  const curSig = JSON.stringify(body());
  const preview = shown?.sig === curSig ? shown.data : null;
  const confirm = confirmed === curSig;

  async function run(kind: 'preview' | 'apply') {
    if (busy) return;
    setBusy(true);
    setError(null);
    setErrors({});
    const r =
      kind === 'preview'
        ? await api<{ preview: CorrectionPreview }>('/api/corrections/preview', csrf, { method: 'POST', json: body() })
        : await api('/api/corrections', csrf, { method: 'POST', json: { ...body(), idempotencyKey: key, confirm: true } });
    setBusy(false);
    if (!r.ok) {
      setErrors(fieldsOf(r.body));
      setError(r.message);
      return;
    }
    if (kind === 'preview') setPreview({ sig: curSig, data: (r.data as { preview: CorrectionPreview }).preview });
    else {
      fb.success('Correction enregistrée.');
      setKey(newKey());
      setPreview(null);
      setConfirm(null);
      setAmount('');
      setComment('');
      setReason('');
      setTargetId('');
      void loadTargets();
      onDone();
    }
  }

  const amountLabel =
    action === 'REMOVE' ? 'Montant à retirer' : action === 'CORRECT' ? 'Nouveau montant (laisser vide pour ne pas le changer)' : 'Montant';
  const ready =
    reason.trim().length >= 5 &&
    (scope === 'BANK' || member !== null || needsTarget) &&
    (!needsTarget || targetId) &&
    (action === 'CANCEL' || action === 'CORRECT' || amount.trim() !== '') &&
    (scope === 'MEMBER' || !(action === 'ADD' || action === 'REDO') || categoryId);

  return (
    <section className="card space-y-4 p-4" aria-labelledby="corr-new">
      <h2 id="corr-new" className="eyebrow">
        Nouvelle correction
      </h2>
      <p className="text-sm text-dim">
        Rien n’est jamais supprimé ni écrasé en silence : chaque correction garde l’ancien montant, le motif, l’auteur et la date. Une
        correction porte sur <strong className="text-fg">une seule</strong> comptabilité à la fois.
      </p>
      <fieldset className="flex flex-wrap gap-4">
        <legend className="label">Où corriger ?</legend>
        {(['MEMBER', 'BANK'] as const).map((s) => (
          <label key={s} className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="scope"
              checked={scope === s}
              onChange={() => {
                setScope(s);
                setMember(null);
              }}
            />
            {s === 'MEMBER' ? 'Comptabilité d’un joueur' : 'Banque du clan'}
          </label>
        ))}
      </fieldset>
      <div>
        <label htmlFor="corr-action" className="label">
          Que faire ?
        </label>
        <select id="corr-action" className="input" value={action} onChange={(e) => setAction(e.target.value as CorrectionAction)}>
          {ACTIONS.map((a) => (
            <option key={a.value} value={a.value}>
              {a.label}
            </option>
          ))}
        </select>
        <p className="hint">{ACTIONS.find((a) => a.value === action)?.help}</p>
      </div>

      {scope === 'MEMBER' && (
        <div>
          <label htmlFor="corr-member" className="label">
            Joueur concerné
          </label>
          {member ? (
            <p className="flex items-center gap-2 text-sm">
              <strong>{member.name}</strong>
              <button
                type="button"
                className="btn !py-1"
                onClick={() => {
                  setMember(null);
                  setSearch('');
                  setFound([]);
                }}
              >
                Changer
              </button>
            </p>
          ) : (
            <>
              <input
                id="corr-member"
                className="input"
                autoComplete="off"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Taper au moins 2 lettres"
              />
              {found.length > 0 && (
                <ul className="mt-1 space-y-1">
                  {found.map((m) => (
                    <li key={m.discordId}>
                      <button
                        type="button"
                        className="btn w-full !justify-start !py-1.5"
                        onClick={() => {
                          setMember(m);
                          setFound([]);
                        }}
                      >
                        {m.name}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      )}

      {needsTarget && (scope === 'BANK' || member) && (
        <div>
          <label htmlFor="corr-target" className="label">
            {action === 'REDO' ? 'Écriture annulée à refaire' : 'Écriture concernée'}
          </label>
          <select id="corr-target" className="input" value={targetId} onChange={(e) => setTargetId(e.target.value)}>
            <option value="">Choisir…</option>
            {eligible.map((t) => (
              <option key={t.id} value={t.id}>
                {formatDate(t.occurredAt)} — {t.label} — {formatAmountText(t.amount)}
                {t.comment ? ` — ${t.comment.slice(0, 30)}` : ''}
              </option>
            ))}
          </select>
          {eligible.length === 0 && <p className="hint">Aucune écriture éligible pour cette action.</p>}
        </div>
      )}

      {scope === 'MEMBER' && action === 'ADD' && (
        <div>
          <label htmlFor="corr-ckind" className="label">
            Type d’écriture
          </label>
          <select
            id="corr-ckind"
            className="input"
            value={contributionKind}
            onChange={(e) => setContributionKind(e.target.value as 'CONTRIBUTION' | 'EXPENSE')}
          >
            <option value="CONTRIBUTION">Argent rapporté au clan</option>
            <option value="EXPENSE">Argent dépensé pour le joueur</option>
          </select>
        </div>
      )}
      {scope === 'BANK' && action === 'ADD' && (
        <div>
          <label htmlFor="corr-ekind" className="label">
            Sens
          </label>
          <select
            id="corr-ekind"
            className="input"
            value={entryKind}
            onChange={(e) => setEntryKind(e.target.value as 'INCOME' | 'EXPENSE')}
          >
            <option value="INCOME">Recette (entrée)</option>
            <option value="EXPENSE">Dépense (sortie)</option>
          </select>
        </div>
      )}
      {scope === 'BANK' && (action === 'ADD' || action === 'REDO') && (
        <div>
          <label htmlFor="corr-cat" className="label">
            Catégorie
          </label>
          <select id="corr-cat" className="input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">Choisir…</option>
            {categories
              .filter((c) => c.active && (action === 'REDO' || c.direction === (entryKind === 'INCOME' ? 'IN' : 'OUT')))
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </select>
          {errors.categoryId && <p className="hint text-signal">{errors.categoryId}</p>}
        </div>
      )}

      {action !== 'CANCEL' && (
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="corr-amount" className="label">
              {amountLabel}
            </label>
            <input
              id="corr-amount"
              className="input"
              inputMode="numeric"
              autoComplete="off"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
            <p className={`hint ${errors.amount ? 'text-signal' : ''}`}>
              {errors.amount ?? (amount.trim() ? formatAmountText(amount.replace(/\s/g, '')) : 'Nombre entier.')}
            </p>
          </div>
          {(create || action === 'CORRECT') && (
            <div>
              <label htmlFor="corr-date" className="label">
                Date de l’opération
              </label>
              <input id="corr-date" type="datetime-local" className="input" value={when} onChange={(e) => setWhen(e.target.value)} />
              {errors.occurredAt && <p className="hint text-signal">{errors.occurredAt}</p>}
            </div>
          )}
        </div>
      )}
      {(create || action === 'CORRECT') && (
        <div>
          <label htmlFor="corr-comment" className="label">
            Commentaire (facultatif)
          </label>
          <input id="corr-comment" className="input" maxLength={300} value={comment} onChange={(e) => setComment(e.target.value)} />
        </div>
      )}
      <div>
        <label htmlFor="corr-reason" className="label">
          Motif obligatoire
        </label>
        <textarea id="corr-reason" className="input min-h-16" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
        <p className={`hint ${errors.reason ? 'text-signal' : ''}`}>
          {errors.reason ?? 'Pourquoi cette correction ? 5 à 300 caractères, conservé dans l’historique.'}
        </p>
      </div>

      {error && <ErrorBox message={error} />}
      <div className="flex justify-end">
        <button type="button" className="btn" disabled={busy || !ready} onClick={() => void run('preview')}>
          <Icon name="info" className="size-4" /> {busy && !preview ? 'Calcul…' : 'Voir l’aperçu'}
        </button>
      </div>

      {preview && (
        <div className="space-y-3 rounded-lg border border-gold/40 bg-gold/5 p-4" aria-live="polite">
          <p className="font-semibold">{preview.summary}</p>
          {preview.memberFigures && (
            <p className="text-sm">
              {preview.member?.name} — rapporté : <Amount value={preview.memberFigures.earnedBefore} /> →{' '}
              <Amount value={preview.memberFigures.earnedAfter} />, dépensé : <Amount value={preview.memberFigures.spentBefore} /> →{' '}
              <Amount value={preview.memberFigures.spentAfter} />
            </p>
          )}
          {preview.bank && (
            <p className="text-sm">
              Solde de la banque : <Amount value={preview.bank.balanceBefore} /> → <Amount value={preview.bank.balanceAfter} /> (
              <NetAmount value={String(BigInt(preview.bank.balanceAfter) - BigInt(preview.bank.balanceBefore))} strong={false} />)
            </p>
          )}
          {preview.warnings.map((w) => (
            <p key={w} className="text-sm text-dim">
              <Icon name="alert" className="mr-1 inline size-4 text-gold" />
              {w}
            </p>
          ))}
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={confirm} onChange={(e) => setConfirm(e.target.checked ? curSig : null)} />
            <span>Je confirme cette correction, son motif et son effet ci-dessus.</span>
          </label>
          <div className="flex justify-end">
            <button type="button" className="btn btn-primary" disabled={busy || !confirm} onClick={() => void run('apply')}>
              <Icon name="check" className="size-4" /> {busy ? 'Enregistrement…' : 'Appliquer la correction'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function History({ csrf, refresh }: { csrf: string; refresh: number }) {
  const [scope, setScope] = useState<'' | CorrectionScope>('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<CorrectionHistoryPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    const r = await api<CorrectionHistoryPage>(`/api/corrections?page=${page}${scope ? `&scope=${scope}` : ''}`, csrf);
    if (r.ok) {
      setError(null);
      setData(r.data);
    } else setError(r.message);
  }, [csrf, page, scope]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load, refresh]);
  if (error) return <ErrorBox message={error} onRetry={() => void load()} />;
  if (!data) return <Loading />;
  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
  return (
    <section className="space-y-3" aria-labelledby="corr-hist">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="corr-hist" className="eyebrow">
          Historique de la session
        </h2>
        <select
          aria-label="Filtrer"
          className="input !w-auto"
          value={scope}
          onChange={(e) => {
            setScope(e.target.value as '' | CorrectionScope);
            setPage(1);
          }}
        >
          <option value="">Tout</option>
          <option value="MEMBER">Comptabilité des joueurs</option>
          <option value="BANK">Banque du clan</option>
        </select>
      </div>
      {data.items.length === 0 ? (
        <Empty>Aucune correction dans cette session.</Empty>
      ) : (
        <ul className="space-y-2">
          {data.items.map((i) => (
            <li key={i.id} className="card p-3 text-sm">
              <p className="flex flex-wrap items-center gap-2">
                <strong>{CORRECTION_LABELS[i.action]}</strong>
                <span className="rounded-full border border-line px-2 py-0.5 text-xs text-dim">
                  {i.scope === 'MEMBER' ? 'Joueur' : 'Banque'}
                </span>
                {i.member && <span>{i.member.name}</span>}
                <span className="ml-auto text-xs text-dim">{formatDate(i.at)}</span>
              </p>
              <p className="mt-1">
                {i.previousAmount ? <Amount value={i.previousAmount} /> : <span className="text-dim">—</span>} →{' '}
                {i.newAmount ? <Amount value={i.newAmount} /> : <span className="text-dim">annulée</span>}
              </p>
              <p className="text-dim">
                Motif : {i.reason} · par {i.by}
              </p>
            </li>
          ))}
        </ul>
      )}
      {pages > 1 && (
        <div className="flex items-center justify-center gap-3 text-sm">
          <button className="btn !py-1" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Précédent
          </button>
          <span>
            Page {page} / {pages}
          </span>
          <button className="btn !py-1" disabled={page >= pages} onClick={() => setPage(page + 1)}>
            Suivant
          </button>
        </div>
      )}
    </section>
  );
}
