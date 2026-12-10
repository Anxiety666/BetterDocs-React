'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  DIFFICULTIES,
  DIFFICULTY_LABELS_FR,
  KIND_LABELS_FR,
  KNOWLEDGE_KINDS,
  RELIABILITIES,
  RELIABILITY_LABELS_FR,
  STATUSES,
  STATUS_LABELS_FR,
  type Difficulty,
  type KnowledgeKind,
  type KnowledgeStatus,
  type Reliability,
} from '@robrun/core/src/knowledge/constants';
import { api } from '@/lib/client-api';
import { useFeedback } from '../feedback';
import { ErrorBox, Loading } from '../ui/states';
import { MarkdownLite } from './markdown';

interface Row {
  slug: string;
  kind: string;
  nameEn: string;
  nameFr: string | null;
  status: string;
  reliability: string;
  origin: string;
  updatedAt: string;
  version: number;
}
interface Run {
  source: string;
  startedAt: string;
  status: string;
  created: number;
  updated: number;
  unchanged: number;
  protectedCount: number;
}
interface Listing {
  entries: Row[];
  runs: Run[];
  canManage: boolean;
}
interface Full {
  slug: string;
  kind: KnowledgeKind;
  category: string;
  nameEn: string;
  nameFr: string | null;
  summary: string;
  body: string | null;
  difficulty: Difficulty | null;
  reliability: Reliability;
  gameVersion: string | null;
  status: KnowledgeStatus;
  outdatedNote: string | null;
  synonyms: string[];
  tags: string[];
  lockedFields: string[];
  sources: { publisher: string; title: string; url: string | null; language: string }[];
  revisions: { version: number; origin: string; changedFields: string[]; createdAt: string }[];
}

const label = (m: Record<string, string>, k: string): string => (Object.prototype.hasOwnProperty.call(m, k) ? (m[k]!) : k);
const field = 'min-h-11 w-full rounded-lg border border-line bg-panel px-3 text-sm text-fg lg:min-h-10';
const blank = (): Full => ({
  slug: '',
  kind: 'GUIDE',
  category: 'guides',
  nameEn: '',
  nameFr: '',
  summary: '',
  body: '',
  difficulty: null,
  reliability: 'TO_CONFIRM',
  gameVersion: '',
  status: 'DRAFT',
  outdatedNote: null,
  synonyms: [],
  tags: [],
  lockedFields: [],
  sources: [],
  revisions: [],
});
const list = (s: string) =>
  s
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);

