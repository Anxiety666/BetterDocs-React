'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { GameIcon } from '../ui/game-icon';
import { COMMUNITY_MEDAL_ICON } from '@/lib/premium-art';
import { useFeedback } from '../feedback';
import { Async, PanelHead, RoleChips, useGuildLists, useLoad, useManagerApi } from './common';

interface Pt {
  day: string;
  value: number;
}
interface Dash {
  days: number;
  from: string;
  to: string;
  retentionDays: number;
  growth: Pt[];
  joins: Pt[];
  leaves: Pt[];
  tickets: { opened: Pt[]; closed: Pt[] };
  voiceMinutes: Pt[];
  channelActivity: { channelId: string; name: string; messages: number }[];
  voiceByChannel: { channelId: string; name: string; minutes: number }[];
  applications: { new: number; hold: number; accepted: number; refused: number };
  tickets_now: { open: number; closed: number };
  roles: { id: string; name: string; members: number }[];
  bot: { state: string; reason: string };
  coverage: { firstDay: string | null };
}

/** Courbe SVG accessible : titre + résumé texte + tableau masqué pour les lecteurs d'écran. */
function Line({ title, points, unit, medal }: { title: string; points: Pt[]; unit: string; medal?: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const w = 480;
  const h = 120;
  const max = Math.max(1, ...points.map((p) => p.value));
  const x = (i: number) => (points.length <= 1 ? 0 : (i / (points.length - 1)) * w);
  const y = (v: number) => h - 8 - (v / max) * (h - 20);
  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`).join(' ');
  const total = points.reduce((s, p) => s + p.value, 0);
  const shown = hover === null ? null : points[hover];
  return (
    <figure className="card p-3">
      <figcaption className="mb-1 flex items-baseline justify-between text-sm">
        <span className="flex items-center gap-1.5 font-medium">
          {medal && <GameIcon id={medal} size={28} />}
          {title}
        </span>
        <span className="tabular-nums text-dim">{shown ? `${shown.day} : ${shown.value} ${unit}` : `${total} ${unit}`}</span>
      </figcaption>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="h-28 w-full"
        role="img"
        aria-label={`${title} : ${total} ${unit} sur la période`}
        onMouseLeave={() => setHover(null)}
      >
        <line x1="0" x2={w} y1={h - 8} y2={h - 8} stroke="currentColor" strokeOpacity="0.15" />
        <path d={path} fill="none" stroke="var(--u, #3fa7a0)" strokeWidth="2" strokeLinejoin="round" />
        {points.map((p, i) => (
          <rect
            key={p.day}
            x={x(i) - w / points.length / 2}
            y="0"
            width={w / points.length}
            height={h}
            fill="transparent"
            onMouseEnter={() => setHover(i)}
          />
        ))}
      </svg>
      <table className="sr-only">
        <caption>{title}</caption>
        <tbody>
          {points.map((p) => (
            <tr key={p.day}>
              <th>{p.day}</th>
              <td>{p.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

function Bars({ title, rows, unit, medal }: { title: string; rows: { name: string; value: number }[]; unit: string; medal?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="card p-3">
      <h3 className="mb-2 flex items-center gap-1.5 text-sm font-medium">
        {medal && <GameIcon id={medal} size={28} />}
        {title}
      </h3>
      {rows.length === 0 ? (
        <p className="text-sm text-dim">Pas encore de donnée.</p>
      ) : (
        <ul className="space-y-1.5">
          {rows.slice(0, 8).map((r) => (
            <li key={r.name} className="text-sm">
              <div className="flex justify-between">
                <span className="truncate">{r.name}</span>
                <span className="tabular-nums text-dim">
                  {r.value} {unit}
                </span>
              </div>
              <div className="h-1.5 rounded bg-line" aria-hidden="true">
                <div className="h-full rounded bg-[var(--u,#3fa7a0)]" style={{ width: `${(r.value / max) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function StatsPanel({ csrf }: { csrf: string }) {
  const { get } = useManagerApi(csrf);
  const [days, setDays] = useState(30);
  const state = useLoad(() => get<{ dashboard: Dash }>('stats/dashboard', { days }), [days]);
  return (
    <section>
      <PanelHead
        icon="dashboard"
        title="Statistiques de la communauté"
        hint="Compteurs agrégés par jour : aucun contenu de message, aucune conversation archivée."
        actions={
          <select className="input" value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Période">
            {[7, 30, 90].map((d) => (
              <option key={d} value={d}>
                {d} jours
              </option>
            ))}
          </select>
        }
      />
      <Async state={state}>
        {({ dashboard: d }) => (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Line title="Membres" points={d.growth} unit="membres" medal={COMMUNITY_MEDAL_ICON.fidelite} />
              <Line title="Arrivées" points={d.joins} unit="arrivées" medal={COMMUNITY_MEDAL_ICON.arrivees} />
              <Line title="Départs" points={d.leaves} unit="départs" />
              <Line title="Minutes en vocal" points={d.voiceMinutes} unit="min" medal={COMMUNITY_MEDAL_ICON.vocal} />
              <Line title="Tickets ouverts" points={d.tickets.opened} unit="tickets" />
              <Line title="Tickets fermés" points={d.tickets.closed} unit="tickets" medal={COMMUNITY_MEDAL_ICON.entraide} />
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Bars
                title="Salons les plus actifs"
                medal={COMMUNITY_MEDAL_ICON.parole}
                rows={d.channelActivity.map((c) => ({ name: `# ${c.name}`, value: c.messages }))}
                unit="msg"
              />
              <Bars
                title="Vocaux les plus fréquentés"
                rows={d.voiceByChannel.map((c) => ({ name: c.name, value: c.minutes }))}
                unit="min"
              />
              <Bars title="Membres par rôle" rows={d.roles.map((r) => ({ name: r.name, value: r.members }))} unit="" />
            </div>
            <p className="text-xs text-dim">
              Conservation : {d.retentionDays} jours.
              {d.coverage.firstDay ? ` Premières données le ${d.coverage.firstDay}.` : ' Aucune donnée collectée pour l’instant.'}{' '}
              Candidatures : {d.applications.new} nouvelles, {d.applications.hold} en attente. Bot :{' '}
              {({ connected: 'connecté', disconnected: 'déconnecté', unknown: 'état inconnu' } as Record<string, string>)[d.bot.state] ??
                'état inconnu'}
              .
            </p>
          </div>
        )}
      </Async>
    </section>
  );
}

interface Settings {
  writeEnabled: boolean;
  protectedRoleIds: string[];
  protectedChannelIds: string[];
  statsRetentionDays: number;
}

export function SettingsPanel({ csrf }: { csrf: string }) {
  const { get, post } = useManagerApi(csrf);
  const fb = useFeedback();
  const router = useRouter();
  const lists = useGuildLists(csrf, true, true);
  const state = useLoad(() => get<{ settings: Settings; isOwner: boolean }>('settings/get'), []);
  const [draft, setDraft] = useState<Settings | null>(null);
  const s = draft ?? state.data?.settings ?? null;
  const owner = state.data?.isOwner ?? false;

  async function save() {
    if (!s) return;
    const r = await post('settings/save', s);
    if (r.ok) {
      fb.success('Réglages enregistrés.');
      setDraft(null);
      await state.reload();
      router.refresh(); // l'indicateur « modifications autorisées » de l'en-tête vient du serveur
    } else fb.error(r.message);
  }
  async function purge() {
    const ok = await fb.confirm({
      title: 'Purger les statistiques expirées ?',
      message: 'Les compteurs plus anciens que la durée de conservation seront supprimés.',
      danger: true,
      confirmLabel: 'Purger',
    });
    if (!ok) return;
    const r = await post('stats/purge', {});
    if (r.ok) fb.success('Statistiques expirées purgées.');
    else fb.error(r.message);
  }
  return (
    <section>
      <PanelHead
        icon="cog"
        title="Réglages du SERVER MANAGER"
        hint="Interrupteur général des écritures et éléments protégés. Réservé aux administrateurs principaux pour les listes protégées."
      />
      <Async state={state}>
        {() =>
          s && (
            <div className="card max-w-2xl space-y-4 p-4">
              <label className="flex min-h-11 items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={s.writeEnabled}
                  onChange={(e) => setDraft({ ...s, writeEnabled: e.target.checked })}
                />
                <span>
                  <strong>Autoriser les modifications sur Discord</strong>
                  <span className="block text-dim">
                    Fermé par défaut : tant que c’est décoché, toute écriture est refusée (code « écritures désactivées »).
                  </span>
                </span>
              </label>
              <label className="block text-sm">
                <span className="mb-1 block text-dim">Conservation des statistiques (jours)</span>
                <input
                  className="input w-32"
                  type="number"
                  min={7}
                  max={730}
                  value={s.statsRetentionDays}
                  onChange={(e) => setDraft({ ...s, statsRetentionDays: Number(e.target.value) })}
                />
              </label>
              <div>
                <p className="mb-1 text-sm text-dim">
                  Rôles protégés (modification réservée aux administrateurs principaux){!owner && ' — lecture seule'}
                </p>
                <RoleChips
                  roles={lists.roles}
                  selected={s.protectedRoleIds}
                  max={100}
                  readOnly={!owner}
                  onToggle={(id) =>
                    owner &&
                    setDraft({
                      ...s,
                      protectedRoleIds: s.protectedRoleIds.includes(id)
                        ? s.protectedRoleIds.filter((x) => x !== id)
                        : [...s.protectedRoleIds, id],
                    })
                  }
                />
              </div>
              <div>
                <p className="mb-1 text-sm text-dim">Salons protégés{!owner && ' — lecture seule'}</p>
                <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
                  {lists.channels.map((c) => {
                    const on = s.protectedChannelIds.includes(c.id);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        disabled={!owner}
                        aria-pressed={on}
                        className={`chip ${on ? 'ring-1 ring-gold' : 'opacity-80'}`}
                        onClick={() =>
                          owner &&
                          setDraft({
                            ...s,
                            protectedChannelIds: on ? s.protectedChannelIds.filter((x) => x !== c.id) : [...s.protectedChannelIds, c.id],
                          })
                        }
                      >
                        {on && '✓ '}
                        {c.kind === 'category' ? '▾' : '#'} {c.name}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button className="btn btn-primary" disabled={!draft} onClick={() => void save()}>
                  Enregistrer
                </button>
                {owner && (
                  <button className="btn btn-danger" onClick={() => void purge()}>
                    Purger les statistiques expirées
                  </button>
                )}
              </div>
            </div>
          )
        }
      </Async>
    </section>
  );
}
