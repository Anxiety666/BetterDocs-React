'use client';

import { useState } from 'react';
import { api } from '@/lib/client-api';
import { useFeedback } from '../feedback';
import { useGet } from './command-shared';

interface Item {
  /** Identifiant d'une fiche de l'encyclopédie (slug) : résolu vers le catalogue central côté serveur, jamais par le nom. */
  slug: string;
  label: string;
  quantity?: number;
}
interface Ev {
  id: string;
  title: string;
  startsAt: string;
  canManage: boolean;
}
interface PlanData {
  plan: {
    version: number;
    loadout: { assetId: string; label: string; quantity: number; perMember: boolean; alternative: string | null }[];
  };
}

/**
 * « Ajouter à une opération » : réutilise le plan de l'opération (équipement recommandé). Visible seulement si l'API répond
 * (droit `events.view`) ET si au moins une opération à venir est gérable par le membre ; l'écriture revérifie tout côté serveur.
 */
export function AttachToOperation({ csrfToken, items, className }: { csrfToken: string; items: Item[]; className?: string }) {
  const evs = useGet<{ events: Ev[] }>('/api/events');
  const fb = useFeedback();
  const [target, setTarget] = useState('');
  const [busy, setBusy] = useState(false);
  const mine = evs.data?.events.filter((e) => e.canManage) ?? [];
  if (mine.length === 0 || items.length === 0) return null;

  async function attach() {
    if (!target) return;
    setBusy(true);
    const resolved: { assetId: string; label: string; quantity: number }[] = [];
    for (const it of items) {
      const r = await api<{ assets: { id: string; label: string }[] }>(
        `/api/command/assets?slug=${encodeURIComponent(it.slug)}`,
        csrfToken,
      );
      const a = r.ok ? r.data.assets[0] : undefined;
      if (a) resolved.push({ assetId: a.id, label: a.label, quantity: it.quantity ?? 1 });
    }
    if (resolved.length === 0) {
      setBusy(false);
      fb.error('Cet objet n’est pas (encore) dans le catalogue central : il ne peut pas être ajouté.');
      return;
    }
    const cur = await api<PlanData>(`/api/command/operations/${target}`, csrfToken);
    if (!cur.ok) {
      setBusy(false);
      fb.error(cur.status === 404 ? 'Cette opération n’a pas encore de plan : créez-le depuis sa fiche.' : cur.message);
      return;
    }
    const loadout = cur.data.plan.loadout.map((l) => ({
      assetId: l.assetId,
      label: l.label,
      quantity: l.quantity,
      perMember: l.perMember,
      alternative: l.alternative,
    }));
    for (const r of resolved) {
      const i = loadout.findIndex((l) => l.assetId === r.assetId);
      if (i < 0) loadout.push({ ...r, perMember: true, alternative: null });
    }
    const put = await api(`/api/command/operations/${target}`, csrfToken, {
      method: 'PUT',
      json: { expectedVersion: cur.data.plan.version, loadout },
    });
    setBusy(false);
    if (put.ok) fb.success(`Ajouté à l’équipement recommandé de « ${mine.find((e) => e.id === target)?.title ?? 'l’opération'} ».`);
    else fb.error(put.message);
  }

  return (
    <div className={className ?? 'card flex flex-wrap items-end gap-2 p-3'}>
      <label className="text-sm">
        Ajouter à la préparation d’une opération
        <select className="input mt-1 block min-w-56" value={target} onChange={(e) => setTarget(e.target.value)}>
          <option value="">Choisir une opération…</option>
          {mine.map((e) => (
            <option key={e.id} value={e.id}>
              {e.title}
            </option>
          ))}
        </select>
      </label>
      <button type="button" className="btn" disabled={!target || busy} onClick={() => void attach()}>
        {items.length > 1 ? `Ajouter ${items.length} objets` : 'Ajouter'}
      </button>
      <p className="basis-full text-xs text-dim">Équipement recommandé uniquement : aucune finance n’est modifiée.</p>
    </div>
  );
}
