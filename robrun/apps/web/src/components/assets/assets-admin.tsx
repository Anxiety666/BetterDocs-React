'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/client-api';
import { useFeedback } from '../feedback';
import { Empty, ErrorBox, Loading } from '../ui/states';
import { AssetsBatchPanel } from './assets-batch';

interface Stats {
  total: number;
  illustrated: number;
  missingImages: number;
  proposed: number;
  rejected: number;
  with3d: number;
  licenseUnverified: number;
  sourceUnavailable: number;
  obsolete: number;
  sharedIconIds: number;
  found: number;
  awaitingAuthorisation: number;
  missingVariants: number;
  variantsTotal: number;
  bySource: { source: string; total: number }[];
  withSourceUrl: number;
  byCategory: { category: string; total: number; illustrated: number; found: number; missingVariants: number }[];
}
interface Item {
  slug: string;
  externalId: string | null;
  nameEn: string;
  nameFr: string | null;
  category: string;
  itemType: string | null;
  variantFamily: string | null;
  variantRank: number | null;
  imageStatus: 'MISSING' | 'PROPOSED' | 'VALIDATED' | 'REJECTED';
  licenseStatus: 'UNVERIFIED' | 'VERIFIED' | 'REFUSED';
  license: string | null;
  imagePath: string | null;
  availability: string;
}
interface Payload {
  stats: Stats;
  shared: { externalId: string; slugs: string[] }[];
  total: number;
  page: number;
  pageSize: number;
  canManage: boolean;
  items: Item[];
}
const STATUS_LABEL = { MISSING: 'Sans image', PROPOSED: 'À valider', VALIDATED: 'Validée', REJECTED: 'Rejetée' } as const;
const LICENSE_LABEL = { UNVERIFIED: 'Droits non vérifiés', VERIFIED: 'Droits vérifiés', REFUSED: 'Droits refusés' } as const;
const CATEGORY_FR: Record<string, string> = {
  weapons: 'Armes',
  'ammo-grenades': 'Munitions et grenades',
  'armor-bags': 'Armures et sacs',
  medicine: 'Soins',
  'keys-tools': 'Clés et outils',
  drugs: 'Drogues',
  valuables: 'Objets de valeur',
  vehicles: 'Véhicules',
  'car-upgrades': 'Améliorations de véhicules',
  base: 'Construction de base',
};
const catLabel = (c: string) => CATEGORY_FR[c] ?? c;
const pct = (a: number, b: number) => (b === 0 ? '0 %' : `${Math.round((a / b) * 100)} %`);

