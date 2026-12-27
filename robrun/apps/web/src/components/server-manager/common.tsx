'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { api } from '@/lib/client-api';
import { Icon, type IconName } from '../icons';
import { ErrorBox, Loading } from '../ui/states';

/** Outils communs des panneaux du SERVER MANAGER : appels d'API (CSRF, clé d'idempotence), chargement et états. */
export const BASE = '/api/admin/manager';

/** Clé d'idempotence (16–64 caractères) : une par intention de l'utilisateur, réutilisée en cas de nouvel essai du même clic. */
export function newKey(): string {
  return `k${crypto.randomUUID().replace(/-/g, '')}`.slice(0, 40);
}

export interface Failure {
  message: string;
  code: string | null;
  status: number;
}

export function useManagerApi(csrf: string) {
  const get = useCallback(
    async <T,>(action: string, params: Record<string, string | number | undefined> = {}) => {
      const qs = new URLSearchParams(Object.entries(params).flatMap(([k, v]) => (v === undefined || v === '' ? [] : [[k, String(v)]])));
      return api<T>(`${BASE}/${action}${qs.size ? `?${qs.toString()}` : ''}`, csrf);
    },
    [csrf],
  );
  const post = useCallback(
    async <T,>(action: string, json: unknown) => api<T>(`${BASE}/${action}`, csrf, { method: 'POST', json }),
    [csrf],
  );
  return { get, post };
}

/** Charge une ressource au montage et à la demande ; erreurs en clair, jamais de valeur inventée. */
export function useLoad<T>(
  load: () => Promise<{ ok: true; data: T } | { ok: false; message: string; status: number; code: string | null }>,
  deps: unknown[],
) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<Failure | null>(null);
  const [loading, setLoading] = useState(true);
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });
  const reload = useCallback(async () => {
    setLoading(true);
    const r = await loadRef.current();
    if (r.ok) {
      setData(r.data);
      setError(null);
    } else setError({ message: r.message, code: r.code, status: r.status });
    setLoading(false);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- chargement des données au montage / au changement de paramètre
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `deps` pilote le rechargement
  }, deps);
  return { data, error, loading, reload, setData };
}

export function Async<T>({
  state,
  children,
  empty,
}: {
  state: { data: T | null; error: Failure | null; loading: boolean; reload: () => Promise<void> };
  children: (data: T) => ReactNode;
  empty?: ReactNode;
}) {
  if (state.loading && !state.data) return <Loading />;
  if (state.error) return <ErrorBox message={state.error.message} onRetry={() => void state.reload()} />;
  if (!state.data) return <>{empty ?? null}</>;
  return <>{children(state.data)}</>;
}

export function PanelHead({ icon, title, hint, actions }: { icon: IconName; title: string; hint: string; actions?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="flex items-start gap-3">
        <span
          className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg border border-line bg-panel text-dim"
          aria-hidden="true"
        >
          <Icon name={icon} className="size-4" />
        </span>
        <div>
          <h2 className="text-lg font-display font-medium">{title}</h2>
          <p className="mt-0.5 max-w-prose text-sm text-dim">{hint}</p>
        </div>
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

/** Jauge de risque affichée par la forme ET le texte (jamais la couleur seule). */
export function RiskBadge({ level }: { level: 'normal' | 'sensible' | 'critique' | 'eleve' }) {
  const text = level === 'normal' ? 'Courant' : level === 'sensible' ? 'Sensible' : level === 'critique' ? 'Critique' : 'Élevé';
  const mark = level === 'normal' ? '○' : level === 'sensible' ? '◐' : '●';
  return (
    <span className={`chip ${level === 'normal' ? '' : level === 'sensible' ? 'text-gold' : 'text-signal'}`}>
      <span aria-hidden="true">{mark}</span> {text}
    </span>
  );
}

export const hexColor = (n: number): string => (n === 0 ? 'transparent' : `#${n.toString(16).padStart(6, '0')}`);
export const dateFr = (iso: string): string =>
  new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Paris' }).format(new Date(iso));

/** Case de sélection de salon (liste fournie par l'API : jamais d'identifiant saisi à la main). */
export function ChannelSelect({
  id,
  value,
  onChange,
  channels,
  kinds,
  allowNone = true,
  label,
}: {
  id: string;
  value: string | null;
  onChange: (v: string | null) => void;
  channels: { id: string; name: string; kind: string }[];
  kinds: string[];
  allowNone?: boolean;
  label?: string;
}) {
  return (
    <select id={id} aria-label={label} className="input" value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
      {allowNone && <option value="">— aucun —</option>}
      {channels
        .filter((c) => kinds.includes(c.kind))
        .map((c) => (
          <option key={c.id} value={c.id}>
            {c.kind === 'category' ? '▾ ' : c.kind === 'voice' ? '♪ ' : '# '}
            {c.name}
          </option>
        ))}
    </select>
  );
}

export interface RoleLite {
  id: string;
  name: string;
  color: number;
  position: number;
  isEveryone: boolean;
  managed: boolean;
}
export interface ChannelLite {
  id: string;
  name: string;
  kind: string;
  parentId: string | null;
  position: number;
}

export function RoleChips({
  roles,
  selected,
  onToggle,
  max,
  readOnly = false,
}: {
  roles: RoleLite[];
  selected: string[];
  onToggle: (id: string) => void;
  max?: number;
  readOnly?: boolean;
}) {
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Rôles">
      {roles
        .filter((r) => !r.isEveryone && !r.managed)
        .map((r) => {
          const on = selected.includes(r.id);
          return (
            <button
              key={r.id}
              type="button"
              aria-pressed={on}
              disabled={readOnly || (!on && max !== undefined && selected.length >= max)}
              onClick={() => onToggle(r.id)}
              className={`chip ${on ? 'ring-1 ring-gold' : 'opacity-80'}`}
            >
              <span className="size-2.5 rounded-full border border-line" style={{ background: hexColor(r.color) }} aria-hidden="true" />
              {on && <span aria-hidden="true">✓ </span>}
              {r.name}
            </button>
          );
        })}
    </div>
  );
}

/** Rôles et salons du serveur pour les formulaires (lecture seule, une seule fois par panneau). */
export function useGuildLists(csrf: string, wantRoles: boolean, wantChannels: boolean) {
  const { get } = useManagerApi(csrf);
  const roles = useLoad(async () => {
    if (!wantRoles) return { ok: true as const, data: { roles: [] as RoleLite[] } };
    return get<{ roles: RoleLite[] }>('roles/list');
  }, [wantRoles]);
  const channels = useLoad(async () => {
    if (!wantChannels) return { ok: true as const, data: { channels: [] as ChannelLite[] } };
    return get<{ channels: ChannelLite[] }>('channels/list');
  }, [wantChannels]);
  return { roles: roles.data?.roles ?? [], channels: channels.data?.channels ?? [], ready: !roles.loading && !channels.loading };
}
