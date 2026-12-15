'use client';

import { useMemo, useState } from 'react';

export interface WeaponRow {
  slug: string;
  name: string;
  damage: number | null;
  pellets: number | null;
  cooldownMs: number | null;
  range: number | null;
  magazine: number | null;
  reloadMs: number | null;
}
export interface VehicleRow {
  slug: string;
  name: string;
  buy: number | null;
  sell: number | null;
}
export interface UnlockRow {
  slug: string;
  name: string;
  buy: number;
  unlock: number;
  years: number | null;
}

const nf = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
const money = (n: number) => `${new Intl.NumberFormat('fr-FR').format(Math.round(n))} $`;
const dps = (w: WeaponRow) => (w.damage !== null && w.cooldownMs ? (w.damage * (w.pellets ?? 1) * 1000) / w.cooldownMs : null);
const field = 'min-h-11 w-full card px-3 text-sm text-fg lg:min-h-10';

const TABS = [
  ['armes', 'Armes'],
  ['vehicules', 'Véhicules'],
  ['deblocage', 'Rentabilité d’un déblocage'],
  ['peine', 'Années de peine'],
] as const;

export function WikiTools({ weapons, vehicles, unlocks }: { weapons: WeaponRow[]; vehicles: VehicleRow[]; unlocks: UnlockRow[] }) {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('armes');
  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Outils" className="-mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`min-h-11 shrink-0 rounded-full border px-4 text-sm lg:min-h-9 ${tab === id ? 'border-fg bg-surface text-fg' : 'border-line text-dim hover:text-fg'}`}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === 'armes' && <WeaponTool weapons={weapons} />}
      {tab === 'vehicules' && <VehicleTool vehicles={vehicles} />}
      {tab === 'deblocage' && <UnlockTool unlocks={unlocks} />}
      {tab === 'peine' && <JailTool />}
    </div>
  );
}

