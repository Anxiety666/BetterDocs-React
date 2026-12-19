'use client';

import { useCallback, useEffect, useState } from 'react';
import type { AdminOverview, AdminCosmetic } from '@robrun/core/src/identity/service';
import { COSMETIC_KINDS, KIND_LABEL } from '@robrun/core/src/identity/catalog';
import { api } from '@/lib/client-api';
import { useFeedback } from '../feedback';
import { ErrorBox, Loading } from '../ui/states';
import { RARITY_STYLE } from '../progression/trophy-art';

const kindsShown = COSMETIC_KINDS.filter((k) => ['frame', 'banner', 'accent', 'title', 'seasonal', 'special'].includes(k));

export function IdentityAdmin({ csrfToken, canManage }: { csrfToken: string; canManage: boolean }) {
  const fb = useFeedback();
  const [data, setData] = useState<AdminOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await api<AdminOverview>('/api/admin/identity', csrfToken);
    if (r.ok) {
      setData(r.data);
      setError(null);
    } else setError(r.message);
  }, [csrfToken]);
  useEffect(() => {
    let alive = true;
    void api<AdminOverview>('/api/admin/identity', csrfToken).then((r) => {
      if (!alive) return;
      if (r.ok) {
        setData(r.data);
        setError(null);
      } else setError(r.message);
    });
    return () => {
      alive = false;
    };
  }, [csrfToken]);

  async function toggle(c: AdminCosmetic) {
    setBusy(true);
    const r = await api(`/api/admin/identity/cosmetics/${encodeURIComponent(c.id)}`, csrfToken, {
      method: 'PUT',
      json: { disabled: !c.disabled },
    });
    setBusy(false);
    setPending(null);
    if (r.ok) {
      fb.success(c.disabled ? 'Cosmétique rétabli.' : 'Cosmétique retiré : les membres qui le portaient retrouvent l’élément par défaut.');
      await load();
    } else fb.error(r.message);
  }

  if (error) return <ErrorBox message={error} onRetry={() => void load()} />;
  if (!data) return <Loading />;
  const s = data.stats;
  return (
    <div className="space-y-8" data-u="admin">
      <section aria-labelledby="ia-stats" className="space-y-3">
        <h2 id="ia-stats" className="sec-title">
          Usage (anonymisé)
        </h2>
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            ['Membres avec une progression', s.members],
            ['Identités personnalisées', s.withIdentity],
            ['Devises renseignées', s.withBio],
            ['Animations réduites', s.reduceMotion.on],
          ].map(([l, v]) => (
            <div key={String(l)} className="da-cell">
              <dt className="text-xs text-dim">{l}</dt>
              <dd className="stat-num text-xl">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="text-sm text-dim">
          Présentation : {s.density.detailed ?? 0} détaillée · {s.density.compact ?? 0} compacte. Aucun nom ni identifiant n’est affiché :
          seuls des décomptes.
        </p>
      </section>

      {data.hiddenSecrets > 0 && (
        <p className="text-sm text-dim">
          {data.hiddenSecrets} récompense{data.hiddenSecrets > 1 ? 's' : ''} secrète{data.hiddenSecrets > 1 ? 's' : ''} non listée
          {data.hiddenSecrets > 1 ? 's' : ''} : seules les personnes qui peuvent les retirer (modifier les réglages) en voient le détail.
        </p>
      )}

      {data.inconsistencies.length > 0 && (
        <section aria-labelledby="ia-inc" className="space-y-2">
          <h2 id="ia-inc" className="sec-title">
            Incohérences à corriger
          </h2>
          <ul className="space-y-1 text-sm">
            {data.inconsistencies.map((x) => (
              <li key={`${x.id}-${x.problem}`} className="rounded-lg border border-crimson/40 bg-crimson/10 px-3 py-2">
                <code className="text-xs">{x.id}</code> — {x.problem}
              </li>
            ))}
          </ul>
        </section>
      )}

      {kindsShown.map((kind) => {
        const list = data.catalogue.filter((c) => c.kind === kind);
        if (!list.length) return null;
        return (
          <section key={kind} aria-labelledby={`ia-${kind}`} className="space-y-3">
            <h2 id={`ia-${kind}`} className="sec-title">
              {KIND_LABEL[kind]}
            </h2>
            <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {list.map((c) => (
                <li key={c.id} className="cz-tile" data-locked={c.disabled} style={{ ['--rar' as string]: RARITY_STYLE[c.rarity].glow }}>
                  <span className="flex items-center gap-2">
                    <span className="cz-swatch !size-5" style={{ background: c.tint }} aria-hidden="true" />
                    <span className="text-sm font-medium">{c.label}</span>
                  </span>
                  <span className="text-xs text-dim">
                    {RARITY_STYLE[c.rarity].label}
                    {c.secret ? ' · secret' : ''}
                  </span>
                  <span className="text-xs text-muted">{c.condition}</span>
                  <span className="text-xs text-dim">
                    Équipé par {c.equippedBy} membre{c.equippedBy > 1 ? 's' : ''}
                    {c.disabled ? ' · retiré' : ''}
                  </span>
                  {canManage &&
                    (pending === c.id ? (
                      <span className="mt-auto flex flex-wrap gap-2">
                        <button type="button" className="btn btn-primary min-h-11 text-sm" disabled={busy} onClick={() => void toggle(c)}>
                          {c.disabled ? 'Confirmer le rétablissement' : 'Confirmer le retrait'}
                        </button>
                        <button type="button" className="btn min-h-11 text-sm" onClick={() => setPending(null)}>
                          Annuler
                        </button>
                      </span>
                    ) : (
                      <button type="button" className="btn mt-auto min-h-11 text-sm" onClick={() => setPending(c.id)}>
                        {c.disabled ? 'Rétablir' : 'Retirer du catalogue'}
                      </button>
                    ))}
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      <section aria-labelledby="ia-unused" className="space-y-2">
        <h2 id="ia-unused" className="sec-title">
          Jamais équipés
        </h2>
        {data.unused.length ? (
          <p className="text-sm text-dim">{data.unused.join(' · ')}</p>
        ) : (
          <p className="text-sm text-dim">Chaque élément est porté par au moins un membre.</p>
        )}
      </section>
    </div>
  );
}
