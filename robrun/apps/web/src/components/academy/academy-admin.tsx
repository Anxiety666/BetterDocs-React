'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/client-api';
import { useFeedback } from '../feedback';
import { Empty, ErrorBox, Loading } from '../ui/states';

interface Quiz {
  q: string;
  choices: string[];
  answer: number;
  explain: string;
}
interface Mod {
  slug: string;
  trackId: string;
  position: number;
  title: string;
  summary: string;
  objectives: string[];
  body: string;
  tips: string[];
  checklist: string[];
  quiz: Quiz[];
  readingSlugs: string[];
  minutes: number;
  status: string;
  origin: string;
  version: number;
}
interface Contribution {
  id: string;
  kind: string;
  targetSlug: string | null;
  text: string;
  createdAt: string;
}
interface Payload {
  modules: Mod[];
  pending: Contribution[];
  canManage: boolean;
}
const TRACKS = [
  ['recrue', 'Recrue'],
  ['combattant', 'Combattant'],
  ['veteran', 'Vétéran'],
  ['expert', 'Expert'],
  ['commandement', 'Commandement'],
] as const;
const STATUS: Record<string, string> = { DRAFT: 'Brouillon', PUBLISHED: 'Publié', ARCHIVED: 'Archivé' };
const KIND: Record<string, string> = { TIP: 'Astuce', CORRECTION: 'Correction', QUESTION: 'Question' };
const lines = (s: string) =>
  s
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean);

const blank: Mod = {
  slug: '',
  trackId: 'recrue',
  position: 50,
  title: '',
  summary: '',
  objectives: [],
  body: '',
  tips: [],
  checklist: [],
  quiz: [],
  readingSlugs: [],
  minutes: 5,
  status: 'DRAFT',
  origin: 'STAFF',
  version: 0,
};

