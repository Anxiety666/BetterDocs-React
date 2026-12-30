'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/client-api';
import { Amount } from './coin';
import { NetAmount } from './finance-ui';

interface Dash {
  summary: { earned: string; spent: string; net: string; contributionCount: number; expenseCount: number };
}

/**
 * Synthèse financière de la semaine pour l'accueil. Les chiffres viennent de la même route que la page Finances (droits recalculés
 * côté serveur) ; en cas de refus ou d'erreur la carte disparaît sans bruit. Ce n'est PAS la caisse du clan.
 */
export function FinanceGlance({ csrfToken }: { csrfToken: string }) {
  const [d, setD] = useState<Dash | null>(null);
  useEffect(() => {
    let alive = true;
    void api<Dash>('/api/finance/dashboard?period=week', csrfToken).then((r) => {
      if (alive && r.ok) setD(r.data);
    });
    return () => {
      alive = false;
    };
  }, [csrfToken]);
  if (!d) return null;
  return (
    <section className="tile" data-u="clan" aria-labelledby="dh-fin">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="dh-fin" className="display text-xl">
          Finances des 7 derniers jours
        </h2>
        <Link href="/finances" className="inline-flex min-h-11 items-center text-sm u-text">
          Le bilan complet
        </Link>
      </div>
      <dl className="divide-y divide-line text-sm">
        {(
          [
            ['Rapporté', <Amount key="e" value={d.summary.earned} />],
            ['Dépensé', <Amount key="s" value={d.summary.spent} />],
            ['Net', <NetAmount key="n" value={d.summary.net} />],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between gap-3 py-2">
            <dt className="text-dim">{label}</dt>
            <dd className="text-lg font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-muted">Argent virtuel du jeu, d’après les transactions saisies : ce n’est pas la caisse du clan.</p>
    </section>
  );
}
