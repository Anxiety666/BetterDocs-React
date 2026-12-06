'use client';

import { useCallback, useEffect, useState } from 'react';
import type { TreasuryRolesState } from '@robrun/core';
import { api } from '@/lib/client-api';
import { Icon } from './icons';
import { ErrorBox, Loading } from './ui/states';

type Status = 'applied' | 'unchanged' | 'absent' | 'managed' | 'hierarchy' | 'elevation' | 'self_impact' | 'incompatible';
interface Result {
  id: string;
  label: string;
  status: Status;
  added: string[];
}
interface Applied {
  roles: Result[];
  founderTemplate: 'updated' | 'unchanged' | 'conflict' | 'elevation' | 'skipped';
}
interface Group {
  permissions: { key: string; label: string }[];
}

const STATUS_TEXT: Record<Status, string> = {
  applied: 'Droits de trésorerie ajoutés.',
  unchanged: 'Déjà à jour : rien à ajouter.',
  absent: 'Ce rôle n’existe pas sur le serveur Discord configuré : rien n’a été appliqué.',
  managed: 'Rôle géré par une intégration Discord : refusé.',
  hierarchy: 'Refusé : ce rôle est placé au-dessus de votre rôle le plus élevé.',
  elevation: 'Refusé : vous ne détenez pas vous-même toutes ces permissions.',
  self_impact: 'Refusé : cette modification affecterait vos propres accès.',
  incompatible: 'Refusé : permissions incompatibles.',
};
const FOUNDER_TEXT = {
  updated: 'Modèle Fondateur complété.',
  unchanged: 'Modèle Fondateur déjà complet.',
  conflict: 'Le modèle Fondateur a été modifié entre-temps : rechargez puis réessayez.',
  elevation: 'Refusé : vous ne détenez pas vous-même ces permissions.',
  skipped: '',
} as const;

/**
 * Attribution EXPLICITE des droits de trésorerie (phase 5) aux rôles Capitaine et Officier, et complément du modèle Fondateur.
 * Rien n'est appliqué tout seul ; le rôle Recrue n'est jamais élargi.
 */
