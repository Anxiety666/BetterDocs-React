'use client';

import { useState } from 'react';
import { api } from '@/lib/client-api';
import {
  COMMAND_SETTINGS_BOUNDS,
  COMMAND_SETTINGS_DEFAULTS,
  COMMAND_SETTING_META,
  REMINDER_CHOICES,
  validateCommandSettings,
  type CommandSettingsValues,
} from '@robrun/core/src/command/settings-info';
import { useFeedback } from '../feedback';
import { Field } from '../ui/setting';
import { ErrorBox, Loading } from '../ui/states';
import { useGet } from './command-shared';

interface Loaded {
  settings: CommandSettingsValues;
  updatedBy: string | null;
  updatedAt: string | null;
}

/** Réglages du COMMAND CENTER : quatre limites expliquées pour une personne sans connaissance technique. */
export function CommandSettingsAdmin({ csrfToken }: { csrfToken: string }) {
  const { data, error, loading, reload } = useGet<Loaded>('/api/command/settings');
  if (error) return <ErrorBox message={error} onRetry={() => void reload()} />;
  if (loading || !data) return <Loading label="Chargement des réglages…" />;
  return <Form key={data.updatedAt ?? 'initial'} initial={data} csrfToken={csrfToken} onSaved={() => void reload()} />;
}

function Form({ initial, csrfToken, onSaved }: { initial: Loaded; csrfToken: string; onSaved: () => void }) {
  const feedback = useFeedback();
  const [draft, setDraft] = useState<Record<Exclude<keyof CommandSettingsValues, 'defaultReminderOffsets'>, string>>({
    defaultCapacity: initial.settings.defaultCapacity === null ? '' : String(initial.settings.defaultCapacity),
    maxOpenSignups: String(initial.settings.maxOpenSignups),
    recurrenceMaxCount: String(initial.settings.recurrenceMaxCount),
    squadMaxMembers: String(initial.settings.squadMaxMembers),
  });
  const [offsets, setOffsets] = useState<number[]>(initial.settings.defaultReminderOffsets);
  const [saving, setSaving] = useState(false);
  const parsed = {
    defaultCapacity: draft.defaultCapacity.trim() === '' ? null : Number(draft.defaultCapacity),
    maxOpenSignups: Number(draft.maxOpenSignups),
    recurrenceMaxCount: Number(draft.recurrenceMaxCount),
    squadMaxMembers: Number(draft.squadMaxMembers),
    defaultReminderOffsets: offsets,
  };
  const check = validateCommandSettings(parsed);
  const dirty = (Object.keys(parsed) as (keyof CommandSettingsValues)[]).some(
    (k) => JSON.stringify(parsed[k]) !== JSON.stringify(initial.settings[k] ?? (k === 'defaultReminderOffsets' ? [] : undefined)),
  );

  async function save() {
    if (!check.ok) return;
    setSaving(true);
    const r = await api<{ settings: CommandSettingsValues }>('/api/command/settings', csrfToken, { method: 'PUT', json: check.values });
    setSaving(false);
    if (r.ok) {
      feedback.success('Réglages enregistrés.');
      onSaved();
    } else feedback.error(r.message);
  }

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <ul className="divide-y divide-line rounded-xl border border-line">
        {COMMAND_SETTING_META.map((m) => {
          const b = COMMAND_SETTINGS_BOUNDS[m.id];
          const invalid = !check.ok && check.field === m.id;
          const isDefault = String(COMMAND_SETTINGS_DEFAULTS[m.id] ?? '') === draft[m.id];
          return (
            <li key={m.id} className="grid gap-3 p-4 md:grid-cols-[minmax(0,1fr)_14rem] md:items-start">
              <Field
                label={m.label}
                htmlFor={`cs-${m.id}`}
                info={{ what: m.what, why: m.why, effect: m.effect, recommended: m.recommended, requires: m.requires }}
              >
                {null}
              </Field>
              <div className="md:pt-6">
                <div className="flex items-center gap-2">
                  <input
                    id={`cs-${m.id}`}
                    className="input w-28 tabular-nums"
                    type="number"
                    inputMode="numeric"
                    min={b.min}
                    max={b.max}
                    value={draft[m.id]}
                    placeholder={m.id === 'defaultCapacity' ? 'Illimité' : undefined}
                    aria-invalid={invalid}
                    aria-describedby={`cs-${m.id}-help${invalid ? ` cs-${m.id}-err` : ''}`}
                    onChange={(e) => setDraft((d) => ({ ...d, [m.id]: e.target.value }))}
                  />
                  <span className="text-sm text-dim">{m.unit}</span>
                </div>
                <p className="mt-1 text-xs text-muted">
                  Entre {b.min} et {b.max}
                  {m.id === 'defaultCapacity' ? ', ou vide' : ''}.
                  {!isDefault && (
                    <button
                      type="button"
                      className="ml-2 min-h-11 underline hover:text-fg lg:min-h-0"
                      onClick={() => setDraft((d) => ({ ...d, [m.id]: String(COMMAND_SETTINGS_DEFAULTS[m.id] ?? '') }))}
                    >
                      Revenir à la valeur par défaut
                    </button>
                  )}
                </p>
                {invalid && (
                  <p id={`cs-${m.id}-err`} role="alert" className="mt-1 text-xs text-signal">
                    {check.message}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <fieldset className="rounded-xl border border-line p-4">
        <legend className="px-1 text-sm font-medium">Rappels proposés à la création</legend>
        <p className="text-xs text-muted">
          Cochez les rappels qui seront pré-sélectionnés pour chaque nouvelle opération. Aucune case cochée = aucun rappel (valeur par
          défaut). Les rappels ne s’envoient que si l’opération est publiée sur Discord ; ils se modifient opération par opération.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {REMINDER_CHOICES.map((c) => (
            <label key={c.minutes} className="chip min-h-11 cursor-pointer gap-2 lg:min-h-0">
              <input
                type="checkbox"
                checked={offsets.includes(c.minutes)}
                onChange={(e) => setOffsets((o) => (e.target.checked ? [...o, c.minutes] : o.filter((x) => x !== c.minutes)))}
              />
              {c.label}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="btn btn-primary min-h-11" disabled={!dirty || !check.ok || saving}>
          {saving ? 'Enregistrement…' : 'Enregistrer les réglages'}
        </button>
        {initial.updatedBy && <p className="text-xs text-muted">Dernière modification par {initial.updatedBy}.</p>}
      </div>
    </form>
  );
}