export function WikiAdmin({ csrfToken }: { csrfToken: string }) {
  const fb = useFeedback();
  const [data, setData] = useState<Listing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [edit, setEdit] = useState<Full | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);

  const load = useCallback(async () => {
    const p = new URLSearchParams();
    if (q.trim()) p.set('q', q.trim());
    if (status) p.set('status', status);
    const r = await api<Listing>(`/api/admin/wiki/entries?${p.toString()}`, csrfToken);
    if (r.ok) {
      setData(r.data);
      setError(null);
    } else setError(r.message);
  }, [q, status, csrfToken]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- chargement initial et à chaque filtre (même convention que reminders-admin)
    void load();
  }, [load]);

  async function open(slug: string) {
    const r = await api<{ entry: Full }>(`/api/admin/wiki/entries/${encodeURIComponent(slug)}`, csrfToken);
    if (!r.ok) return fb.error(r.message);
    setEdit({
      ...r.data.entry,
      nameFr: r.data.entry.nameFr ?? '',
      body: r.data.entry.body ?? '',
      gameVersion: r.data.entry.gameVersion ?? '',
    });
    setIsNew(false);
    setPreview(false);
  }

  async function save(next?: KnowledgeStatus) {
    if (!edit) return;
    if (
      next === 'ARCHIVED' &&
      !(await fb.confirm({
        title: 'Archiver cette fiche ?',
        message: 'Elle disparaît de l’encyclopédie ; l’historique est conservé.',
        confirmLabel: 'Archiver',
        danger: true,
      }))
    )
      return;
    setBusy(true);
    const e = edit;
    const r = await api<{ outcome: string }>(`/api/admin/wiki/entries/${encodeURIComponent(e.slug)}`, csrfToken, {
      method: 'PUT',
      json: {
        kind: e.kind,
        category: e.category,
        nameEn: e.nameEn,
        nameFr: e.nameFr?.trim() ? e.nameFr : null,
        summary: e.summary,
        body: e.body?.trim() ? e.body : null,
        difficulty: e.difficulty,
        reliability: e.reliability,
        gameVersion: e.gameVersion?.trim() ? e.gameVersion : null,
        status: next ?? e.status,
        outdatedNote: e.outdatedNote?.trim() ? e.outdatedNote : null,
        synonyms: e.synonyms,
        tags: e.tags,
        verified: next === 'PUBLISHED',
      },
    });
    setBusy(false);
    if (!r.ok) return fb.error(r.message);
    fb.success(r.data.outcome === 'unchanged' ? 'Aucun changement.' : 'Fiche enregistrée.');
    setEdit(null);
    void load();
  }

  async function runImport() {
    if (
      !(await fb.confirm({
        title: 'Relancer l’import ?',
        message: 'Les fiches rédigées puis les données MetaForge sont mises à jour ; vos corrections manuelles sont préservées.',
        confirmLabel: 'Lancer',
      }))
    )
      return;
    setBusy(true);
    const r = await api<{ editorial: { created: number; updated: number }; metaforge: { status: string } }>(
      '/api/admin/wiki/import',
      csrfToken,
      { method: 'POST', json: {} },
    );
    setBusy(false);
    if (!r.ok) return fb.error(r.message);
    fb.success(
      `Import terminé : ${r.data.editorial.created} fiches créées, ${r.data.editorial.updated} mises à jour ; MetaForge : ${r.data.metaforge.status === 'OK' ? 'à jour' : 'indisponible (données précédentes conservées)'}.`,
    );
    void load();
  }

  if (error) return <ErrorBox message={error} onRetry={() => void load()} />;
  if (!data) return <Loading />;

  if (edit)
    return (
      <form
        className="card space-y-4 p-4"
        onSubmit={(ev) => {
          ev.preventDefault();
          void save();
        }}
      >
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="font-display text-lg font-medium">{isNew ? 'Nouvelle fiche' : edit.nameFr?.trim() ? edit.nameFr : edit.nameEn}</h2>
          <span className="text-xs text-muted">{STATUS_LABELS_FR[edit.status]}</span>
          {edit.lockedFields.length > 0 && (
            <span className="text-xs text-muted">Champs corrigés à la main : {edit.lockedFields.join(', ')}</span>
          )}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm">
            <span className="text-muted">Identifiant (minuscules, tirets)</span>
            <input
              className={field}
              value={edit.slug}
              disabled={!isNew}
              pattern="[a-z0-9][a-z0-9._-]{0,120}"
              required
              onChange={(e) => setEdit({ ...edit, slug: e.target.value })}
            />
          </label>
          <label className="space-y-1 text-sm">
            <span className="text-muted">Type</span>
            <select className={field} value={edit.kind} onChange={(e) => setEdit({ ...edit, kind: e.target.value as KnowledgeKind })}>
              {KNOWLEDGE_KINDS.map((k) => (
                <option key={k} value={k}>
                  {KIND_LABELS_FR[k]}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-sm">
            <span className="text-muted">Titre français</span>
            <input
              className={field}
              value={edit.nameFr ?? ''}
              maxLength={120}
              onChange={(e) => setEdit({ ...edit, nameFr: e.target.value })}
            />
          </label>
          <label className="space-y-1 text-sm">
            <span className="text-muted">Titre anglais (obligatoire)</span>
            <input
              className={field}
              value={edit.nameEn}
              maxLength={120}
              required
              onChange={(e) => setEdit({ ...edit, nameEn: e.target.value })}
            />
          </label>
          <label className="space-y-1 text-sm">
            <span className="text-muted">Catégorie</span>
            <input
              className={field}
              value={edit.category}
              pattern="[a-z0-9-]{1,40}"
              required
              onChange={(e) => setEdit({ ...edit, category: e.target.value })}
            />
          </label>
          <label className="space-y-1 text-sm">
            <span className="text-muted">Fiabilité</span>
            <select
              className={field}
              value={edit.reliability}
              onChange={(e) => setEdit({ ...edit, reliability: e.target.value as Reliability })}
            >
              {RELIABILITIES.map((r) => (
                <option key={r} value={r}>
                  {RELIABILITY_LABELS_FR[r]}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-sm">
            <span className="text-muted">Niveau</span>
            <select
              className={field}
              value={edit.difficulty ?? ''}
              onChange={(e) => setEdit({ ...edit, difficulty: (e.target.value || null) as Difficulty | null })}
            >
              <option value="">—</option>
              {DIFFICULTIES.map((d) => (
                <option key={d} value={d}>
                  {DIFFICULTY_LABELS_FR[d]}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-sm">
            <span className="text-muted">Version du jeu / date des données</span>
            <input
              className={field}
              value={edit.gameVersion ?? ''}
              maxLength={120}
              onChange={(e) => setEdit({ ...edit, gameVersion: e.target.value })}
            />
          </label>
        </div>
        <label className="block space-y-1 text-sm">
          <span className="text-muted">Résumé ({edit.summary.length}/600)</span>
          <textarea
            className={`${field} min-h-24`}
            value={edit.summary}
            maxLength={600}
            onChange={(e) => setEdit({ ...edit, summary: e.target.value })}
          />
        </label>
        <label className="block space-y-1 text-sm">
          <span className="flex items-center justify-between text-muted">
            Contenu (titres #, listes, tableaux, **gras**)
            <button type="button" className="min-h-11 text-sm underline lg:min-h-0" onClick={() => setPreview(!preview)}>
              {preview ? 'Modifier' : 'Aperçu'}
            </button>
          </span>
          {preview ? (
            <div className="rounded-lg border border-line p-3">
              <MarkdownLite text={edit.body ?? ''} />
            </div>
          ) : (
            <textarea
              className={`${field} min-h-64 font-mono`}
              value={edit.body ?? ''}
              maxLength={60000}
              onChange={(e) => setEdit({ ...edit, body: e.target.value })}
            />
          )}
        </label>
        <label className="block space-y-1 text-sm">
          <span className="text-muted">Avertissement « donnée potentiellement obsolète » (affiché en haut de la fiche)</span>
          <textarea
            className={`${field} min-h-16`}
            value={edit.outdatedNote ?? ''}
            maxLength={1000}
            onChange={(e) => setEdit({ ...edit, outdatedNote: e.target.value })}
          />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm">
            <span className="text-muted">Synonymes (séparés par des virgules)</span>
            <input
              className={field}
              defaultValue={edit.synonyms.join(', ')}
              onBlur={(e) => setEdit({ ...edit, synonyms: list(e.target.value) })}
            />
          </label>
          <label className="space-y-1 text-sm">
            <span className="text-muted">Étiquettes</span>
            <input className={field} defaultValue={edit.tags.join(', ')} onBlur={(e) => setEdit({ ...edit, tags: list(e.target.value) })} />
          </label>
        </div>
        {edit.sources.length > 0 && (
          <p className="text-xs text-muted">
            {edit.sources.length} source{edit.sources.length > 1 ? 's' : ''} conservée{edit.sources.length > 1 ? 's' : ''} :{' '}
            {edit.sources.map((s) => s.publisher).join(', ')}.
          </p>
        )}
        {edit.revisions.length > 0 && (
          <details className="text-sm">
            <summary className="min-h-11 cursor-pointer lg:min-h-0">Historique ({edit.revisions.length} dernières révisions)</summary>
            <ul className="mt-2 space-y-1 text-dim">
              {edit.revisions.map((r) => (
                <li key={r.version} className="tabular-nums">
                  v{r.version} · {r.origin === 'MANUAL' ? 'manuelle' : 'import'} · {new Date(r.createdAt).toLocaleString('fr-FR')} ·{' '}
                  {r.changedFields.join(', ') || 'statut'}
                </li>
              ))}
            </ul>
          </details>
        )}
        <div className="flex flex-wrap gap-2">
          <button className="btn" disabled={busy} type="submit">
            Enregistrer
          </button>
          {data.canManage && edit.status !== 'PUBLISHED' && (
            <button className="btn" disabled={busy} type="button" onClick={() => void save('PUBLISHED')}>
              Publier
            </button>
          )}
          {data.canManage && edit.status === 'PUBLISHED' && (
            <button className="btn" disabled={busy} type="button" onClick={() => void save('DRAFT')}>
              Repasser en brouillon
            </button>
          )}
          {data.canManage && !isNew && edit.status !== 'ARCHIVED' && (
            <button className="btn" disabled={busy} type="button" onClick={() => void save('ARCHIVED')}>
              Archiver
            </button>
          )}
          <button className="btn" type="button" onClick={() => setEdit(null)}>
            Fermer
          </button>
        </div>
      </form>
    );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <input
          className={`${field} sm:max-w-xs`}
          placeholder="Rechercher"
          aria-label="Rechercher une fiche"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select className={`${field} sm:max-w-40`} aria-label="Statut" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Tous les statuts</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABELS_FR[s]}
            </option>
          ))}
        </select>
        <button
          className="btn"
          onClick={() => {
            setEdit(blank());
            setIsNew(true);
          }}
        >
          Nouvelle fiche
        </button>
        {data.canManage && (
          <button className="btn" disabled={busy} onClick={() => void runImport()}>
            Relancer l’import
          </button>
        )}
      </div>
      {data.runs.length > 0 && (
        <p className="text-xs text-muted">
          Derniers imports :{' '}
          {data.runs
            .map(
              (r) =>
                `${r.source} ${r.status === 'OK' ? 'OK' : r.status} (${r.created} créées, ${r.updated} modifiées, ${r.protectedCount} protégées)`,
            )
            .join(' · ')}
        </p>
      )}
      <ul className="divide-y divide-line rounded-lg border border-line">
        {data.entries.map((e) => (
          <li key={e.slug}>
            <button
              className="flex min-h-11 w-full flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-left hover:bg-surface"
              onClick={() => void open(e.slug)}
            >
              <span className="font-medium text-fg">{e.nameFr ?? e.nameEn}</span>
              <span className="text-xs text-muted">
                {label(KIND_LABELS_FR, e.kind)} · {label(STATUS_LABELS_FR, e.status)} · {e.origin === 'MANUAL' ? 'manuelle' : 'importée'} ·
                v{e.version}
              </span>
            </button>
          </li>
        ))}
        {data.entries.length === 0 && <li className="p-3 text-sm text-dim">Aucune fiche.</li>}
      </ul>
    </div>
  );
}
