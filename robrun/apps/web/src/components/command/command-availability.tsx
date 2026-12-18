'use client';

import { useState } from 'react';
import { OPERATION_KINDS, KIND_LABEL, WEEKDAY_LABEL, formatMinute } from '@robrun/core/src/command/templates';
import { api } from '@/lib/client-api';
import { useFeedback } from '../feedback';
import { Empty, ErrorBox, Loading } from '../ui/states';
import { useGet } from './command-shared';

interface Slot {
  id: string;
  kind: 'WEEKLY' | 'ONEOFF' | 'UNAVAILABLE';
  weekday: number | null;
  startMinute: number | null;
  endMinute: number | null;
  startsAt: string | null;
  endsAt: string | null;
  note: string;
}
interface Mine {
  slots: Slot[];
  preference: { activityKinds: string[]; specialties: string[]; listed: boolean };
  gear: { assetId: string; quantity: number }[];
}
interface Team {
  declaredCount: number;
  best: { weekday: number; startMinute: number; endMinute: number; count: number; names: string[] }[];
}
const minutes = Array.from({ length: 49 }, (_, i) => i * 30);
const fmtRange = (a: string | null, b: string | null) =>
  a && b
    ? `${new Date(a).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'medium', timeStyle: 'short' })} → ${new Date(b).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'medium', timeStyle: 'short' })}`
    : '';