export function TreasuryRolesAdmin({ csrfToken, groups, onApplied }: { csrfToken: string; groups: Group[]; onApplied: () => void }) {
  const [state, setState] = useState<TreasuryRolesState | null>(null);
  const [applied, setApplied] = useState<Applied | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const label = (k: string) => groups.flatMap((g) => g.permissions).find((p) => p.key === k)?.label ?? k;

  const load = useCallback(async () => {
    const r = await api<{ state: TreasuryRolesState }>('/api/admin/treasury-roles', csrfToken);
    if (r.ok) {
      setError(null);
      setState(r.data.state);
    } else setError(r.message);
  }, [csrfToken]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function apply() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const r = await api<{ result: Applied; state: TreasuryRolesState }>('/api/admin/treasury-roles', csrfToken, {
      method: 'POST',
      json: { confirm: true, includeFounderTemplate: true },
    });
    setBusy(false);
    setConfirming(false);
    if (r.ok) {
      setApplied(r.data.result);
      setState(r.data.state);
      onApplied();
    } else setError(r.message);
  }

  const todo = Boolean(state && (state.roles.some((r) => r.inGuild && r.missing.length > 0) || state.founderTemplate.missing.length > 0));
  return (
    <section aria-labelledby="treroles-titre" className="space-y-4">
      <div>
        <h2 id="treroles-titre" className="text-lg font-black uppercase tracking-wide">
          Droits de trésorerie (banque du clan)
        </h2>
        <p className="mt-1 text-sm text-dim">
          Cinq permissions indépendantes : voir la banque, voir son historique, enregistrer, corriger, et rapprocher/initialiser la caisse.
          Après votre confirmation, les rôles <strong className="text-fg">Capitaine</strong> et{' '}
          <strong className="text-fg">Officier</strong> reçoivent la consultation, l’historique, l’enregistrement et la correction (pas le
          rapprochement), et le modèle <strong className="text-fg">Fondateur</strong> reçoit les cinq. Le rôle{' '}
          <strong className="text-fg">Recrue</strong> n’est jamais élargi : elle garde sa lecture seule des finances des joueurs. Rien n’est
          appliqué automatiquement.
        </p>
      </div>
      {error && <ErrorBox message={error} onRetry={() => void load()} />}
      {!state && !error && <Loading label="Vérification des rôles sur le serveur Discord…" />}
      {state && (
        <>
          <ul className="space-y-2">
            {state.roles.map((r) => {
              const res = applied?.roles.find((x) => x.id === r.id);
              return (
                <li key={r.id} className="card p-4 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold">
                      {r.label}
                      {r.discordName && <span className="ml-2 font-normal text-dim">(rôle Discord « {r.discordName} »)</span>}
                    </p>
                    {r.inGuild ? (
                      r.missing.length === 0 ? (
                        <span className="rounded-full border border-ok/40 px-2 py-0.5 text-xs text-ok">À jour</span>
                      ) : (
                        <span className="rounded-full border border-gold/40 px-2 py-0.5 text-xs text-gold">
                          {r.missing.length} permission{r.missing.length > 1 ? 's' : ''} manquante{r.missing.length > 1 ? 's' : ''}
                        </span>
                      )
                    ) : (
                      <span className="rounded-full border border-crimson/40 px-2 py-0.5 text-xs text-crimson">
                        Absent du serveur configuré
                      </span>
                    )}
                  </div>
                  {r.inGuild && r.missing.length > 0 && (
                    <p className="mt-2 text-xs text-dim">À ajouter : {r.missing.map(label).join(', ')}.</p>
                  )}
                  {res && (
                    <p role="status" className="mt-2 text-xs">
                      {STATUS_TEXT[res.status]}
                    </p>
                  )}
                </li>
              );
            })}
            <li className="card p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold">Modèle Fondateur</p>
                {state.founderTemplate.missing.length === 0 ? (
                  <span className="rounded-full border border-ok/40 px-2 py-0.5 text-xs text-ok">Complet</span>
                ) : (
                  <span className="rounded-full border border-gold/40 px-2 py-0.5 text-xs text-gold">
                    {state.founderTemplate.missing.length} permission{state.founderTemplate.missing.length > 1 ? 's' : ''} manquante
                    {state.founderTemplate.missing.length > 1 ? 's' : ''}
                  </span>
                )}
              </div>
              {state.founderTemplate.missing.length > 0 && (
                <p className="mt-2 text-xs text-dim">À ajouter : {state.founderTemplate.missing.map(label).join(', ')}.</p>
              )}
              {applied && applied.founderTemplate !== 'skipped' && (
                <p role="status" className="mt-2 text-xs">
                  {FOUNDER_TEXT[applied.founderTemplate]}
                </p>
              )}
            </li>
            {state.recruitHolds.length > 0 && (
              <li className="card border-crimson/40 p-4 text-sm">
                <p className="font-semibold text-crimson">
                  <Icon name="alert" className="mr-1 inline size-4" /> La Recrue porte déjà des droits de trésorerie
                </p>
                <p className="mt-1 text-xs text-dim">
                  {state.recruitHolds.map(label).join(', ')}. Ce n’est pas prévu : utilisez le panneau « Recrue » ci-dessus (retrait des
                  permissions incompatibles) pour revenir à la lecture seule des finances des joueurs.
                </p>
              </li>
            )}
          </ul>
          {todo && !confirming && (
            <button type="button" className="btn btn-primary" onClick={() => setConfirming(true)}>
              Accorder ces droits de trésorerie…
            </button>
          )}
          {confirming && (
            <div className="card space-y-3 border-gold/40 p-4 text-sm" role="alertdialog" aria-labelledby="treroles-confirm">
              <p id="treroles-confirm" className="font-semibold">
                Confirmez-vous l’attribution des droits de trésorerie ?
              </p>
              <ul className="list-disc space-y-1 pl-5 text-dim">
                {state.roles
                  .filter((r) => r.inGuild && r.missing.length > 0)
                  .map((r) => (
                    <li key={r.id}>
                      {r.label} : ajout de {r.missing.map(label).join(', ')}.
                    </li>
                  ))}
                {state.founderTemplate.missing.length > 0 && (
                  <li>Modèle Fondateur : ajout de {state.founderTemplate.missing.map(label).join(', ')}.</li>
                )}
              </ul>
              <p className="text-dim">
                Rien n’est retiré. Ces droits donnent accès à des données financières du clan et à l’écriture dans la caisse.
              </p>
              <div className="flex flex-wrap gap-3">
                <button type="button" className="btn" onClick={() => setConfirming(false)} disabled={busy}>
                  Annuler
                </button>
                <button type="button" className="btn btn-primary" onClick={() => void apply()} disabled={busy}>
                  {busy ? 'Application…' : 'Confirmer et appliquer'}
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