export function AcademyAdmin({ csrfToken }: { csrfToken: string }) {
  const fb = useFeedback();
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [edit, setEdit] = useState<Mod | null>(null);
  const [busy, setBusy] = useState(false);

  const apply = useCallback((r: Awaited<ReturnType<typeof fetchData>>) => {
    if (r.ok) {
      setData(r.data);
      setError(null);
    } else setError(r.message);
  }, []);
  const fetchData = (csrf: string) => api<Payload>('/api/admin/academy', csrf);
  const load = async () => apply(await fetchData(csrfToken));
  useEffect(() => {
    void fetchData(csrfToken).then(apply);
  }, [csrfToken, apply]);

  async function save(m: Mod) {
    setBusy(true);
    const { origin: _o, version, ...module } = m;
    void _o;
    const r = await api('/api/admin/academy', csrfToken, {
      method: 'PUT',
      json: { expectedVersion: version === 0 ? null : version, module },
    });
    setBusy(false);
    if (r.ok) {
      fb.success('Module enregistré.');
      setEdit(null);
      await load();
    } else fb.error(r.message);
  }
  async function review(id: string, decision: 'ACCEPTED' | 'REJECTED') {
    const r = await api(`/api/admin/academy/contributions/${id}`, csrfToken, { method: 'POST', json: { decision } });
    if (r.ok) fb.success(decision === 'ACCEPTED' ? 'Proposition acceptée (rien n’est publié automatiquement).' : 'Proposition refusée.');
    else fb.error(r.message);
    await load();
  }

  if (error) return <ErrorBox message={error} onRetry={() => void load()} />;
  if (!data) return <Loading />;

  if (edit)
    return (
      <ModuleForm
        key={edit.slug || 'new'}
        initial={edit}
        canManage={data.canManage}
        busy={busy}
        onCancel={() => setEdit(null)}
        onSave={(m) => void save(m)}
      />
    );

  return (
    <div className="space-y-8">
      <p className="card border-ok/40 p-4 text-sm" role="note">
        {data.canManage
          ? 'Vous pouvez publier, archiver et corriger les modules publiés.'
          : 'Vous pouvez rédiger des brouillons ; la publication est réservée aux responsables de l’encyclopédie.'}{' '}
        Aucun parcours n’attribue de rôle Discord.
      </p>
      <section aria-labelledby="aa-pending" className="space-y-3">
        <h2 id="aa-pending" className="text-lg font-display font-medium">
          Propositions des membres à relire ({data.pending.length})
        </h2>
        {data.pending.length === 0 ? (
          <Empty>Aucune proposition en attente.</Empty>
        ) : (
          <ul className="space-y-3">
            {data.pending.map((c) => (
              <li key={c.id} className="card space-y-2 p-4">
                <p className="text-xs text-dim">
                  {KIND[c.kind] ?? c.kind}
                  {c.targetSlug ? ` · fiche « ${c.targetSlug} »` : ''}
                </p>
                <p className="text-sm">{c.text}</p>
                <div className="flex flex-wrap gap-2">
                  <button className="btn btn-primary min-h-11" onClick={() => void review(c.id, 'ACCEPTED')}>
                    Accepter
                  </button>
                  <button className="btn min-h-11" onClick={() => void review(c.id, 'REJECTED')}>
                    Refuser
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section aria-labelledby="aa-mods" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="aa-mods" className="text-lg font-display font-medium">
            Modules ({data.modules.length})
          </h2>
          <button className="btn btn-primary min-h-11" onClick={() => setEdit(blank)}>
            Nouveau module
          </button>
        </div>
        <div className="card divide-y divide-line">
          {data.modules.map((m) => (
            <div key={m.slug} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
              <div>
                <p className="font-medium">{m.title}</p>
                <p className="text-xs text-dim">
                  {TRACKS.find((t) => t[0] === m.trackId)?.[1] ?? m.trackId} · {STATUS[m.status] ?? m.status} ·{' '}
                  {m.origin === 'BUILTIN' ? 'livré' : m.origin === 'EDITED' ? 'livré, corrigé' : 'rédigé par le staff'}
                </p>
              </div>
              <button className="btn min-h-11" onClick={() => setEdit(m)}>
                Modifier
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function ModuleForm({
  initial,
  canManage,
  busy,
  onCancel,
  onSave,
}: {
  initial: Mod;
  canManage: boolean;
  busy: boolean;
  onCancel: () => void;
  onSave: (m: Mod) => void;
}) {
  const [m, setM] = useState<Mod>(initial);
  const [txt, setTxt] = useState({
    objectives: initial.objectives.join('\n'),
    tips: initial.tips.join('\n'),
    checklist: initial.checklist.join('\n'),
    reading: initial.readingSlugs.join('\n'),
  });
  const isNew = initial.version === 0;
  const set = <K extends keyof Mod>(k: K, v: Mod[K]) => setM((c) => ({ ...c, [k]: v }));
  const setQuiz = (i: number, patch: Partial<Quiz>) =>
    set(
      'quiz',
      m.quiz.map((q, j) => (j === i ? { ...q, ...patch } : q)),
    );
  const locked = !canManage && initial.status !== 'DRAFT';

  return (
    <form
      className="card space-y-4 p-5"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({
          ...m,
          objectives: lines(txt.objectives),
          tips: lines(txt.tips),
          checklist: lines(txt.checklist),
          readingSlugs: lines(txt.reading),
        });
      }}
    >
      <h2 className="text-lg font-display font-medium">{isNew ? 'Nouveau module' : `Modifier : ${initial.title}`}</h2>
      {locked && (
        <p className="text-sm text-signal">Ce module est publié : seuls les responsables de l’encyclopédie peuvent le corriger.</p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="m-slug" className="label">
            Identifiant
          </label>
          <input
            id="m-slug"
            className="input"
            value={m.slug}
            disabled={!isNew}
            maxLength={80}
            onChange={(e) => set('slug', e.target.value)}
            required
          />
          <p className="hint">Minuscules, chiffres et tirets. Non modifiable ensuite.</p>
        </div>
        <div>
          <label htmlFor="m-track" className="label">
            Parcours
          </label>
          <select id="m-track" className="input" value={m.trackId} onChange={(e) => set('trackId', e.target.value)}>
            {TRACKS.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="m-title" className="label">
            Titre
          </label>
          <input id="m-title" className="input" value={m.title} maxLength={80} onChange={(e) => set('title', e.target.value)} required />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="m-pos" className="label">
              Position
            </label>
            <input
              id="m-pos"
              type="number"
              min={0}
              max={99}
              className="input"
              value={m.position}
              onChange={(e) => set('position', Number(e.target.value))}
            />
          </div>
          <div>
            <label htmlFor="m-min" className="label">
              Minutes
            </label>
            <input
              id="m-min"
              type="number"
              min={1}
              max={60}
              className="input"
              value={m.minutes}
              onChange={(e) => set('minutes', Number(e.target.value))}
            />
          </div>
        </div>
      </div>
      <div>
        <label htmlFor="m-sum" className="label">
          Résumé
        </label>
        <textarea
          id="m-sum"
          className="input min-h-16"
          maxLength={300}
          value={m.summary}
          onChange={(e) => set('summary', e.target.value)}
        />
      </div>
      <div>
        <label htmlFor="m-obj" className="label">
          Objectifs (un par ligne)
        </label>
        <textarea
          id="m-obj"
          className="input min-h-16"
          value={txt.objectives}
          onChange={(e) => setTxt({ ...txt, objectives: e.target.value })}
        />
      </div>
      <div>
        <label htmlFor="m-body" className="label">
          Contenu (aucun lien ni HTML)
        </label>
        <textarea id="m-body" className="input min-h-40" maxLength={8000} value={m.body} onChange={(e) => set('body', e.target.value)} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="m-tips" className="label">
            Astuces (une par ligne)
          </label>
          <textarea id="m-tips" className="input min-h-20" value={txt.tips} onChange={(e) => setTxt({ ...txt, tips: e.target.value })} />
        </div>
        <div>
          <label htmlFor="m-check" className="label">
            Liste de contrôle (une par ligne)
          </label>
          <textarea
            id="m-check"
            className="input min-h-20"
            value={txt.checklist}
            onChange={(e) => setTxt({ ...txt, checklist: e.target.value })}
          />
        </div>
      </div>
      <div>
        <label htmlFor="m-read" className="label">
          Fiches à lire ensuite (identifiants, un par ligne)
        </label>
        <textarea
          id="m-read"
          className="input min-h-16"
          value={txt.reading}
          onChange={(e) => setTxt({ ...txt, reading: e.target.value })}
        />
      </div>
      <fieldset className="space-y-4">
        <legend className="label">Quiz (correction expliquée obligatoire)</legend>
        {m.quiz.map((q, i) => (
          <div key={i} className="space-y-2 rounded-lg border border-line p-3">
            <input
              aria-label={`Question ${i + 1}`}
              className="input"
              placeholder="Question"
              value={q.q}
              onChange={(e) => setQuiz(i, { q: e.target.value })}
            />
            <textarea
              aria-label={`Choix de la question ${i + 1}`}
              className="input min-h-16"
              placeholder="Un choix par ligne (2 à 5)"
              value={q.choices.join('\n')}
              onChange={(e) => setQuiz(i, { choices: e.target.value.split('\n') })}
            />
            <label className="label" htmlFor={`qa-${i}`}>
              Numéro de la bonne réponse (1 = premier choix)
            </label>
            <input
              id={`qa-${i}`}
              type="number"
              min={1}
              max={5}
              className="input"
              value={q.answer + 1}
              onChange={(e) => setQuiz(i, { answer: Number(e.target.value) - 1 })}
            />
            <textarea
              aria-label={`Correction de la question ${i + 1}`}
              className="input min-h-16"
              placeholder="Correction expliquée"
              value={q.explain}
              onChange={(e) => setQuiz(i, { explain: e.target.value })}
            />
            <button
              type="button"
              className="btn min-h-11"
              onClick={() =>
                set(
                  'quiz',
                  m.quiz.filter((_, j) => j !== i),
                )
              }
            >
              Retirer la question
            </button>
          </div>
        ))}
        {m.quiz.length < 10 && (
          <button
            type="button"
            className="btn min-h-11"
            onClick={() => set('quiz', [...m.quiz, { q: '', choices: ['', ''], answer: 0, explain: '' }])}
          >
            Ajouter une question
          </button>
        )}
      </fieldset>
      <div>
        <label htmlFor="m-status" className="label">
          Statut
        </label>
        <select id="m-status" className="input" value={m.status} onChange={(e) => set('status', e.target.value)} disabled={!canManage}>
          <option value="DRAFT">Brouillon</option>
          {canManage && <option value="PUBLISHED">Publié</option>}
          {canManage && <option value="ARCHIVED">Archivé</option>}
        </select>
      </div>
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-primary min-h-11" disabled={busy || locked}>
          Enregistrer
        </button>
        <button type="button" className="btn min-h-11" onClick={onCancel}>
          Annuler
        </button>
      </div>
    </form>
  );
}
