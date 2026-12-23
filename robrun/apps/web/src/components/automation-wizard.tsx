'use client';

import { GameIcon } from './ui/game-icon';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/client-api';
import { DiscordText } from './discord-text';
import { ErrorBox, Loading } from './ui/states';

/**
 * Assistant « Configuration recommandée » (phase 12.6). Six étapes : salon, rôles, automatisations, modèle et horaires, aperçu, confirmation.
 * Il ne fait que préparer des appels `PUT /api/admin/automation/{clé}` : mêmes contrôles serveur (droits, salon, confidentialité,
 * réglages avancés). Rien n'est envoyé sur Discord, rien n'est activé sans la case explicite de l'étape 6, une configuration déjà
 * personnalisée n'est jamais écrasée sans accord.
 */

interface CardLite {
  key: string;
  group: string;
  groupLabel: string;
  label: string;
  roles: 'none' | 'optional' | 'required';
  rolesLabel: string | null;
  mentionRole: boolean;
  enabled: boolean;
  channelId: string | null;
  customized: boolean;
}
interface PresetView {
  title: string;
  body: string;
  color: number;
  params: Record<string, string | number | boolean>;
  days: number[];
  windowStart: string | null;
  windowEnd: string | null;
}
interface PresetItem {
  key: string;
  label: string;
  advice: {
    emoji: string;
    frequency: string;
    schedule: string;
    thresholds: string;
    mention: string;
    tip?: string;
    link: { path: string; label: string } | null;
  };
  recommended: string;
  styles: Record<string, PresetView>;
  customised: boolean;
}
interface PresetPayload {
  canAdvanced: boolean;
  styles: { id: string; label: string; help: string }[];
  items: PresetItem[];
}
interface PreviewResult {
  title: string;
  description: string;
  fields: { name: string; value: string }[];
  color: number;
}
interface Outcome {
  key: string;
  state: 'ok' | 'conservee' | 'erreur';
  message?: string;
}

const STEPS = ['Salon', 'Rôles', 'Automatisations', 'Modèles et horaires', 'Aperçu', 'Confirmation'] as const;
const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

