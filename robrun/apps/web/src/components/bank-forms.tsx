'use client';

import { useState, type FormEvent } from 'react';
import type { CategoryDto, LedgerLine } from '@robrun/core';
import { api } from '@/lib/client-api';
import { formatAmountText, toLocalInput } from '@/lib/money';
import { Icon } from './icons';
import { ErrorBox } from './ui/states';
import { Modal } from './ui/modal';

const MAX_COMMENT = 300;
const newKey = () => crypto.randomUUID();

type Fields = Record<string, string>;
const fieldsOf = (body: unknown): Fields => {
  const champs = (body as { champs?: { field: string; message: string }[] } | null)?.champs;
  return champs?.length ? Object.fromEntries(champs.map((c) => [c.field, c.message])) : {};
};

const WORDS = {
  INCOME: {
    title: 'Enregistrer une recette collective',
    intro: 'Argent entré dans la caisse du clan, indépendamment des finances individuelles des joueurs (ex. vente, butin du clan).',
    submit: 'Enregistrer la recette',
    category: 'Catégorie de recette',
  },
  EXPENSE: {
    title: 'Enregistrer une dépense collective',
    intro:
      'Argent sorti de la caisse du clan pour le collectif (armes, munitions, véhicules, base…). Pour de l’argent donné à un joueur, utilisez « Argent dépensé » sur sa fiche : il est déjà compté dans la caisse.',
    submit: 'Enregistrer la dépense',
    category: 'Catégorie de dépense',
  },
} as const;

