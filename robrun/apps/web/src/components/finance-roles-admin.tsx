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
type Status = 'applied' | 'unchanged' | 'absent' | 'managed' | 'hierarchy' | 'elevation' | 'self_impact' | 'incompatible';
interface Result {
  id: string;
  label: string;
  status: Status;
  added: string[];
  removed?: string[];
}
interface RecruitState extends RoleState {
  expected: string[];
  incompatible: string[];
}
interface Group {
  permissions: { key: string; label: string }[];
}

const STATUS_TEXT: Record<Status, string> = {
  applied: 'Permissions financières ajoutées.',
  unchanged: 'Déjà à jour : rien à ajouter.',
  absent: 'Ce rôle n’existe pas sur le serveur Discord configuré : rien n’a été appliqué.',
  managed: 'Rôle géré par une intégration Discord : refusé.',
  hierarchy: 'Refusé : ce rôle est placé au-dessus de votre rôle le plus élevé.',
  elevation: 'Refusé : vous ne détenez pas vous-même toutes ces permissions.',
  self_impact: 'Refusé : cette modification affecterait vos propres accès.',
  incompatible: 'Refusé : ce rôle porte des permissions incompatibles avec la lecture seule. Cochez leur retrait pour continuer.',
};

/**
 * Rôles Discord RÉELS du clan autorisés à gérer les finances (Capitaine, Officier — identifiés uniquement par leur identifiant).
 * Rien n'est appliqué tout seul : le fondateur vérifie ici que les rôles existent sur le serveur configuré, puis applique.
 */
