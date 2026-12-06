'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { CategoryDto, InitializationDto, ReconciliationDto, ReconciliationPreview } from '@robrun/core';
import { api } from '@/lib/client-api';
import { formatDate } from '@/lib/format';
import { formatAmountText, toLocalInput } from '@/lib/money';
import { Amount } from './coin';
import { useFeedback } from './feedback';
import { NetAmount } from './finance-ui';
import { Icon } from './icons';
import { ErrorBox, Loading } from './ui/states';

const newKey = () => crypto.randomUUID();
type Fields = Record<string, string>;
const fieldsOf = (body: unknown): Fields => {
  const champs = (body as { champs?: { field: string; message: string }[] } | null)?.champs;
  return champs?.length ? Object.fromEntries(champs.map((c) => [c.field, c.message])) : {};
};

interface InitData {
  initializations: InitializationDto[];
  current: InitializationDto | null;
  reconciliations: ReconciliationDto[];
}

/** Autorité de la caisse (treasury.reconcile) : initialisation, rapprochement avec le jeu, catégories. */
export function BankAdmin({ csrf, initialized, onChanged }: { csrf: string; initialized: boolean; onChanged: () => void }) {
  const [data, setData] = useState<InitData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    const r = await api<InitData>('/api/treasury/initialization', csrf);
    if (r.ok) {
      setError(null);
      setData(r.data);
    } else setError(r.message);
  }, [csrf]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);
  const changed = () => {
    void load();
    onChanged();
  };

  return (
    <section aria-labelledby="bank-admin" className="space-y-4">
      <h2 id="bank-admin" className="eyebrow">
        Autorité de la caisse (fondateur)
      </h2>
      {error && <ErrorBox message={error} onRetry={() => void load()} />}
      {!data && !error && <Loading label="Chargement…" />}
      {data && (
        <>
          <InitPanel csrf={csrf} data={data} initialized={initialized} onChanged={changed} />
          {initialized && <ReconcilePanel csrf={csrf} history={data.reconciliations} onChanged={changed} />}
          <CategoriesPanel csrf={csrf} onChanged={onChanged} />
        </>
      )}
    </section>
  );
}

// ------------------------------------------------------------------------------------------------- initialisation