export function AssetsAdmin({ csrfToken }: { csrfToken: string }) {
  const fb = useFeedback();
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(null);
  const [text, setText] = useState('');

  const fetchPayload = useCallback(() => {
    const p = new URLSearchParams({ page: String(page) });
    if (q) p.set('q', q);
    if (category) p.set('categorie', category);
    if (status) p.set('statut', status);
    return api<Payload>(`/api/admin/ressources?${p.toString()}`, csrfToken);
  }, [csrfToken, page, q, category, status]);
  const apply = useCallback((r: Awaited<ReturnType<typeof fetchPayload>>) => {
    if (r.ok) {
      setData(r.data);
      setError(null);
    } else setError(r.message);
  }, []);
  const load = useCallback(async () => apply(await fetchPayload()), [apply, fetchPayload]);
  useEffect(() => {
    void fetchPayload().then(apply);
  }, [fetchPayload, apply]);

  async function sync() {
    setBusy(true);
    const r = await api<{ created: number; updated: number; unchanged: number; missingFromSource: number }>(
      '/api/admin/ressources',
      csrfToken,
      {
        method: 'POST',
      },
    );
    setBusy(false);
    if (r.ok)
      fb.success(
        `Synchronisation : ${r.data.created} nouveau(x), ${r.data.updated} mis à jour, ${r.data.unchanged} inchangé(s), ${r.data.missingFromSource} absent(s) de la source. Aucune image touchée.`,
      );
    else fb.error(r.message);
    await load();
  }
  async function act(slug: string, json: Record<string, unknown>, ok: string) {
    const r = await api(`/api/admin/ressources/${slug}`, csrfToken, { method: 'POST', json });
    if (r.ok) {
      fb.success(ok);
      setOpen(null);
      setText('');
    } else fb.error(r.message);
    await load();
  }

  if (error) return <ErrorBox message={error} onRetry={() => void load()} />;
  if (!data) return <Loading />;
  const s = data.stats;
  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));

  return (
    <div className="space-y-8">
      <section aria-label="Chiffres" className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          ['Objets du catalogue', s.total],
          ['Images trouvées', `${s.found} (${pct(s.found, s.total)})`],
          ['Intégrées et autorisées', `${s.illustrated} (${pct(s.illustrated, s.total)})`],
          ['En attente d’autorisation', s.awaitingAuthorisation],
          ['Images manquantes', s.missingImages],
          ['Variantes sans image', `${s.missingVariants} / ${s.variantsTotal}`],
          ['Modèles 3D', s.with3d],
          ['Images à valider', s.proposed],
          ['Droits non vérifiés', s.licenseUnverified],
          ['Associations incertaines', s.sharedIconIds],
          ['Absents de la source', s.sourceUnavailable + s.obsolete],
        ].map(([label, value]) => (
          <div key={String(label)} className="card p-4">
            <p className="text-xs text-dim">{label}</p>
            <p className="stat-num mt-1 text-2xl tabular-nums">{value}</p>
          </div>
        ))}
      </section>

      {s.illustrated === 0 && (
        <p className="card border-gold/50 p-4 text-sm" role="note">
          Aucune image du jeu n’est validée : les objets affichent la silhouette originale de leur classe. Les images appartiennent à
          l’éditeur du jeu ; elles ne seront utilisées qu’avec une autorisation écrite, décrite ici au moment de la validation.
        </p>
      )}

      <section className="card space-y-2 p-5 text-sm" aria-labelledby="as-prov">
        <h2 id="as-prov" className="text-lg font-display font-medium">
          Provenance
        </h2>
        <p className="text-dim">
          Inventaire : {s.bySource.map((b) => `${b.source} (${b.total})`).join(', ') || 'aucun'}. Objets avec adresse de provenance
          documentée : {s.withSourceUrl}. Une image « trouvée » n’est « intégrée » qu’après validation, licence vérifiée, fichier local et
          empreinte.
        </p>
      </section>

      <section className="card space-y-3 p-5" aria-labelledby="as-cov">
        <h2 id="as-cov" className="text-lg font-display font-medium">
          Couverture par catégorie
        </h2>
        <ul className="grid gap-2 sm:grid-cols-2">
          {s.byCategory.map((c) => (
            <li key={c.category} className="flex items-center justify-between gap-3 rounded-lg border border-line px-3 py-2 text-sm">
              <button
                type="button"
                className="text-left underline-offset-2 hover:underline"
                onClick={() => {
                  setCategory(c.category);
                  setPage(1);
                }}
              >
                {catLabel(c.category)}
              </button>
              <span className="tabular-nums text-dim">
                {c.illustrated} intégrées · {c.found} trouvées / {c.total}
              </span>
            </li>
          ))}
        </ul>
      </section>

      {data.shared.length > 0 && (
        <section className="card space-y-3 p-5" aria-labelledby="as-shared">
          <h2 id="as-shared" className="text-lg font-display font-medium">
            Associations incertaines
          </h2>
          <p className="text-sm text-dim">
            Plusieurs objets partagent la même clé d’icône dans la source : une même image ne doit pas leur être attribuée sans
            vérification. À trancher à la main.
          </p>
          <ul className="space-y-1 text-sm">
            {data.shared.map((g) => (
              <li key={g.externalId}>
                <code className="text-xs">{g.externalId}</code> : {g.slugs.join(', ')}
              </li>
            ))}
          </ul>
        </section>
      )}

      {data.canManage && <AssetsBatchPanel csrfToken={csrfToken} onChanged={() => void load()} />}

      <section className="space-y-4" aria-labelledby="as-list">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="as-list" className="text-lg font-display font-medium">
            Objets ({data.total})
          </h2>
          {data.canManage ? (
            <button className="btn min-h-11" onClick={() => void sync()} disabled={busy}>
              {busy ? 'Synchronisation…' : 'Synchroniser avec la source'}
            </button>
          ) : (
            <p className="text-sm text-dim">Synchroniser et valider exigent « Administrer l’encyclopédie ».</p>
          )}
        </div>
        <form className="flex flex-wrap gap-2" role="search" onSubmit={(e) => e.preventDefault()}>
          <label className="sr-only" htmlFor="as-q">
            Rechercher un objet
          </label>
          <input
            id="as-q"
            className="input min-h-11 flex-1 min-w-48"
            placeholder="Nom ou identifiant"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
          />
          <label className="sr-only" htmlFor="as-cat">
            Catégorie
          </label>
          <select
            id="as-cat"
            className="input min-h-11"
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Toutes les catégories</option>
            {s.byCategory.map((c) => (
              <option key={c.category} value={c.category}>
                {catLabel(c.category)}
              </option>
            ))}
          </select>
          <label className="sr-only" htmlFor="as-st">
            Statut de l’image
          </label>
          <select
            id="as-st"
            className="input min-h-11"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Tous les statuts</option>
            {Object.entries(STATUS_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </form>
        {data.items.length === 0 ? (
          <Empty>
            {data.total === 0 && !q && !category && !status
              ? 'Le catalogue est vide : lancez « Synchroniser avec la source » pour importer les objets (aucune image n’est téléchargée).'
              : 'Aucun objet ne correspond à ces filtres.'}
          </Empty>
        ) : (
          <ul className="space-y-2">
            {data.items.map((it) => (
              <li key={it.slug} className="card p-3">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{it.nameFr ?? it.nameEn}</p>
                    <p className="text-xs text-muted">
                      {catLabel(it.category)}
                      {it.itemType ? ` · ${it.itemType}` : ''}
                      {it.variantFamily ? ` · famille ${it.variantFamily}, variante Mk${it.variantRank}` : ''} · <code>{it.slug}</code>
                    </p>
                  </div>
                  <p className="text-xs text-dim">
                    {STATUS_LABEL[it.imageStatus]} · {LICENSE_LABEL[it.licenseStatus]}
                    {it.availability !== 'AVAILABLE' ? ' · absent de la source' : ''}
                  </p>
                  {data.canManage && (
                    <button
                      type="button"
                      className="btn !py-1.5"
                      aria-expanded={open === it.slug}
                      onClick={() => setOpen(open === it.slug ? null : it.slug)}
                    >
                      Gérer
                    </button>
                  )}
                </div>
                {open === it.slug && (
                  <div className="mt-3 space-y-3 border-t border-line pt-3 text-sm">
                    <p className="text-dim">
                      Image actuelle : {it.imagePath ?? 'aucune'}. Déposez d’abord le fichier dans <code>public/game-assets/</code> (webp,
                      avif ou png, 2 Mo maximum), puis proposez son chemin. La validation exige de décrire l’autorisation obtenue de
                      l’éditeur.
                    </p>
                    <label className="block text-xs text-dim" htmlFor={`as-t-${it.slug}`}>
                      Chemin à proposer, licence à valider ou motif de rejet
                    </label>
                    <input
                      id={`as-t-${it.slug}`}
                      className="input min-h-11 w-full"
                      placeholder="/game-assets/armes/exemple.webp · ou texte de la licence · ou motif"
                      value={text}
                      onChange={(e) => setText(e.target.value)}
                      maxLength={300}
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        className="btn min-h-11"
                        onClick={() =>
                          void act(
                            it.slug,
                            { action: 'propose', imagePath: text },
                            'Image proposée (non affichée tant qu’elle n’est pas validée).',
                          )
                        }
                      >
                        Proposer ce fichier
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary min-h-11"
                        disabled={it.imageStatus !== 'PROPOSED' && it.imageStatus !== 'REJECTED'}
                        onClick={() => void act(it.slug, { action: 'validate', license: text }, 'Image validée et affichée.')}
                      >
                        Valider avec cette licence
                      </button>
                      <button
                        type="button"
                        className="btn min-h-11"
                        onClick={() => void act(it.slug, { action: 'reject', reason: text }, 'Image rejetée : elle n’est plus affichée.')}
                      >
                        Rejeter
                      </button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {pages > 1 && (
          <nav className="flex items-center justify-between text-sm" aria-label="Pagination">
            <button className="btn min-h-11" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              Précédent
            </button>
            <span className="tabular-nums text-dim">
              Page {data.page} / {pages}
            </span>
            <button className="btn min-h-11" disabled={page >= pages} onClick={() => setPage(page + 1)}>
              Suivant
            </button>
          </nav>
        )}
      </section>
    </div>
  );
}