function WeaponTool({ weapons }: { weapons: WeaponRow[] }) {
  const [sel, setSel] = useState<string[]>(['', '', '']);
  const rows = sel.map((s) => weapons.find((w) => w.slug === s)).filter((w): w is WeaponRow => !!w);
  const best = Math.max(0, ...rows.map((w) => dps(w) ?? 0));
  return (
    <section className="card space-y-4 p-4" aria-label="Comparateur d’armes">
      <p className="text-sm text-dim">
        Comparez jusqu’à trois armes. Le DPS est <strong className="font-medium text-fg">théorique</strong> (dégâts × projectiles ÷ délai
        entre deux tirs), sans rechargement ni dispersion : une estimation, pas un résultat en jeu. Source : base MetaForge.
      </p>
      <div className="grid gap-3 sm:grid-cols-3">
        {sel.map((v, i) => (
          <label key={i} className="space-y-1 text-sm">
            <span className="text-muted">Arme {i + 1}</span>
            <select className={field} value={v} onChange={(e) => setSel(sel.map((x, j) => (j === i ? e.target.value : x)))}>
              <option value="">—</option>
              {weapons.map((w) => (
                <option key={w.slug} value={w.slug}>
                  {w.name}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      {rows.length > 0 && (
        <div tabIndex={0} role="region" aria-label="Tableau de résultats" className="overflow-x-auto rounded-lg border border-line">
          <table className="w-full min-w-[28rem] text-left text-sm">
            <thead className="bg-surface text-fg">
              <tr>
                {['Arme', 'Dégâts', 'DPS théorique', 'Portée', 'Chargeur', 'Rechargement'].map((h) => (
                  <th key={h} scope="col" className="px-3 py-2 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {rows.map((w) => {
                const d = dps(w);
                return (
                  <tr key={w.slug} className="border-t border-line">
                    <th scope="row" className="px-3 py-2 font-medium text-fg">
                      {w.name}
                    </th>
                    <td className="px-3 py-2">
                      {w.damage !== null ? `${nf.format(w.damage)}${(w.pellets ?? 1) > 1 ? ` × ${w.pellets}` : ''}` : '—'}
                    </td>
                    <td className={`px-3 py-2 ${d !== null && d === best ? 'text-fg' : ''}`}>{d !== null ? nf.format(d) : '—'}</td>
                    <td className="px-3 py-2">{w.range !== null ? `${nf.format(w.range)} m` : '—'}</td>
                    <td className="px-3 py-2">{w.magazine ?? '—'}</td>
                    <td className="px-3 py-2">{w.reloadMs !== null ? `${nf.format(w.reloadMs / 1000)} s` : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function VehicleTool({ vehicles }: { vehicles: VehicleRow[] }) {
  const [asc, setAsc] = useState(true);
  const rows = useMemo(() => [...vehicles].sort((a, b) => ((a.buy ?? Infinity) - (b.buy ?? Infinity)) * (asc ? 1 : -1)), [vehicles, asc]);
  return (
    <section className="card space-y-4 p-4" aria-label="Comparateur de véhicules">
      <p className="text-sm text-dim">
        Prix d’achat et de revente listés par MetaForge (recoupés avec le wiki, build 4055). Les performances de conduite ne sont pas
        publiées : elles ne sont pas comparées.
      </p>
      <button className="min-h-11 rounded-full border border-line px-4 text-sm lg:min-h-9" onClick={() => setAsc(!asc)}>
        Trier par prix : {asc ? 'croissant' : 'décroissant'}
      </button>
      <div tabIndex={0} role="region" aria-label="Tableau de résultats" className="overflow-x-auto rounded-lg border border-line">
        <table className="w-full min-w-[22rem] text-left text-sm tabular-nums">
          <thead className="bg-surface text-fg">
            <tr>
              <th scope="col" className="px-3 py-2 font-medium">
                Véhicule
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                Achat
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                Revente
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                Écart
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((v) => (
              <tr key={v.slug} className="border-t border-line">
                <th scope="row" className="px-3 py-2 font-medium text-fg">
                  {v.name}
                </th>
                <td className="px-3 py-2">{v.buy !== null ? money(v.buy) : '—'}</td>
                <td className="px-3 py-2">{v.sell !== null ? money(v.sell) : '—'}</td>
                <td className="px-3 py-2">{v.buy !== null && v.sell !== null ? money(v.buy - v.sell) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function UnlockTool({ unlocks }: { unlocks: UnlockRow[] }) {
  const [slug, setSlug] = useState('');
  const [mult, setMult] = useState(3);
  const [qty, setQty] = useState(10);
  const it = unlocks.find((u) => u.slug === slug);
  const saving = it ? it.buy * (mult - 1) : 0;
  const payback = it && saving > 0 ? Math.ceil(it.unlock / saving) : null;
  return (
    <section className="card space-y-4 p-4" aria-label="Rentabilité d’un déblocage">
      <p className="text-sm text-dim">
        Compare le prix de déblocage au gain réalisé en achetant au portable plutôt qu’en boutique. Le multiplicateur de la boutique de la
        ville (<strong className="font-medium text-fg">×3</strong>) vient du wiki (build 4055) : modifiable, à confirmer en jeu. Estimation,
        pas une garantie.
      </p>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="space-y-1 text-sm sm:col-span-3 lg:col-span-1">
          <span className="text-muted">Objet</span>
          <select className={field} value={slug} onChange={(e) => setSlug(e.target.value)}>
            <option value="">—</option>
            {unlocks.map((u) => (
              <option key={u.slug} value={u.slug}>
                {u.name}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-sm">
          <span className="text-muted">Prix boutique = × prix portable</span>
          <input
            type="number"
            min={1}
            max={10}
            step={0.5}
            className={field}
            value={mult}
            onChange={(e) => setMult(Math.min(10, Math.max(1, Number(e.target.value) || 1)))}
          />
        </label>
        <label className="space-y-1 text-sm">
          <span className="text-muted">Achats prévus</span>
          <input
            type="number"
            min={1}
            max={1000}
            className={field}
            value={qty}
            onChange={(e) => setQty(Math.min(1000, Math.max(1, Math.floor(Number(e.target.value)) || 1)))}
          />
        </label>
      </div>
      {it && (
        <ul className="grid gap-3 sm:grid-cols-3">
          <li className="card p-3">
            <p className="text-xs text-muted">Déblocage</p>
            <p className="tabular-nums">{money(it.unlock)}</p>
          </li>
          <li className="card p-3">
            <p className="text-xs text-muted">Économie par achat</p>
            <p className="tabular-nums">{money(saving)}</p>
          </li>
          <li className="card p-3">
            <p className="text-xs text-muted">Amorti après</p>
            <p className="tabular-nums">{payback === null ? '—' : `${payback} achat${payback > 1 ? 's' : ''}`}</p>
          </li>
          <li className="card p-3 sm:col-span-3">
            <p className="text-xs text-muted">
              Bilan sur {qty} achat{qty > 1 ? 's' : ''}
            </p>
            <p className="tabular-nums">
              {money(saving * qty - it.unlock)}
              {it.years ? ` · exige ${it.years} an${it.years > 1 ? 's' : ''} de peine` : ''}
            </p>
          </li>
        </ul>
      )}
    </section>
  );
}

function JailTool() {
  const [v, setV] = useState(5_000_000);
  const years = Math.min(40, Math.floor(v / 500_000));
  return (
    <section className="card space-y-4 p-4" aria-label="Années de peine">
      <p className="text-sm text-dim">
        Estimation : 1 an de peine pour 500 000 $ confisqués, 40 ans au plus par serveur (plafonds confirmés par l’éditeur le 04/12/2026,
        formule relevée par un site tiers : <strong className="font-medium text-fg">à confirmer</strong>).
      </p>
      <label className="block space-y-1 text-sm">
        <span className="text-muted">Valeur confisquée au Wipe ($)</span>
        <input
          type="number"
          min={0}
          max={1_000_000_000}
          step={100_000}
          className={field}
          value={v}
          onChange={(e) => setV(Math.min(1_000_000_000, Math.max(0, Math.floor(Number(e.target.value)) || 0)))}
        />
      </label>
      <p className="text-lg tabular-nums">
        ≈ {years} an{years > 1 ? 's' : ''} de peine{years === 40 ? ' (plafond du serveur)' : ''}
      </p>
    </section>
  );
}
