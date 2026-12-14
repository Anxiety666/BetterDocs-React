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
      <dl className="grid grid-cols-3 gap-3">
        <div>
          <dt className="text-xs text-dim">Rapporté</dt>
          <dd className="mt-1 text-lg font-semibold sm:text-xl">
            <Amount value={d.summary.earned} />
          </dd>
        </div>
        <div>
          <dt className="text-xs text-dim">Dépensé</dt>
          <dd className="mt-1 text-lg font-semibold sm:text-xl">
            <Amount value={d.summary.spent} />
          </dd>
        </div>
        <div>
          <dt className="text-xs text-dim">Net</dt>
          <dd className="mt-1 text-lg font-semibold sm:text-xl">
            <NetAmount value={d.summary.net} />
          </dd>
        </div>
      </dl>
      <p className="text-xs text-muted">Argent virtuel du jeu, d’après les transactions saisies : ce n’est pas la caisse du clan.</p>
    </section>
  );
}