/** Saisie d'une opération collective. La clé d'idempotence est créée à l'ouverture : un double clic ne crée JAMAIS deux opérations. */
export function EntryDialog({
  kind,
  categories,
  csrf,
  onClose,
  onDone,
}: {
  kind: 'INCOME' | 'EXPENSE';
  categories: CategoryDto[];
  csrf: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const w = WORDS[kind];
  const usable = categories.filter((c) => c.active && c.direction === (kind === 'INCOME' ? 'IN' : 'OUT'));
  const [key] = useState(newKey);
  const [categoryId, setCategoryId] = useState(usable[0]?.id ?? '');
  const [amount, setAmount] = useState('');
  const [when, setWhen] = useState(() => toLocalInput(new Date(Date.now() - 60_000)));
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Fields>({});

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    setErrors({});
    const r = await api('/api/treasury/entries', csrf, {
      method: 'POST',
      json: {
        kind,
        categoryId,
        amount: amount.trim(),
        occurredAt: new Date(when).toISOString(),
        comment: comment.trim() === '' ? null : comment.trim(),
        idempotencyKey: key,
      },
    });
    setBusy(false);
    if (r.ok) return onDone();
    setErrors(fieldsOf(r.body));
    setError(r.message);
  }

  return (
    <Modal title={w.title} labelId="op-titre" onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} className="space-y-4" noValidate>
        <p className="text-sm text-dim">
          {w.intro} L’opération est conservée dans l’historique avec votre nom ; elle ne se supprime pas, elle se corrige ou s’annule avec
          un motif.
        </p>
        <div>
          <label htmlFor="op-categorie" className="label">
            {w.category}
          </label>
          <select id="op-categorie" className="input" required value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            {usable.length === 0 && <option value="">Aucune catégorie active</option>}
            {usable.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          {errors.categoryId && <p className="hint text-crimson">{errors.categoryId}</p>}
        </div>
        <div>
          <label htmlFor="op-montant" className="label">
            Montant (nombre entier)
          </label>
          <input
            id="op-montant"
            className="input"
            inputMode="numeric"
            autoComplete="off"
            autoFocus
            required
            placeholder="ex. 250000"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            aria-invalid={errors.amount ? true : undefined}
            aria-describedby="op-montant-aide"
          />
          <p id="op-montant-aide" className={`hint ${errors.amount ? 'text-crimson' : ''}`}>
            {errors.amount ??
              (amount.trim() ? `Vous enregistrez : ${formatAmountText(amount.replace(/\s/g, ''))}` : 'Chiffres uniquement, sans décimale.')}
          </p>
        </div>
        <div>
          <label htmlFor="op-date" className="label">
            Date de l’opération
          </label>
          <input id="op-date" type="datetime-local" className="input" required value={when} onChange={(e) => setWhen(e.target.value)} />
          {errors.occurredAt && <p className="hint text-crimson">{errors.occurredAt}</p>}
        </div>
        <div>
          <label htmlFor="op-commentaire" className="label">
            Description (facultative)
          </label>
          <textarea
            id="op-commentaire"
            className="input min-h-20"
            maxLength={MAX_COMMENT}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />
          <p className={`hint ${errors.comment ? 'text-crimson' : ''}`}>
            {errors.comment ?? `${comment.length} / ${MAX_COMMENT} caractères`}
          </p>
        </div>
        {error && <ErrorBox message={error} />}
        <div className="flex flex-wrap justify-end gap-3">
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Annuler
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy || amount.trim() === '' || categoryId === ''}>
            <Icon name="check" className="size-4" /> {busy ? 'Enregistrement…' : w.submit}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Correction ou annulation d'une opération collective : motif obligatoire, original conservé. */
export function ReviseDialog({
  mode,
  line,
  categories,
  csrf,
  onClose,
  onDone,
}: {
  mode: 'correct' | 'cancel';
  line: LedgerLine;
  categories: CategoryDto[];
  csrf: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const [amount, setAmount] = useState(line.amount);
  const [when, setWhen] = useState(() => toLocalInput(new Date(line.occurredAt)));
  const [comment, setComment] = useState(line.comment ?? '');
  const [categoryId, setCategoryId] = useState(line.categoryId ?? '');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Fields>({});
  const usable = categories.filter((c) => c.direction === line.direction && (c.active || c.id === line.categoryId));

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    setErrors({});
    const base = { expectedVersion: line.version, reason: reason.trim() };
    const json =
      mode === 'cancel'
        ? base
        : {
            ...base,
            ...(amount.trim() !== line.amount ? { amount: amount.trim() } : {}),
            ...(new Date(when).toISOString() !== line.occurredAt ? { occurredAt: new Date(when).toISOString() } : {}),
            ...((comment.trim() === '' ? null : comment.trim()) !== line.comment
              ? { comment: comment.trim() === '' ? null : comment.trim() }
              : {}),
            ...(categoryId !== (line.categoryId ?? '') ? { categoryId } : {}),
          };
    const r = await api(`/api/treasury/entries/${line.refId}/${mode}`, csrf, { method: 'POST', json });
    setBusy(false);
    if (r.ok) return onDone();
    setErrors(fieldsOf(r.body));
    setError(r.message);
  }

  const title = mode === 'cancel' ? 'Annuler cette opération' : 'Corriger cette opération';
  return (
    <Modal title={title} labelId="rev-titre" onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} className="space-y-4" noValidate>
        <p className="rounded-lg border border-line bg-panel-2 p-3 text-sm">
          <strong>{line.label}</strong> — {formatAmountText(line.originalAmount)} le {new Date(line.occurredAt).toLocaleDateString('fr-FR')}
          <span className="mt-1 block text-xs text-dim">
            {mode === 'cancel'
              ? 'L’annulation est définitive : l’opération n’est plus comptée mais reste visible dans l’historique.'
              : 'Le montant d’origine est conservé dans l’historique des révisions.'}
          </span>
        </p>
        {mode === 'correct' && (
          <>
            <div>
              <label htmlFor="rev-categorie" className="label">
                Catégorie
              </label>
              <select id="rev-categorie" className="input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                {usable.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.active ? '' : ' (désactivée)'}
                  </option>
                ))}
              </select>
              {errors.categoryId && <p className="hint text-crimson">{errors.categoryId}</p>}
            </div>
            <div>
              <label htmlFor="rev-montant" className="label">
                Montant (nombre entier)
              </label>
              <input
                id="rev-montant"
                className="input"
                inputMode="numeric"
                autoComplete="off"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
              {errors.amount && <p className="hint text-crimson">{errors.amount}</p>}
            </div>
            <div>
              <label htmlFor="rev-date" className="label">
                Date de l’opération
              </label>
              <input id="rev-date" type="datetime-local" className="input" value={when} onChange={(e) => setWhen(e.target.value)} />
              {errors.occurredAt && <p className="hint text-crimson">{errors.occurredAt}</p>}
            </div>
            <div>
              <label htmlFor="rev-commentaire" className="label">
                Description
              </label>
              <textarea
                id="rev-commentaire"
                className="input min-h-16"
                maxLength={MAX_COMMENT}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
              />
            </div>
          </>
        )}
        <div>
          <label htmlFor="rev-motif" className="label">
            Motif (obligatoire)
          </label>
          <textarea
            id="rev-motif"
            className="input min-h-16"
            required
            maxLength={MAX_COMMENT}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            aria-invalid={errors.reason ? true : undefined}
          />
          <p className={`hint ${errors.reason ? 'text-crimson' : ''}`}>
            {errors.reason ?? '5 à 300 caractères : il sera conservé dans l’historique.'}
          </p>
        </div>
        {error && <ErrorBox message={error} />}
        <div className="flex flex-wrap justify-end gap-3">
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Retour
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy || reason.trim().length < 5}>
            <Icon name="check" className="size-4" />{' '}
            {busy ? 'Enregistrement…' : mode === 'cancel' ? 'Annuler l’opération' : 'Enregistrer la correction'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
