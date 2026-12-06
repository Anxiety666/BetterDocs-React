'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/client-api';
import { formatDate } from '@/lib/format';
import { useFeedback } from './feedback';
import { Icon } from './icons';
import { ErrorBox, Loading } from './ui/states';

interface CommandRow {
  name: string;
  description: string;
  usage: string;
  writes: boolean;
  shareable: boolean;
  requires: { key: string; label: string }[];
  setting: { enabled: boolean; allowPublic: boolean; version: number; updatedAt: string | null };
}
interface Registration {
  status: 'never' | 'ok' | 'error';
  registeredAt: string | null;
  requestedAt: string | null;
  commandCount: number;
  lastError: string | null;
  pending: boolean;
}
interface Snapshot {
  canManage: boolean;
  registration: Registration;
  commands: CommandRow[];
}

const STATUS: Record<Registration['status'], { text: string; cls: string }> = {
  ok: { text: 'Commandes enregistrées sur le serveur', cls: 'border-ok/40 text-ok' },
  error: { text: 'Enregistrement en échec', cls: 'border-crimson/50 text-crimson' },
  never: { text: 'Pas encore enregistrées', cls: 'border-gold/40 text-gold' },
};

/**
 * Commandes Discord du clan : activer, désactiver, autoriser la publication dans un salon, réinstaller. Les droits d'utilisation
 * des commandes ne sont PAS réglés ici : ce sont ceux des rôles (matrice de permissions) ; une commande ne donne jamais plus de
 * droits que le site.
 */
export function DiscordCommandsAdmin({ csrfToken }: { csrfToken: string }) {
  const fb = useFeedback();
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await api<Snapshot>('/api/admin/discord-commands', csrfToken);
    if (r.ok) {
      setError(null);
      setSnap(r.data);
    } else setError(r.message);
  }, [csrfToken]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function patch(c: CommandRow, change: { enabled?: boolean; allowPublic?: boolean }) {
    if (busy) return;
    if (change.allowPublic === true) {
      const ok = await fb.confirm({
        title: `Autoriser la publication de /${c.name} ?`,
        message:
          'Les membres qui ont accès à cette commande pourront choisir de publier sa réponse dans un salon, visible de tous ses lecteurs. Les données financières cessent alors d’être privées pour cette publication.',
        confirmLabel: 'Autoriser',
        danger: true,
      });
      if (!ok) return;
    }
    setBusy(c.name);
    const r = await api<Snapshot>(`/api/admin/discord-commands/${c.name}`, csrfToken, {
      method: 'PATCH',
      json: { ...change, expectedVersion: c.setting.version },
    });
    setBusy(null);
    if (r.ok) {
      setSnap(r.data);
      fb.success('Réglage enregistré. Le bot met à jour les commandes sur le serveur en moins d’une minute.');
    } else {
      if (r.status === 409) void load();
      fb.error(r.message);
    }
  }

  async function reinstall() {
    if (busy) return;
    setBusy('reinstall');
    const r = await api<Snapshot>('/api/admin/discord-commands/reinstall', csrfToken, { method: 'POST', json: {} });
    setBusy(null);
    if (r.ok) {
      setSnap(r.data);
      fb.success('Réinstallation demandée : le bot réenregistre les commandes en moins d’une minute.');
    } else fb.error(r.message);
  }

  return (
    <section aria-labelledby="dc-titre" className="card mt-6 space-y-4 p-6">
      <div>
        <h2 id="dc-titre" className="eyebrow">
          Commandes Discord
        </h2>
        <p className="mt-2 text-sm text-dim">
          Le bot enregistre ces commandes automatiquement sur le serveur configuré. Chaque utilisation est vérifiée en direct avec les mêmes
          rôles et les mêmes permissions que le site ; les réponses financières sont privées (visibles de vous seul) sauf publication
          explicitement autorisée ci-dessous.
        </p>
      </div>
      {error && <ErrorBox message={error} onRetry={() => void load()} />}
      {!snap && !error && <Loading label="Chargement des commandes…" />}
      {snap && (
        <>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span className={`rounded-full border px-2 py-0.5 text-xs ${STATUS[snap.registration.status].cls}`}>
              {STATUS[snap.registration.status].text}
            </span>
            {snap.registration.pending && <span className="text-xs text-dim">Mise à jour en attente du bot…</span>}
            {snap.registration.registeredAt && (
              <span className="text-xs text-dim">
                Dernier enregistrement {formatDate(snap.registration.registeredAt)} · {snap.registration.commandCount} commande(s)
              </span>
            )}
            {snap.canManage && (
              <button type="button" className="btn btn-ghost ml-auto" disabled={busy !== null} onClick={() => void reinstall()}>
                <Icon name="refresh" className="size-4" /> {busy === 'reinstall' ? 'Demande…' : 'Réinstaller les commandes'}
              </button>
            )}
          </div>
          {snap.registration.lastError && (
            <p role="alert" className="rounded-md border border-crimson/50 p-3 text-sm text-crimson">
              {snap.registration.lastError}
            </p>
          )}
          <ul className="space-y-2">
            {snap.commands.map((c) => (
              <li key={c.name} className="rounded-lg border border-line p-4 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold">
                      <code>/{c.name}</code>
                      {c.writes && (
                        <span className="ml-2 rounded-full border border-gold/40 px-2 py-0.5 text-xs font-normal text-gold">
                          écriture · confirmation
                        </span>
                      )}
                    </p>
                    <p className="mt-1 text-dim">{c.description}</p>
                    <p className="mt-1 text-xs text-dim">
                      Droits exigés : {c.requires.length > 0 ? c.requires.map((r) => r.label).join(' + ') : 'être membre du serveur'}
                    </p>
                  </div>
                  <div className="flex flex-col gap-2">
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={c.setting.enabled}
                        disabled={!snap.canManage || busy !== null}
                        onChange={(e) => void patch(c, { enabled: e.target.checked })}
                      />
                      <span>Activée</span>
                    </label>
                    {c.shareable ? (
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={c.setting.allowPublic}
                          disabled={!snap.canManage || busy !== null || !c.setting.enabled}
                          onChange={(e) => void patch(c, { allowPublic: e.target.checked })}
                        />
                        <span>Publication autorisée</span>
                      </label>
                    ) : (
                      <span className="text-xs text-dim">Toujours privée</span>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
          {!snap.canManage && <p className="text-sm text-dim">Lecture seule : vos rôles ne permettent pas de modifier les commandes.</p>}
        </>
      )}
    </section>
  );
}
