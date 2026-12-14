'use client';

import { useState } from 'react';
import { api } from '@/lib/client-api';

export interface PackView {
  id: string;
  label: string;
  summary: string;
  permissions: { id: string; label: string }[];
  consequences: string[];
}
interface RoleView {
  id: string;
  name: string;
  editable: boolean;
  permissions: string[];
}

/**
 * Packs recommandés pour les joueurs : jamais appliqués automatiquement. Chaque application ajoute des droits NON sensibles à UN rôle,
 * après lecture des conséquences et confirmation, par la route habituelle (hiérarchie, anti-élévation et audit côté serveur).
 */
export function RecommendedPacks({
  packs,
  roles,
  csrfToken,
  onApplied,
}: {
  packs: PackView[];
  roles: RoleView[];
  csrfToken: string;
  onApplied: () => void;
}) {
  const [pending, setPending] = useState<{ pack: string; role: string } | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function apply(pack: PackView, role: RoleView) {
    setBusy(true);
    const next = [...new Set([...role.permissions, ...pack.permissions.map((x) => x.id)])];
    const r = await api(`/api/admin/roles/${role.id}/permissions`, csrfToken, {
      method: 'PUT',
      json: { permissions: next },
    });
    setBusy(false);
    setPending(null);
    if (!r.ok) return setMsg({ ok: false, text: r.message });
    setMsg({ ok: true, text: `« ${pack.label} » ajouté au rôle ${role.name}. L’opération est journalisée.` });
    onApplied();
  }

  return (
    <section className="space-y-4" aria-labelledby="rp-title">
      <div>
        <h2 id="rp-title" className="text-xl font-display font-medium">
          Droits recommandés pour les joueurs
        </h2>
        <p className="text-sm text-dim">
          Des ensembles de droits <strong>de simple lecture</strong>, à donner aux rôles de joueurs (Recrue, Membre…) pour que l’Académie,
          l’encyclopédie et l’assistant soient utilisables sans aide. Rien n’est appliqué sans votre confirmation, rôle par rôle ; aucun
          droit financier, sensible ou d’administration n’est jamais proposé.
        </p>
      </div>
      {msg && (
        <p role="status" className={`card p-3 text-sm ${msg.ok ? 'border-ok/40' : 'border-signal/60'}`}>
          {msg.text}
        </p>
      )}
      <ul className="grid gap-4 lg:grid-cols-3">
        {packs.map((pk) => (
          <li key={pk.id} className="card space-y-3 p-4">
            <div>
              <h3 className="font-medium">{pk.label}</h3>
              <p className="text-sm text-dim">{pk.summary}</p>
              <p className="mt-1 text-xs text-dim">Ajoute : {pk.permissions.map((x) => x.label).join(', ')}</p>
            </div>
            <ul className="list-disc space-y-1 pl-5 text-xs text-dim">
              {pk.consequences.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
            <ul className="space-y-2">
              {roles.map((r) => {
                const missing = pk.permissions.filter((x) => !r.permissions.includes(x.id));
                const isPending = pending?.pack === pk.id && pending.role === r.id;
                return (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span>{r.name}</span>
                    {missing.length === 0 ? (
                      <span className="text-xs text-ok">✓ déjà accordé</span>
                    ) : !r.editable ? (
                      <span className="text-xs text-dim">non modifiable par vous</span>
                    ) : isPending ? (
                      <span className="flex gap-2">
                        <button type="button" className="btn btn-primary min-h-11" disabled={busy} onClick={() => void apply(pk, r)}>
                          Confirmer pour {r.name}
                        </button>
                        <button type="button" className="btn min-h-11" onClick={() => setPending(null)}>
                          Annuler
                        </button>
                      </span>
                    ) : (
                      <button type="button" className="btn min-h-11" onClick={() => setPending({ pack: pk.id, role: r.id })}>
                        Ajouter…
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ul>
    </section>
  );
}