export function AutomationWizard({
  csrfToken,
  cards,
  channels,
  suitable,
  roles,
  onClose,
  onApplied,
}: {
  csrfToken: string;
  cards: CardLite[];
  channels: { id: string; name: string; botCanPost: boolean }[];
  suitable: Record<string, string[]>;
  roles: { id: string; name: string }[];
  onClose: () => void;
  onApplied: () => void;
}) {
  const [presets, setPresets] = useState<PresetPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [channelId, setChannelId] = useState('');
  const [roleIds, setRoleIds] = useState<string[]>([]);
  const [mentionRoleId, setMentionRoleId] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [style, setStyle] = useState<string>('auto');
  const [styleOf, setStyleOf] = useState<Record<string, string>>({});
  const [replace, setReplace] = useState(false);
  const [activate, setActivate] = useState(false);
  const [previewKey, setPreviewKey] = useState('');
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [outcomes, setOutcomes] = useState<Outcome[] | null>(null);

  const load = useCallback(async () => {
    const r = await api<PresetPayload>('/api/admin/automation/presets', csrfToken);
    if (r.ok) setPresets(r.data);
    else setError(r.message);
  }, [csrfToken]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const itemOf = useMemo(() => new Map((presets?.items ?? []).map((i) => [i.key, i])), [presets]);
  const styleFor = (key: string): string => {
    const own = styleOf[key];
    if (own) return own;
    return style === 'auto' ? (itemOf.get(key)?.recommended ?? 'professional') : style;
  };
  const chosen = cards.filter((c) => selected.has(c.key));
  const groups = useMemo(() => {
    const m = new Map<string, { label: string; cards: CardLite[] }>();
    for (const c of cards) {
      const g = m.get(c.group) ?? { label: c.groupLabel, cards: [] };
      g.cards.push(c);
      m.set(c.group, g);
    }
    return [...m.values()];
  }, [cards]);
  const needsRoles = chosen.some((c) => c.roles === 'required');
  const channelOk = (c: CardLite) => channelId !== '' && (suitable[c.key]?.includes(channelId) ?? false);
  const canAdvanced = presets?.canAdvanced ?? false;

  const toggle = (key: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const bodyFor = useCallback(
    (c: CardLite) => {
      const item = itemOf.get(c.key);
      const view = item?.styles[styleFor(c.key)];
      if (!item || !view) return null;
      const keepExisting = c.customized && !replace;
      const patch: Record<string, unknown> = {};
      // Une configuration personnalisée conservée n'est modifiée ni pour le salon ni pour les rôles.
      if (!keepExisting && (!c.channelId || replace || !c.enabled)) patch.channelId = channelId || null;
      if (!keepExisting && c.roles !== 'none' && roleIds.length > 0) patch.roleIds = roleIds;
      if (!keepExisting) {
        patch.params = view.params;
        if (canAdvanced) {
          Object.assign(patch, {
            title: view.title,
            body: view.body,
            color: view.color,
            days: view.days,
            windowStart: view.windowStart,
            windowEnd: view.windowEnd,
            delivery: 'full',
          });
          if (c.mentionRole && mentionRoleId) patch.mentionRoleIds = [mentionRoleId];
        }
      }
      if (activate && channelId) patch.enabled = true;
      return { patch, keepExisting };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [itemOf, replace, channelId, roleIds, canAdvanced, mentionRoleId, activate, style, styleOf],
  );

  const loadPreview = useCallback(
    async (key: string) => {
      setPreview(null);
      setPreviewError(null);
      const item = itemOf.get(key);
      const view = item?.styles[styleFor(key)];
      if (!view) return;
      const r = await api<PreviewResult>(`/api/admin/automation/${key}/preview`, csrfToken, {
        method: 'POST',
        json: canAdvanced
          ? { title: view.title, body: view.body, color: view.color, delivery: 'full', channelId: channelId || null }
          : { channelId: channelId || null },
      });
      if (r.ok) setPreview(r.data);
      else setPreviewError(r.message);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [itemOf, csrfToken, canAdvanced, channelId, style, styleOf],
  );
  useEffect(() => {
    if (step !== 4) return;
    const key = previewKey && selected.has(previewKey) ? previewKey : (chosen[0]?.key ?? '');
    if (key !== previewKey) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPreviewKey(key);
      return;
    }
    if (key) void loadPreview(key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, previewKey, style, styleOf]);

  async function apply() {
    setBusy(true);
    const results: Outcome[] = [];
    for (const c of chosen) {
      const b = bodyFor(c);
      if (!b) continue;
      if (b.keepExisting && Object.keys(b.patch).length === 0) {
        results.push({ key: c.key, state: 'conservee', message: 'Configuration personnalisée conservée.' });
        continue;
      }
      const r = await api<unknown>(`/api/admin/automation/${c.key}`, csrfToken, { method: 'PUT', json: b.patch });
      if (r.ok)
        results.push({
          key: c.key,
          state: b.keepExisting ? 'conservee' : 'ok',
          ...(b.keepExisting ? { message: 'Textes personnalisés conservés.' } : {}),
        });
      else results.push({ key: c.key, state: 'erreur', message: r.message });
    }
    setOutcomes(results);
    setBusy(false);
    onApplied();
  }

  const labelOf = (key: string) => cards.find((c) => c.key === key)?.label ?? key;
  const canNext =
    step === 0 ? channelId !== '' : step === 1 ? true : step === 2 ? selected.size > 0 && (!needsRoles || roleIds.length > 0) : true;

  const nextHint = canNext
    ? null
    : step === 0
      ? 'Choisissez un salon pour continuer.'
      : selected.size === 0
        ? 'Cochez au moins une automatisation pour continuer.'
        : 'Choisissez le rôle concerné par les rappels pour continuer.';

  if (error) return <ErrorBox message={error} onRetry={() => void load()} />;
  if (!presets) return <Loading />;

  return (
    <section className="card space-y-5 p-4 md:p-5" aria-label="Configuration recommandée">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <GameIcon id="assistant-configuration" size={48} />
          <div>
            <p className="eyebrow">Configuration recommandée</p>
            <h2 className="text-lg font-medium">
              Étape {step + 1} sur {STEPS.length} · {STEPS[step]}
            </h2>
          </div>
        </div>
        <button type="button" className="btn !py-1" onClick={onClose}>
          Fermer
        </button>
      </header>
      <ol className="flex flex-wrap gap-1 text-xs" aria-label="Progression">
        {STEPS.map((s, i) => (
          <li
            key={s}
            className={`rounded px-2 py-1 ${i === step ? 'bg-signal text-white' : i < step ? 'text-fg' : 'text-dim'}`}
            aria-current={i === step ? 'step' : undefined}
          >
            {i + 1}. {s}
          </li>
        ))}
      </ol>

      {step === 0 && (
        <div className="space-y-2">
          <p className="text-sm text-dim">
            Choisissez le salon Discord principal. Il sert de point de départ : vous pourrez le changer pour chaque automatisation ensuite.
            Rien n’est publié à cette étape.
          </p>
          <label htmlFor="wiz-channel" className="label">
            Salon principal
          </label>
          <select id="wiz-channel" className="input" value={channelId} onChange={(e) => setChannelId(e.target.value)}>
            <option value="">Choisir un salon…</option>
            {channels
              .filter((c) => c.botCanPost)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  #{c.name}
                </option>
              ))}
          </select>
        </div>
      )}

      {step === 1 && (
        <div className="space-y-3">
          <p className="text-sm text-dim">
            Rôles concernés par les automatisations qui en demandent (facultatif sinon), et rôle à mentionner pour les alertes (facultatif :
            aucune mention par défaut).
          </p>
          <fieldset>
            <legend className="label">Rôles concernés</legend>
            <div className="mt-1 flex flex-wrap gap-2">
              {roles.map((r) => (
                <label key={r.id} className="flex items-center gap-2 rounded border border-line px-2 py-1 text-sm">
                  <input
                    type="checkbox"
                    checked={roleIds.includes(r.id)}
                    onChange={(e) => setRoleIds((prev) => (e.target.checked ? [...prev, r.id] : prev.filter((x) => x !== r.id)))}
                  />
                  {r.name}
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <label htmlFor="wiz-mention" className="label">
              Rôle mentionné pour les alertes (facultatif)
            </label>
            <select
              id="wiz-mention"
              className="input"
              value={mentionRoleId}
              onChange={(e) => setMentionRoleId(e.target.value)}
              disabled={!canAdvanced}
            >
              <option value="">Aucune mention</option>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
            {!canAdvanced && <p className="mt-1 text-xs text-dim">Les mentions et les textes demandent le droit « réglages avancés ».</p>}
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm text-dim">Cochez les automatisations à préparer. Aucune n’est activée par défaut.</p>
            <button
              type="button"
              className="btn !py-1"
              onClick={() => setSelected(new Set(cards.filter((c) => channelOk(c)).map((c) => c.key)))}
            >
              Tout cocher (salon adapté)
            </button>
            <button type="button" className="btn !py-1" onClick={() => setSelected(new Set())}>
              Tout décocher
            </button>
          </div>
          {groups.map((g) => (
            <fieldset key={g.label} className="space-y-1">
              <legend className="eyebrow">{g.label}</legend>
              <ul className="grid gap-1 md:grid-cols-2">
                {g.cards.map((c) => {
                  const ok = channelOk(c);
                  return (
                    <li key={c.key}>
                      <label className="flex items-start gap-2 rounded border border-line px-2 py-1 text-sm">
                        <input type="checkbox" className="mt-1" checked={selected.has(c.key)} onChange={() => toggle(c.key)} />
                        <span>
                          {itemOf.get(c.key)?.advice.emoji} {c.label}
                          {c.customized && <span className="ml-1 text-xs text-dim">(déjà personnalisée)</span>}
                          {!ok && (
                            <span className="block text-xs text-dim">
                              Ce salon ne convient pas : un avertissement ou un autre salon sera nécessaire.
                            </span>
                          )}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </fieldset>
          ))}
          {needsRoles && roleIds.length === 0 && (
            <p className="text-sm text-signal">Une automatisation choisie exige au moins un rôle (étape 2).</p>
          )}
        </div>
      )}

      {step === 3 && (
        <div className="space-y-3">
          <div>
            <label htmlFor="wiz-style" className="label">
              Modèle de message
            </label>
            <select id="wiz-style" className="input" value={style} onChange={(e) => setStyle(e.target.value)}>
              <option value="auto">Recommandé pour chaque automatisation</option>
              {presets.styles.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
            <p className="mt-1 text-xs text-dim">
              {presets.styles.find((s) => s.id === style)?.help ?? 'Professionnel, ou alerte urgente pour les alertes.'}
            </p>
          </div>
          <ul className="space-y-2">
            {chosen.map((c) => {
              const item = itemOf.get(c.key);
              if (!item) return null;
              return (
                <li key={c.key} className="rounded border border-line p-2 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <strong>
                      {item.advice.emoji} {c.label}
                    </strong>
                    <select
                      aria-label={`Modèle pour ${c.label}`}
                      className="input !w-auto !py-1"
                      value={styleOf[c.key] ?? ''}
                      onChange={(e) => setStyleOf((p) => ({ ...p, [c.key]: e.target.value }))}
                    >
                      <option value="">Selon le choix général</option>
                      {presets.styles.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <p className="text-dim">
                    {item.advice.frequency} · {item.advice.schedule}
                  </p>
                  {item.advice.thresholds && <p className="text-dim">Seuils : {item.advice.thresholds}</p>}
                  <p className="text-dim">Mention : {item.advice.mention}</p>
                  {item.advice.tip && <p className="text-dim">Conseil : {item.advice.tip}</p>}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {step === 4 && (
        <div className="space-y-3">
          <p className="text-sm text-dim">Aperçu avec des valeurs fictives : rien n’est envoyé sur Discord.</p>
          <select
            aria-label="Automatisation à prévisualiser"
            className="input"
            value={previewKey}
            onChange={(e) => setPreviewKey(e.target.value)}
          >
            {chosen.map((c) => (
              <option key={c.key} value={c.key}>
                {c.label}
              </option>
            ))}
          </select>
          {previewError && (
            <p role="alert" className="text-sm text-signal">
              {previewError}
            </p>
          )}
          {preview ? (
            <div className="rounded border-l-4 bg-surface p-3 text-sm" style={{ borderColor: hex(preview.color) }}>
              <p className="font-medium">{preview.title}</p>
              <DiscordText text={preview.description} className="mt-1 text-dim" />
              {preview.fields.length > 0 && (
                <dl className="mt-2 grid gap-2 sm:grid-cols-3">
                  {preview.fields.map((f) => (
                    <div key={f.name}>
                      <dt className="text-xs text-dim">{f.name}</dt>
                      <dd>{f.value}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </div>
          ) : (
            !previewError && <Loading />
          )}
        </div>
      )}

      {step === 5 && !outcomes && (
        <div className="space-y-3 text-sm">
          <p>
            {chosen.length} automatisation(s) seront préparées dans{' '}
            {channels.find((c) => c.id === channelId)?.name ? `#${channels.find((c) => c.id === channelId)?.name}` : 'le salon choisi'}.
          </p>
          {chosen.some((c) => c.customized) && (
            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-1" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
              <span>
                Remplacer aussi les configurations déjà personnalisées (
                {chosen
                  .filter((c) => c.customized)
                  .map((c) => c.label)
                  .join(', ')}
                ). Sinon elles sont conservées.
              </span>
            </label>
          )}
          <label className="flex items-start gap-2">
            <input type="checkbox" className="mt-1" checked={activate} onChange={(e) => setActivate(e.target.checked)} />
            <span>Activer ces automatisations maintenant (sinon elles restent désactivées et vous les activez une à une).</span>
          </label>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void apply()}>
            {busy ? 'Enregistrement…' : 'Confirmer et enregistrer'}
          </button>
        </div>
      )}
      {step === 5 && outcomes && (
        <div className="space-y-2 text-sm" role="status">
          <p className="font-medium">Configuration enregistrée.</p>
          <ul className="space-y-1">
            {outcomes.map((o) => (
              <li key={o.key} className={o.state === 'erreur' ? 'text-signal' : 'text-dim'}>
                {labelOf(o.key)} : {o.state === 'ok' ? 'préparée' : o.state === 'conservee' ? 'conservée' : 'refusée'}
                {o.message ? ` (${o.message})` : ''}
              </li>
            ))}
          </ul>
        </div>
      )}

      {!(step === 5 && outcomes) && (
        <footer className="flex justify-between gap-2">
          <button type="button" className="btn" disabled={step === 0 || busy} onClick={() => setStep((s) => s - 1)}>
            Précédent
          </button>
          {nextHint && (
            <p className="self-center text-xs text-dim" role="note">
              {nextHint}
            </p>
          )}
          {step < 5 && (
            <button type="button" className="btn btn-primary" disabled={!canNext} onClick={() => setStep((s) => s + 1)}>
              Suivant
            </button>
          )}
        </footer>
      )}
    </section>
  );
}