export function FinanceRolesAdmin({ csrfToken, groups, onApplied }: { csrfToken: string; groups: Group[]; onApplied: () => void }) {
  const [roles, setRoles] = useState<RoleState[] | null>(null);
  const [recruit, setRecruit] = useState<RecruitState | null>(null);
  const [results, setResults] = useState<Result[] | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [removeIncompatible, setRemoveIncompatible] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const label = (k: string) => groups.flatMap((g) => g.permissions).find((p) => p.key === k)?.label ?? k;

  const load = useCallback(async () => {
    const r = await api<{ roles: RoleState[]; recruit: RecruitState }>('/api/admin/finance-roles', csrfToken);
    if (r.ok) {
      setError(null);
      setRoles(r.data.roles);
      setRecruit(r.data.recruit);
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
    const collected: Result[] = [];
    let failure: string | null = null;
    if (managersTodo) {
      const r = await api<{ results: Result[]; roles: RoleState[]; recruit: RecruitState }>('/api/admin/finance-roles', csrfToken, {
        method: 'POST',
        json: {},
      });
      if (r.ok) {
        collected.push(...r.data.results);
        setRoles(r.data.roles);
        setRecruit(r.data.recruit);
      } else failure = r.message;
    }
    if (!failure && recruitTodo) {
      const r = await api<{ result: Result; roles: RoleState[]; recruit: RecruitState }>('/api/admin/recruit-role', csrfToken, {
        method: 'POST',
        json: { confirm: true, removeIncompatible },
      });
      if (r.ok) {
        collected.push(r.data.result);
        setRoles(r.data.roles);
        setRecruit(r.data.recruit);
      } else failure = r.message;
    }
    setBusy(false);
    setConfirming(false);
    setResults(collected);
    if (failure) setError(failure);
    else onApplied();
  }

  const managersTodo = roles?.some((r) => r.inGuild && r.missing.length > 0) ?? false;
  const recruitBlocked = Boolean(recruit && recruit.incompatible.length > 0 && !removeIncompatible);
  const recruitTodo = Boolean(recruit?.inGuild && (recruit.missing.length > 0 || recruit.incompatible.length > 0) && !recruitBlocked);
  const todo = managersTodo || recruitTodo;
  return (
    <section aria-labelledby="finroles-titre" className="space-y-4">
      <div>
        <h2 id="finroles-titre" className="text-lg font-black uppercase tracking-wide">
          Rôles financiers : Capitaine, Officier et Recrue
        </h2>
        <p className="mt-1 text-sm text-dim">
          Les rôles Discord <strong className="text-fg">Capitaine</strong> et <strong className="text-fg">Officier</strong> du clan
          reçoivent exactement les mêmes permissions financières (consulter, enregistrer et corriger l’argent rapporté et dépensé). Aucune
          permission d’administration du site n’est accordée, et rien n’est appliqué automatiquement : la présence de chaque rôle sur le
          serveur configuré est vérifiée en direct avant toute application. Le rôle <strong className="text-fg">Recrue</strong> est en{' '}
          <strong className="text-fg">lecture seule</strong> : il consulte les finances du clan mais ne peut rien enregistrer, corriger ni
          annuler. Les droits s’additionnent : un membre cumulant Recrue et Capitaine/Officier garde tous les droits de ce dernier.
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
      {recruit && (
        <div className="card p-4 text-sm" data-testid="recruit-role">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold">
              {recruit.label}
              <span className="ml-2 font-normal text-dim">(lecture seule)</span>
              {recruit.discordName && <span className="ml-2 font-normal text-dim">(rôle Discord « {recruit.discordName} »)</span>}
            </p>
            {recruit.inGuild ? (
              recruit.missing.length === 0 && recruit.incompatible.length === 0 ? (
                <span className="rounded-full border border-ok/40 px-2 py-0.5 text-xs text-ok">À jour</span>
              ) : (
                <span className="rounded-full border border-gold/40 px-2 py-0.5 text-xs text-gold">À configurer</span>
              )
            ) : (
              <span className="rounded-full border border-crimson/40 px-2 py-0.5 text-xs text-crimson">Absent du serveur configuré</span>
            )}
          </div>
          <p className="mt-1 break-all text-xs text-dim">Identifiant : {recruit.id}</p>
          <p className="mt-2 text-xs text-dim">Permissions prévues : {recruit.expected.map(label).join(', ')}.</p>
          {recruit.inGuild && recruit.missing.length > 0 && (
            <p className="mt-1 text-xs text-dim">À ajouter : {recruit.missing.map(label).join(', ')}.</p>
          )}
          {recruit.inGuild && recruit.incompatible.length > 0 && (
            <div role="alert" className="mt-2 rounded-lg border border-crimson/40 p-3 text-xs">
              <p className="font-semibold text-crimson">Permissions incompatibles avec la lecture seule déjà attribuées à ce rôle :</p>
              <p className="mt-1">{recruit.incompatible.map(label).join(', ')}.</p>
              <label className="mt-2 flex items-start gap-2">
                <input
                  type="checkbox"
                  checked={removeIncompatible}
                  onChange={(e) => setRemoveIncompatible(e.target.checked)}
                  className="mt-0.5"
                />
                <span>Retirer ces permissions du rôle Recrue lors de l’application (confirmation requise).</span>
              </label>
            </div>
          )}
          {results?.find((x) => x.id === recruit.id) && (
            <p role="status" className="mt-2 text-xs">
              {STATUS_TEXT[results.find((x) => x.id === recruit.id)!.status]}
            </p>
          )}
        </div>
      )}
      {confirming && (
        <div role="alertdialog" aria-labelledby="finroles-confirm" className="card space-y-2 border-gold/50 p-4 text-sm">
          <p id="finroles-confirm" className="font-semibold">
            Confirmer l’application des permissions ?
          </p>
          <ul className="list-disc space-y-1 pl-5 text-xs text-dim">
            {roles
              ?.filter((r) => r.inGuild && r.missing.length > 0)
              .map((r) => (
                <li key={r.id}>
                  <strong className="text-fg">{r.label}</strong> : ajout de {r.missing.map(label).join(', ')}.
                </li>
              ))}
            {recruitTodo && recruit && (
              <li>
                <strong className="text-fg">Recrue</strong> (lecture seule) : ajout de{' '}
                {recruit.missing.length ? recruit.missing.map(label).join(', ') : 'rien'}
                {removeIncompatible && recruit.incompatible.length > 0 ? `, retrait de ${recruit.incompatible.map(label).join(', ')}` : ''}.
              </li>
            )}
            {recruitBlocked && recruit?.inGuild && (
              <li>
                <strong className="text-fg">Recrue</strong> : non modifiée (permissions incompatibles à retirer d’abord).
              </li>
            )}
          </ul>
          <p className="text-xs text-dim">
            Les rôles absents du serveur configuré ne sont pas modifiés. Les permissions existantes des autres rôles restent inchangées.
          </p>
          <div className="flex flex-wrap gap-3">
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void apply()}>
              <Icon name="check" className="size-4" /> {busy ? 'Application…' : 'Confirmer l’application'}
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => setConfirming(false)}>
              Annuler
            </button>
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy || !roles || !todo || confirming}
          onClick={() => setConfirming(true)}
        >
          <Icon name="check" className="size-4" /> Appliquer les permissions financières
        </button>
        <button type="button" className="btn" disabled={busy} onClick={() => void load()}>
          <Icon name="refresh" className="size-4" /> Revérifier
        </button>
      </div>
    </section>
  );
}
