'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/client-api';
import { Icon } from './icons';
import { ErrorBox, Loading } from './ui/states';

interface RoleState {
  id: string;
  label: string;
  discordName: string | null;
  inGuild: boolean;
  missing: string[];
}
interface Result {
  id: string;
  label: string;
  status: 'applied' | 'unchanged' | 'absent' | 'managed' | 'hierarchy' | 'elevation' | 'self_impact';
  added: string[];
}
interface Group {
  permissions: { key: string; label: string }[];
}

const STATUS_TEXT: Record<Result['status'], string> = {
  applied: 'Permissions financières ajoutées.',
  unchanged: 'Déjà à jour : rien à ajouter.',
  absent: 'Ce rôle n’existe pas sur le serveur Discord configuré : rien n’a été appliqué.',
  managed: 'Rôle géré par une intégration Discord : refusé.',
  hierarchy: 'Refusé : ce rôle est placé au-dessus de votre rôle le plus élevé.',
  elevation: 'Refusé : vous ne détenez pas vous-même toutes ces permissions.',
  self_impact: 'Refusé : cette modification affecterait vos propres accès.',
};

/**
 * Rôles Discord RÉELS du clan autorisés à gérer les finances (Capitaine, Officier — identifiés uniquement par leur identifiant).
 * Rien n'est appliqué tout seul : le fondateur vérifie ici que les rôles existent sur le serveur configuré, puis applique.
 */
export function FinanceRolesAdmin({ csrfToken, groups, onApplied }: { csrfToken: string; groups: Group[]; onApplied: () => void }) {
  const [roles, setRoles] = useState<RoleState[] | null>(null);
  const [results, setResults] = useState<Result[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const label = (k: string) => groups.flatMap((g) => g.permissions).find((p) => p.key === k)?.label ?? k;

  const load = useCallback(async () => {
    const r = await api<{ roles: RoleState[] }>('/api/admin/finance-roles', csrfToken);
    if (r.ok) {
      setError(null);
      setRoles(r.data.roles);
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
    const r = await api<{ results: Result[]; roles: RoleState[] }>('/api/admin/finance-roles', csrfToken, { method: 'POST', json: {} });
    setBusy(false);
    if (r.ok) {
      setResults(r.data.results);
      setRoles(r.data.roles);
      onApplied();
    } else setError(r.message);
  }

  const todo = roles?.some((r) => r.inGuild && r.missing.length > 0) ?? false;
  return (
    <section aria-labelledby="finroles-titre" className="space-y-4">
      <div>
        <h2 id="finroles-titre" className="text-lg font-black uppercase tracking-wide">
          Gestion financière : Capitaine et Officier
        </h2>
        <p className="mt-1 text-sm text-dim">
          Les rôles Discord <strong className="text-fg">Capitaine</strong> et <strong className="text-fg">Officier</strong> du clan
          reçoivent exactement les mêmes permissions financières (consulter, enregistrer et corriger l’argent rapporté et dépensé). Aucune
          permission d’administration du site n’est accordée, et rien n’est appliqué automatiquement : la présence de chaque rôle sur le
          serveur configuré est vérifiée en direct avant toute application.
        </p>
      </div>
      {error && <ErrorBox message={error} onRetry={() => void load()} />}
      {!roles && !error && <Loading label="Vérification des rôles sur le serveur Discord…" />}
      {roles && (
        <ul className="space-y-2">
          {roles.map((r) => {
            const res = results?.find((x) => x.id === r.id);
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
                <p className="mt-1 break-all text-xs text-dim">Identifiant : {r.id}</p>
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
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn btn-primary" disabled={busy || !roles || !todo} onClick={() => void apply()}>
          <Icon name="check" className="size-4" /> {busy ? 'Application…' : 'Appliquer les permissions financières'}
        </button>
        <button type="button" className="btn" disabled={busy} onClick={() => void load()}>
          <Icon name="refresh" className="size-4" /> Revérifier
        </button>
      </div>
    </section>
  );
}