export function CommandAvailability({ csrfToken, canRespond, canManage }: { csrfToken: string; canRespond: boolean; canManage: boolean }) {
  const mine = useGet<{ mine: Mine }>('/api/command/availability');
  const team = useGet<{ team: Team }>(canManage ? '/api/command/availability/team' : null);
  const fb = useFeedback();
  const [busy, setBusy] = useState(false);
  const [weekday, setWeekday] = useState(5);
  const [start, setStart] = useState(1140);
  const [end, setEnd] = useState(1320);
  const [kind, setKind] = useState<'ONEOFF' | 'UNAVAILABLE'>('UNAVAILABLE');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [note, setNote] = useState('');
  const [specialties, setSpecialties] = useState<string | null>(null);

  async function add(body: unknown) {
    setBusy(true);
    const r = await api<{ id: string }>('/api/command/availability', csrfToken, { method: 'POST', json: body });
    setBusy(false);
    if (r.ok) {
      fb.success('Disponibilité enregistrée.');
      void mine.reload();
      void team.reload();
    } else fb.error(r.message);
  }
  async function remove(id: string) {
    const r = await api(`/api/command/availability?id=${id}`, csrfToken, { method: 'DELETE' });
    if (r.ok) {
      fb.success('Créneau retiré.');
      void mine.reload();
      void team.reload();
    } else fb.error(r.message);
  }
  async function savePref(p: { activityKinds?: string[]; specialties?: string[]; listed?: boolean }) {
    const r = await api('/api/command/availability', csrfToken, { method: 'PUT', json: { preference: p } });
    if (r.ok) {
      fb.success('Préférences enregistrées.');
      void mine.reload();
    } else fb.error(r.message);
  }

  if (mine.loading && !mine.data) return <Loading />;
  if (mine.error) return <ErrorBox message={mine.error} onRetry={() => void mine.reload()} />;
  const m = mine.data!.mine;
  const weekly = m.slots.filter((s) => s.kind === 'WEEKLY');
  const other = m.slots.filter((s) => s.kind !== 'WEEKLY');

  return (
    <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
      <div className="space-y-5">
        <section className="card space-y-3 p-4" aria-labelledby="av-h">
          <h2 id="av-h" className="sec-title">
            Mes créneaux habituels
          </h2>
          <p className="text-sm text-dim">
            Heures de Paris. Ces informations sont déclarées par vous et seulement par vous : elles ne sont jamais déduites de votre
            présence sur Discord, et un responsable ne voit votre nom que si vous cochez « Me nommer » plus bas.
          </p>
          {weekly.length === 0 ? (
            <Empty>Aucun créneau déclaré. Ajoutez par exemple « vendredi, 19h – 22h ».</Empty>
          ) : (
            <ul className="divide-y divide-line">
              {weekly.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span>
                    {WEEKDAY_LABEL[s.weekday ?? 1]} · {formatMinute(s.startMinute ?? 0)} – {formatMinute(s.endMinute ?? 0)}
                  </span>
                  <button
                    type="button"
                    className="btn-quiet btn !py-1 text-xs"
                    onClick={() => void remove(s.id)}
                    aria-label={`Retirer ${WEEKDAY_LABEL[s.weekday ?? 1]} ${formatMinute(s.startMinute ?? 0)}`}
                  >
                    Retirer
                  </button>
                </li>
              ))}
            </ul>
          )}
          {canRespond && (
            <form
              className="flex flex-wrap items-end gap-2 border-t border-line pt-3"
              onSubmit={(e) => {
                e.preventDefault();
                void add({ kind: 'WEEKLY', weekday, startMinute: start, endMinute: end });
              }}
            >
              <label className="text-xs text-dim">
                Jour
                <select className="input mt-1 block" value={weekday} onChange={(e) => setWeekday(Number(e.target.value))}>
                  {WEEKDAY_LABEL.slice(1).map((l, i) => (
                    <option key={l} value={i + 1}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs text-dim">
                De
                <select className="input mt-1 block" value={start} onChange={(e) => setStart(Number(e.target.value))}>
                  {minutes.slice(0, 48).map((v) => (
                    <option key={v} value={v}>
                      {formatMinute(v)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs text-dim">
                À
                <select className="input mt-1 block" value={end} onChange={(e) => setEnd(Number(e.target.value))}>
                  {minutes.slice(1).map((v) => (
                    <option key={v} value={v}>
                      {formatMinute(v === 1440 ? 1440 : v)}
                    </option>
                  ))}
                </select>
              </label>
              <button className="btn" disabled={busy || end - start < 30}>
                Ajouter
              </button>
            </form>
          )}
        </section>

        <section className="card space-y-3 p-4" aria-labelledby="av-h2">
          <h2 id="av-h2" className="sec-title">
            Absences et disponibilités ponctuelles
          </h2>
          {other.length === 0 ? (
            <Empty>Rien de prévu. Prévenez ici d’une absence (vacances…) ou d’une disponibilité exceptionnelle.</Empty>
          ) : (
            <ul className="divide-y divide-line">
              {other.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span>
                    <span className="cc-pill mr-2" data-tone={s.kind === 'UNAVAILABLE' ? 'low' : 'ready'}>
                      {s.kind === 'UNAVAILABLE' ? 'Indisponible' : 'Disponible'}
                    </span>
                    {fmtRange(s.startsAt, s.endsAt)}
                    {s.note && <span className="text-dim"> — {s.note}</span>}
                  </span>
                  <button type="button" className="btn-quiet btn !py-1 text-xs" onClick={() => void remove(s.id)}>
                    Retirer
                  </button>
                </li>
              ))}
            </ul>
          )}
          {canRespond && (
            <form
              className="grid gap-2 border-t border-line pt-3 sm:grid-cols-2"
              onSubmit={(e) => {
                e.preventDefault();
                void add({ kind, startsAtLocal: from, endsAtLocal: to, note: note || undefined }).then(() => setNote(''));
              }}
            >
              <label className="text-xs text-dim">
                Type
                <select
                  className="input mt-1 block w-full"
                  value={kind}
                  onChange={(e) => setKind(e.target.value as 'ONEOFF' | 'UNAVAILABLE')}
                >
                  <option value="UNAVAILABLE">Absence temporaire</option>
                  <option value="ONEOFF">Disponibilité ponctuelle</option>
                </select>
              </label>
              <label className="text-xs text-dim">
                Note (facultative)
                <input className="input mt-1 block w-full" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
              </label>
              <label className="text-xs text-dim">
                Du
                <input
                  type="datetime-local"
                  className="input mt-1 block w-full"
                  required
                  value={from}
                  onChange={(e) => setFrom(e.target.value)}
                />
              </label>
              <label className="text-xs text-dim">
                Au
                <input
                  type="datetime-local"
                  className="input mt-1 block w-full"
                  required
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                />
              </label>
              <div className="sm:col-span-2">
                <button className="btn" disabled={busy || !from || !to}>
                  Enregistrer
                </button>
              </div>
            </form>
          )}
        </section>
      </div>

      <div className="space-y-5">
        <section className="card space-y-3 p-4" aria-labelledby="av-pref">
          <h2 id="av-pref" className="sec-title">
            Mes préférences
          </h2>
          <fieldset className="space-y-1">
            <legend className="text-xs text-dim">Activités qui m’intéressent</legend>
            <div className="flex flex-wrap gap-1.5">
              {OPERATION_KINDS.filter((k) => k !== 'other').map((k) => {
                const on = m.preference.activityKinds.includes(k);
                return (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={on}
                    className="cc-pill"
                    data-tone={on ? 'live' : undefined}
                    onClick={() =>
                      void savePref({
                        activityKinds: on ? m.preference.activityKinds.filter((x) => x !== k) : [...m.preference.activityKinds, k],
                      })
                    }
                  >
                    {KIND_LABEL[k]}
                  </button>
                );
              })}
            </div>
          </fieldset>
          <label className="block text-xs text-dim">
            Spécialités (séparées par des virgules)
            <input
              className="input mt-1 block w-full"
              value={specialties ?? m.preference.specialties.join(', ')}
              maxLength={200}
              onChange={(e) => setSpecialties(e.target.value)}
              onBlur={() => {
                if (specialties !== null)
                  void savePref({
                    specialties: specialties
                      .split(',')
                      .map((x) => x.trim())
                      .filter(Boolean),
                  }).then(() => setSpecialties(null));
              }}
            />
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="mt-1"
              checked={m.preference.listed}
              onChange={(e) => void savePref({ listed: e.target.checked })}
            />
            <span>
              Me nommer dans la liste des disponibles
              <span className="block text-xs text-dim">Sans cette case, les responsables ne voient que des totaux anonymes.</span>
            </span>
          </label>
        </section>

        {canManage && (
          <section className="card space-y-3 p-4" aria-labelledby="av-team">
            <h2 id="av-team" className="sec-title">
              Meilleurs créneaux du clan
            </h2>
            {team.loading && !team.data ? (
              <Loading />
            ) : team.error ? (
              <ErrorBox message={team.error} onRetry={() => void team.reload()} />
            ) : team.data && team.data.team.best.length > 0 ? (
              <>
                <p className="text-xs text-dim">
                  D’après les créneaux déclarés par {team.data.team.declaredCount} membre{team.data.team.declaredCount > 1 ? 's' : ''}.
                  Aucune donnée n’est déduite de Discord.
                </p>
                <ol className="space-y-2 text-sm">
                  {team.data.team.best.map((b, i) => (
                    <li key={i} className="flex flex-wrap items-baseline justify-between gap-2">
                      <span>
                        {WEEKDAY_LABEL[b.weekday]} · {formatMinute(b.startMinute)} – {formatMinute(b.endMinute)}
                      </span>
                      <span className="cc-pill">
                        {b.count} disponible{b.count > 1 ? 's' : ''}
                      </span>
                      {b.names.length > 0 && <span className="w-full text-xs text-dim">dont {b.names.join(', ')}</span>}
                    </li>
                  ))}
                </ol>
              </>
            ) : (
              <Empty>Pas encore assez de créneaux déclarés pour proposer un horaire.</Empty>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