function InitPanel({ csrf, data, initialized, onChanged }: { csrf: string; data: InitData; initialized: boolean; onChanged: () => void }) {
  const fb = useFeedback();
  const [key, setKey] = useState(newKey);
  const [amount, setAmount] = useState('');
  const [when, setWhen] = useState(() => toLocalInput(new Date(Date.now() - 60_000)));
  const [note, setNote] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Fields>({});

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    setErrors({});
    const r = await api('/api/treasury/initialization', csrf, {
      method: 'POST',
      json: { confirm, amount: amount.trim(), effectiveAt: new Date(when).toISOString(), note: note.trim(), idempotencyKey: key },
    });
    setBusy(false);
    if (!r.ok) {
      setErrors(fieldsOf(r.body));
      setError(r.message);
      return;
    }
    fb.success(initialized ? 'Caisse réinitialisée.' : 'Caisse initialisée.');
    setKey(newKey());
    setAmount('');
    setNote('');
    setConfirm(false);
    onChanged();
  }

  return (
    <details className="card p-4" open={!initialized}>
      <summary className="cursor-pointer select-none font-semibold">
        {initialized ? 'Réinitialiser la caisse (montant de départ)' : 'Initialiser la caisse'}
      </summary>
      <div className="mt-4 space-y-4">
        <p className="text-sm text-dim">
          Indiquez le montant <strong className="text-fg">réellement disponible en jeu</strong> à une date précise : c’est vous qui le lisez
          dans le jeu, le site ne peut pas le connaître. Les contributions et opérations datées <strong className="text-fg">avant</strong>{' '}
          cette date ne sont jamais comptées (ce montant les contient déjà). Les initialisations précédentes sont conservées.
        </p>
        {initialized && data.current && (
          <p className="rounded-lg border border-gold/40 bg-gold/5 p-3 text-sm">
            <Icon name="alert" className="mr-1 inline size-4 text-gold" />
            Initialisation actuelle : <Amount value={data.current.amount} strong /> au {formatDate(data.current.effectiveAt)}. Une nouvelle
            initialisation <strong>remplace</strong> ce point de départ pour le calcul du solde (l’ancienne reste dans l’historique et
            l’audit). Pour corriger un simple écart, préférez le rapprochement ci-dessous.
          </p>
        )}
        <form onSubmit={(e) => void submit(e)} className="space-y-4" noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="init-montant" className="label">
                Montant disponible en jeu
              </label>
              <input
                id="init-montant"
                className="input"
                inputMode="numeric"
                autoComplete="off"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
              <p className={`hint ${errors.amount ? 'text-crimson' : ''}`}>
                {errors.amount ??
                  (amount.trim()
                    ? `Vous déclarez : ${formatAmountText(amount.replace(/\s/g, ''))}`
                    : 'Nombre entier (0 si la caisse est vide).')}
              </p>
            </div>
            <div>
              <label htmlFor="init-date" className="label">
                À la date du
              </label>
              <input
                id="init-date"
                type="datetime-local"
                className="input"
                required
                value={when}
                onChange={(e) => setWhen(e.target.value)}
              />
              {errors.effectiveAt && <p className="hint text-crimson">{errors.effectiveAt}</p>}
            </div>
          </div>
          <div>
            <label htmlFor="init-note" className="label">
              Note obligatoire (d’où vient ce montant ?)
            </label>
            <textarea
              id="init-note"
              className="input min-h-16"
              maxLength={300}
              required
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <p className={`hint ${errors.note ? 'text-crimson' : ''}`}>
              {errors.note ?? 'Ex. « Inventaire du coffre du clan en jeu, relevé par le fondateur ». 5 à 300 caractères.'}
            </p>
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} />
            <span>
              Je confirme que ce montant est celui réellement disponible en jeu à cette date et que les opérations antérieures ne doivent
              pas être comptées.
            </span>
          </label>
          {error && <ErrorBox message={error} />}
          <div className="flex justify-end">
            <button type="submit" className="btn btn-primary" disabled={busy || !confirm || amount.trim() === '' || note.trim().length < 5}>
              <Icon name="check" className="size-4" />{' '}
              {busy ? 'Enregistrement…' : initialized ? 'Réinitialiser la caisse' : 'Initialiser la caisse'}
            </button>
          </div>
        </form>
        {data.initializations.length > 0 && (
          <div>
            <h3 className="text-sm font-semibold">Historique des initialisations</h3>
            <ul className="mt-2 space-y-1 text-sm">
              {data.initializations.map((i, idx) => (
                <li key={i.id} className="rounded-lg border border-line bg-panel-2 px-3 py-2">
                  <Amount value={i.amount} strong /> au {formatDate(i.effectiveAt)} — par {i.recordedBy}, le {formatDate(i.recordedAt)}
                  {idx === 0 && <span className="ml-2 rounded-full border border-ok/40 px-2 py-0.5 text-xs text-ok">en vigueur</span>}
                  <span className="block text-xs text-dim">{i.note}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </details>
  );
}

// -------------------------------------------------------------------------------------------------- rapprochement

const GAP_TEXT = {
  equal: 'Aucun écart : le solde calculé correspond au montant déclaré.',
  game_higher: 'Il y a plus d’argent en jeu que n’en prévoit le site (opérations non saisies ?).',
  site_higher: 'Il y a moins d’argent en jeu que n’en prévoit le site (dépenses non saisies ?).',
} as const;

function ReconcilePanel({ csrf, history, onChanged }: { csrf: string; history: ReconciliationDto[]; onChanged: () => void }) {
  const fb = useFeedback();
  const [key, setKey] = useState(newKey);
  const [declared, setDeclared] = useState('');
  const [preview, setPreview] = useState<ReconciliationPreview | null>(null);
  const [regularize, setRegularize] = useState(false);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Fields>({});

  function reset() {
    setPreview(null);
    setRegularize(false);
    setReason('');
    setNote('');
    setConfirm(false);
    setErrors({});
  }

  async function compare(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    reset();
    const r = await api<{ preview: ReconciliationPreview }>('/api/treasury/reconcile', csrf, {
      method: 'POST',
      json: { declaredAmount: declared.trim(), dryRun: true },
    });
    setBusy(false);
    if (r.ok) setPreview(r.data.preview);
    else {
      setErrors(fieldsOf(r.body));
      setError(r.message);
    }
  }

  async function save() {
    if (!preview || busy) return;
    setBusy(true);
    setError(null);
    setErrors({});
    const r = await api('/api/treasury/reconcile', csrf, {
      method: 'POST',
      json: {
        declaredAmount: preview.declared,
        expectedComputed: preview.computed,
        regularize,
        reason: regularize ? reason.trim() : null,
        note: note.trim() === '' ? null : note.trim(),
        confirm,
        idempotencyKey: key,
      },
    });
    setBusy(false);
    if (!r.ok) {
      setErrors(fieldsOf(r.body));
      setError(r.message);
      if (r.code === 'solde_modifie') setPreview(null);
      return;
    }
    fb.success(regularize ? 'Régularisation enregistrée (opération distincte).' : 'Constat enregistré.');
    setKey(newKey());
    setDeclared('');
    reset();
    onChanged();
  }

  const gap = preview ? BigInt(preview.gap) : 0n;
  return (
    <details className="card p-4">
      <summary className="cursor-pointer select-none font-semibold">Rapprochement de la caisse avec le jeu</summary>
      <div className="mt-4 space-y-4">
        <p className="text-sm text-dim">
          Comparez le solde calculé par le site avec l’argent <strong className="text-fg">réellement disponible en jeu</strong>, que vous
          lisez vous-même. La comparaison n’écrit rien. Un écart n’est jamais corrigé en silence : vous pouvez l’enregistrer tel quel, ou le
          régulariser par une
          <strong className="text-fg"> opération distincte</strong> avec un motif obligatoire ; l’historique n’est jamais modifié.
        </p>
        <form onSubmit={(e) => void compare(e)} className="flex flex-wrap items-end gap-3" noValidate>
          <div className="min-w-48 flex-1">
            <label htmlFor="rec-montant" className="label">
              Montant disponible en jeu maintenant
            </label>
            <input
              id="rec-montant"
              className="input"
              inputMode="numeric"
              autoComplete="off"
              required
              value={declared}
              onChange={(e) => setDeclared(e.target.value)}
            />
            {errors.declaredAmount && <p className="hint text-crimson">{errors.declaredAmount}</p>}
          </div>
          <button type="submit" className="btn" disabled={busy || declared.trim() === ''}>
            Comparer
          </button>
        </form>
        {error && <ErrorBox message={error} />}
        {preview && (
          <div className="space-y-4 rounded-lg border border-line bg-panel-2 p-4" aria-live="polite">
            <dl className="grid gap-3 sm:grid-cols-3">
              <div>
                <dt className="text-xs text-dim">Solde calculé par le site</dt>
                <dd className="font-bold">
                  <NetAmount value={preview.computed} />
                </dd>
              </div>
              <div>
                <dt className="text-xs text-dim">Montant déclaré en jeu</dt>
                <dd className="font-bold">
                  <Amount value={preview.declared} strong />
                </dd>
              </div>
              <div>
                <dt className="text-xs text-dim">Écart (jeu − site)</dt>
                <dd className="font-bold">
                  <NetAmount value={preview.gap} />
                </dd>
              </div>
            </dl>
            <p className="text-sm">{GAP_TEXT[preview.direction]}</p>
            <div>
              <label htmlFor="rec-note" className="label">
                Note (facultative)
              </label>
              <input id="rec-note" className="input" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
            {gap !== 0n && (
              <fieldset className="space-y-3">
                <legend className="text-sm font-semibold">Que faire de cet écart ?</legend>
                <label className="flex items-start gap-2 text-sm">
                  <input type="radio" name="rec-mode" className="mt-1" checked={!regularize} onChange={() => setRegularize(false)} />
                  <span>Seulement l’enregistrer (le solde calculé ne change pas, l’écart reste documenté).</span>
                </label>
                <label className="flex items-start gap-2 text-sm">
                  <input type="radio" name="rec-mode" className="mt-1" checked={regularize} onChange={() => setRegularize(true)} />
                  <span>
                    Le régulariser : une opération <strong>{gap > 0n ? 'd’entrée' : 'de sortie'}</strong> de{' '}
                    {formatAmountText((gap < 0n ? -gap : gap).toString())} est ajoutée à l’historique, pour que le solde calculé égale le
                    montant déclaré.
                  </span>
                </label>
                {regularize && (
                  <div>
                    <label htmlFor="rec-motif" className="label">
                      Motif de la régularisation (obligatoire)
                    </label>
                    <textarea
                      id="rec-motif"
                      className="input min-h-16"
                      maxLength={300}
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                    />
                    <p className={`hint ${errors.reason ? 'text-crimson' : ''}`}>
                      {errors.reason ?? '5 à 300 caractères. Une régularisation est immuable.'}
                    </p>
                  </div>
                )}
              </fieldset>
            )}
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} />
              <span>Je confirme avoir lu ce montant dans le jeu et vouloir enregistrer ce constat.</span>
            </label>
            <div className="flex flex-wrap justify-end gap-3">
              <button type="button" className="btn" onClick={reset}>
                Annuler
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy || !confirm || (regularize && reason.trim().length < 5)}
                onClick={() => void save()}
              >
                <Icon name="check" className="size-4" />{' '}
                {busy ? 'Enregistrement…' : regularize ? 'Enregistrer et régulariser' : 'Enregistrer le constat'}
              </button>
            </div>
          </div>
        )}
        {history.length > 0 && (
          <div>
            <h3 className="text-sm font-semibold">Constats précédents</h3>
            <ul className="mt-2 space-y-1 text-sm">
              {history.map((h) => (
                <li key={h.id} className="rounded-lg border border-line bg-panel-2 px-3 py-2">
                  {formatDate(h.recordedAt)} — {h.recordedBy} : calculé <Amount value={h.computedAmount} />, déclaré{' '}
                  <Amount value={h.declaredAmount} />, écart <NetAmount value={h.gapAmount} strong={false} />
                  {h.regularized ? (
                    <span className="ml-2 rounded-full border border-gold/40 px-2 py-0.5 text-xs text-gold">régularisé</span>
                  ) : h.direction !== 'equal' ? (
                    <span className="ml-2 rounded-full border border-line px-2 py-0.5 text-xs text-dim">écart documenté</span>
                  ) : null}
                  {h.reason && <span className="block text-xs text-dim">Motif : {h.reason}</span>}
                  {h.note && <span className="block text-xs text-dim">Note : {h.note}</span>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </details>
  );
}

// ----------------------------------------------------------------------------------------------------- catégories

function CategoriesPanel({ csrf, onChanged }: { csrf: string; onChanged: () => void }) {
  const fb = useFeedback();
  const [cats, setCats] = useState<CategoryDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [direction, setDirection] = useState<'IN' | 'OUT'>('OUT');
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await api<{ categories: CategoryDto[] }>('/api/treasury/categories?all=1', csrf);
    if (r.ok) setCats(r.data.categories);
    else setError(r.message);
  }, [csrf]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function run(p: Promise<{ ok: boolean; message?: string }>, done: string) {
    setBusy(true);
    const r = await p;
    setBusy(false);
    if (r.ok) {
      fb.success(done);
      setError(null);
      await load();
      onChanged();
    } else setError(r.message ?? 'Erreur.');
  }

  const add = (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    void run(
      api('/api/treasury/categories', csrf, { method: 'POST', json: { name, direction } }).then((r) => {
        if (r.ok) setName('');
        return r;
      }),
      'Catégorie créée.',
    );
  };
  const patch = (id: string, json: { name?: string; active?: boolean }, done: string) =>
    run(
      api(`/api/treasury/categories/${id}`, csrf, { method: 'PATCH', json }).then((r) => {
        if (r.ok) setEditing(null);
        return r;
      }),
      done,
    );

  const section = (dir: 'IN' | 'OUT', title: string) => (
    <div>
      <h4 className="text-xs font-semibold uppercase tracking-wide text-dim">{title}</h4>
      <ul className="mt-2 space-y-1">
        {(cats ?? [])
          .filter((c) => c.direction === dir)
          .map((c) => (
            <li
              key={c.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-panel-2 px-3 py-2 text-sm"
            >
              {editing?.id === c.id ? (
                <form
                  className="flex flex-1 flex-wrap items-center gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void patch(c.id, { name: editing.name }, 'Catégorie renommée.');
                  }}
                >
                  <label className="sr-only" htmlFor={`cat-${c.id}`}>
                    Nouveau nom
                  </label>
                  <input
                    id={`cat-${c.id}`}
                    className="input !py-1"
                    maxLength={40}
                    value={editing.name}
                    onChange={(e) => setEditing({ id: c.id, name: e.target.value })}
                  />
                  <button type="submit" className="btn !py-1" disabled={busy}>
                    Enregistrer
                  </button>
                  <button type="button" className="btn !py-1" onClick={() => setEditing(null)}>
                    Annuler
                  </button>
                </form>
              ) : (
                <>
                  <span className={c.active ? '' : 'text-dim line-through'}>
                    {c.name}
                    {!c.active && <span className="ml-2 text-xs no-underline">(désactivée)</span>}
                  </span>
                  <span className="flex gap-2">
                    <button type="button" className="btn !py-1" onClick={() => setEditing({ id: c.id, name: c.name })}>
                      Renommer
                    </button>
                    <button
                      type="button"
                      className="btn !py-1"
                      disabled={busy}
                      onClick={() => void patch(c.id, { active: !c.active }, c.active ? 'Catégorie désactivée.' : 'Catégorie réactivée.')}
                    >
                      {c.active ? 'Désactiver' : 'Réactiver'}
                    </button>
                  </span>
                </>
              )}
            </li>
          ))}
      </ul>
    </div>
  );

  return (
    <details className="card p-4">
      <summary className="cursor-pointer select-none font-semibold">Catégories d’opérations</summary>
      <div className="mt-4 space-y-4">
        <p className="text-sm text-dim">
          Les catégories sont personnalisables. Une catégorie n’est jamais supprimée : désactivez-la pour ne plus la proposer (les
          opérations passées la conservent).
        </p>
        {error && <ErrorBox message={error} />}
        {!cats && !error && <Loading label="Chargement des catégories…" />}
        {cats && (
          <div className="grid gap-4 sm:grid-cols-2">
            {section('OUT', 'Dépenses')}
            {section('IN', 'Recettes')}
          </div>
        )}
        <form onSubmit={add} className="flex flex-wrap items-end gap-3" noValidate>
          <div className="min-w-48 flex-1">
            <label htmlFor="cat-nom" className="label">
              Nouvelle catégorie
            </label>
            <input id="cat-nom" className="input" maxLength={40} required value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <label htmlFor="cat-sens" className="label">
              Sens
            </label>
            <select id="cat-sens" className="input" value={direction} onChange={(e) => setDirection(e.target.value as 'IN' | 'OUT')}>
              <option value="OUT">Dépense</option>
              <option value="IN">Recette</option>
            </select>
          </div>
          <button type="submit" className="btn" disabled={busy || name.trim().length < 2}>
            Ajouter
          </button>
        </form>
      </div>
    </details>
  );
}
