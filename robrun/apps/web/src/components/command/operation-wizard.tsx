'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import {
  DIFFICULTY_LABEL,
  KIND_LABEL,
  OPERATION_TEMPLATES,
  OP_DIFFICULTIES,
  WEEKDAY_LABEL,
  formatMinute,
  templateOf,
  type OpDifficulty,
} from '@robrun/core/src/command/templates';
import { api } from '@/lib/client-api';
import { useFeedback } from '../feedback';
import { Empty, Loading } from '../ui/states';
import { kindLabel, useGet } from './command-shared';

interface Draft {
  kind: string;
  templateKey: string | null;
  title: string;
  startsAtLocal: string;
  durationMinutes: number;
  capacity: string;
  minParticipants: string;
  difficulty: OpDifficulty;
  leaderDiscordId: string | null;
  leaderName: string;
  squadIds: string[];
  objectives: { label: string; isMain: boolean }[];
  teamChecklist: string[];
  personalChecklist: string[];
  loadout: { assetId: string; label: string; quantity: number; perMember: boolean }[];
  prerequisites: string;
  briefing: string;
}
const STEPS = ['Type', 'Point de départ', 'Date', 'Équipe', 'Équipement et objectifs', 'Briefing', 'Publication'] as const;

const blank = (kind: string): Draft => ({
  kind,
  templateKey: null,
  title: '',
  startsAtLocal: '',
  durationMinutes: 120,
  capacity: '',
  minParticipants: '',
  difficulty: 'STANDARD',
  leaderDiscordId: null,
  leaderName: '',
  squadIds: [],
  objectives: [],
  teamChecklist: [],
  personalChecklist: [],
  loadout: [],
  prerequisites: '',
  briefing: '',
});
function fromTemplate(key: string): Draft {
  const t = templateOf(key);
  if (!t) return blank(key);
  return {
    ...blank(t.key),
    templateKey: t.key,
    title: t.label,
    durationMinutes: t.durationMinutes,
    difficulty: t.difficulty,
    minParticipants: t.minParticipants ? String(t.minParticipants) : '',
    objectives: [{ label: t.mainObjective, isMain: true }, ...t.secondaryObjectives.map((label) => ({ label, isMain: false }))],
    teamChecklist: [...t.teamChecklist],
    personalChecklist: [...t.personalChecklist],
    prerequisites: t.prerequisites,
    briefing: t.briefing,
  };
}

/** Prochaine date (heure de Paris) correspondant à un jour de semaine (1 = lundi) et à une heure, au format du formulaire. */
function nextSlot(weekday: number, minute: number): string {
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
  const d = new Date(`${today}T12:00:00Z`);
  for (let i = 0; i < 8; i++) {
    const wd = d.getUTCDay() === 0 ? 7 : d.getUTCDay();
    if (wd === weekday && i > 0) break;
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return `${d.toISOString().slice(0, 10)}T${formatMinute(minute).replace('h', ':')}`;
}

interface PlanSrc {
  plan: {
    kind: string;
    templateKey: string | null;
    difficulty: string;
    prerequisites: string;
    briefing: string;
    minParticipants: number | null;
    objectives: { label: string; isMain: boolean }[];
    checklist: { scope: 'TEAM' | 'PERSONAL'; label: string }[];
    loadout: { assetId: string; label: string; quantity: number; perMember: boolean }[];
    squads: { id: string }[];
  };
}

export function OperationWizard({
  csrfToken,
  copyFrom,
  canUpdate,
}: {
  csrfToken: string;
  copyFrom: string | undefined;
  canUpdate: boolean;
}) {
  const router = useRouter();
  const fb = useFeedback();
  const [step, setStep] = useState(0);
  const [d, setD] = useState<Draft>(() => blank('other'));
  const [busy, setBusy] = useState(false);
  // Clé d'idempotence : un double clic ou un renvoi du formulaire ne crée jamais deux opérations.
  const [idemKey] = useState(() => crypto.randomUUID().replace(/-/g, ''));
  const [publish, setPublish] = useState(false);
  const [state, setState] = useState<'DRAFT' | 'REGISTRATION'>('REGISTRATION');
  const [issues, setIssues] = useState<string[]>([]);
  const src = useGet<PlanSrc & { lessons: unknown[] }>(copyFrom ? `/api/command/operations/${copyFrom}` : null);
  const srcEvent = useGet<{
    event: { title: string; durationMinutes: number | null; capacity: number | null; description: string; objective: string };
  }>(copyFrom ? `/api/events/${copyFrom}` : null);
  const [copied, setCopied] = useState(false);

  // Duplication : on reprend le CONTENU (plan, objectifs, équipement), jamais les inscrits, présences, résultats, débriefing ni budget.
  useEffect(() => {
    if (!copyFrom || copied || !src.data || !srcEvent.data) return;
    const p = src.data.plan;
    const e = srcEvent.data.event;
    const t = timer(() => {
      setD({
        ...blank(p.kind),
        kind: p.kind,
        templateKey: p.templateKey,
        title: `${e.title} (copie)`.slice(0, 120),
        durationMinutes: e.durationMinutes ?? 120,
        capacity: e.capacity ? String(e.capacity) : '',
        minParticipants: p.minParticipants ? String(p.minParticipants) : '',
        difficulty: (OP_DIFFICULTIES as readonly string[]).includes(p.difficulty) ? (p.difficulty as OpDifficulty) : 'STANDARD',
        squadIds: p.squads.map((s) => s.id),
        objectives: p.objectives.map((o) => ({ label: o.label, isMain: o.isMain })),
        teamChecklist: p.checklist.filter((c) => c.scope === 'TEAM').map((c) => c.label),
        personalChecklist: p.checklist.filter((c) => c.scope === 'PERSONAL').map((c) => c.label),
        loadout: p.loadout.map((l) => ({ assetId: l.assetId, label: l.label, quantity: l.quantity, perMember: l.perMember })),
        prerequisites: p.prerequisites,
        briefing: p.briefing,
      });
      setCopied(true);
      setStep(2);
    });
    return () => clearTimeout(t);
  }, [copyFrom, copied, src.data, srcEvent.data]);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  const tpl = d.templateKey ? templateOf(d.templateKey) : undefined;

  async function submit(asDraft: boolean) {
    if (busy) return;
    setBusy(true);
    setIssues([]);
    const r = await api<{ eventId: string; lifecycle: string }>('/api/command/operations', csrfToken, {
      method: 'POST',
      json: {
        event: {
          title: d.title,
          startsAtLocal: d.startsAtLocal,
          durationMinutes: d.durationMinutes,
          capacity: d.capacity ? Number(d.capacity) : null,
          objective: d.objectives.find((o) => o.isMain)?.label.slice(0, 1000) ?? '',
          ...(d.leaderDiscordId ? { organizerId: d.leaderDiscordId } : {}),
        },
        plan: {
          kind: d.kind,
          templateKey: d.templateKey,
          difficulty: d.difficulty,
          prerequisites: d.prerequisites,
          briefing: d.briefing,
          minParticipants: d.minParticipants ? Number(d.minParticipants) : null,
          leaderDiscordId: d.leaderDiscordId,
          objectives: d.objectives.filter((o) => o.label.trim()),
          checklist: [
            ...d.teamChecklist.map((label) => ({ scope: 'TEAM' as const, label })),
            ...d.personalChecklist.map((label) => ({ scope: 'PERSONAL' as const, label })),
          ].filter((c) => c.label.trim()),
          loadout: d.loadout,
          squadIds: d.squadIds,
        },
        state: asDraft ? 'DRAFT' : state,
        publishToDiscord: !asDraft && publish,
        idempotencyKey: idemKey,
      },
    });
    setBusy(false);
    if (r.ok) {
      fb.success(asDraft ? 'Brouillon enregistré : seuls les responsables le voient.' : 'Opération créée.');
      router.push(`/commandement/operations/${r.data.eventId}`);
    } else {
      setIssues([r.message]);
      fb.error(r.message);
    }
  }

  const canNext = (step === 2 ? d.title.trim().length > 0 && d.startsAtLocal.length >= 16 : true) && !busy;

  return (
    <div className="space-y-5">
      <nav aria-label="Étapes de création" className="cc-tabs">
        <ol className="flex flex-wrap gap-1.5">
          {STEPS.map((s, i) => (
            <li key={s}>
              <button
                type="button"
                className="cc-tab"
                aria-current={i === step ? 'step' : undefined}
                disabled={i > step && !(i <= 2 || d.title.trim() !== '')}
                onClick={() => setStep(i)}
              >
                <span className="tabular-nums text-dim">{i + 1}</span> {s}
              </button>
            </li>
          ))}
        </ol>
      </nav>
      {copyFrom && !copied && <Loading />}
      {copyFrom && copied && (
        <p className="rounded-lg border border-line bg-[var(--u-soft)] p-3 text-sm">
          Copie d’une ancienne opération : le plan, les objectifs et l’équipement sont repris. Les inscrits, présences, résultats,
          débriefing, dépenses et récompenses ne sont jamais copiés.
        </p>
      )}

      <section className="card space-y-4 p-4 sm:p-5" aria-labelledby="wz-title">
        <h2 id="wz-title" className="sec-title">
          {step + 1}. {STEPS[step]}
        </h2>

        {step === 0 && (
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {OPERATION_TEMPLATES.map((t) => (
              <li key={t.key}>
                <button
                  type="button"
                  className="cc-card w-full p-3 text-left"
                  aria-pressed={d.kind === t.key}
                  onClick={() => {
                    setD((x) => ({ ...fromTemplate(t.key), title: x.title || t.label, startsAtLocal: x.startsAtLocal }));
                    setStep(1);
                  }}
                >
                  <strong>{KIND_LABEL[t.key]}</strong>
                  <span className="mt-1 block text-sm text-dim">{t.summary}</span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {step === 1 && (
          <div className="space-y-3">
            <p className="text-sm text-dim">
              {tpl
                ? `Modèle « ${tpl.label} » appliqué : objectifs, cases de préparation et briefing sont pré-remplis et modifiables.`
                : 'Aucun modèle : vous partez d’une page vide.'}
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn" onClick={() => setStep(2)}>
                Continuer avec ce modèle
              </button>
              <button
                type="button"
                className="btn-quiet btn"
                onClick={() => setD((x) => ({ ...blank(x.kind), title: x.title, startsAtLocal: x.startsAtLocal }))}
              >
                Partir de zéro
              </button>
              <Link href="/commandement?vue=calendrier" className="btn-quiet btn">
                Dupliquer une ancienne opération (depuis sa fiche)
              </Link>
            </div>
            {tpl && (
              <p className="text-xs text-dim">
                Les modèles ne contiennent que de l’organisation. Pour les faits du jeu, consultez{' '}
                <Link className="underline" href={`/encyclopedie/recherche?q=${encodeURIComponent(tpl.knowledgeQuery)}`}>
                  l’encyclopédie
                </Link>
                .
              </p>
            )}
          </div>
        )}

        {step === 2 && <DateStep d={d} set={set} />}
        {step === 3 && <TeamStep d={d} set={set} canUpdate={canUpdate} />}
        {step === 4 && <GearStep d={d} set={set} />}
        {step === 5 && (
          <div className="space-y-3">
            <label className="block text-sm">
              Briefing
              <textarea
                className="input mt-1 block min-h-40 w-full"
                maxLength={4000}
                value={d.briefing}
                onChange={(e) => set('briefing', e.target.value)}
              />
            </label>
            <label className="block text-sm">
              Prérequis
              <input
                className="input mt-1 block w-full"
                maxLength={1000}
                value={d.prerequisites}
                onChange={(e) => set('prerequisites', e.target.value)}
              />
            </label>
            <BriefingPreview d={d} />
          </div>
        )}
        {step === 6 && (
          <div className="space-y-4">
            <BriefingPreview d={d} />
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">État à la création</legend>
              <label className="flex items-start gap-2 text-sm">
                <input type="radio" name="st" checked={state === 'REGISTRATION'} onChange={() => setState('REGISTRATION')} />
                <span>Inscriptions ouvertes : visible des membres autorisés dès maintenant.</span>
              </label>
              <label className="flex items-start gap-2 text-sm">
                <input type="radio" name="st" checked={state === 'DRAFT'} onChange={() => setState('DRAFT')} />
                <span>Brouillon : seuls les responsables le voient, aucune publication ni rappel.</span>
              </label>
            </fieldset>
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={publish && state !== 'DRAFT'}
                disabled={state === 'DRAFT'}
                onChange={(e) => setPublish(e.target.checked)}
              />
              <span>Publier aussi sur Discord (salon réglé par l’administration). Le message est ensuite mis à jour, jamais répété.</span>
            </label>
            {issues.length > 0 && (
              <p role="alert" className="text-sm text-[#e0675a]">
                {issues.join(' ')}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="btn"
                disabled={busy || d.title.trim() === '' || d.startsAtLocal === ''}
                onClick={() => void submit(state === 'DRAFT')}
              >
                {state === 'DRAFT' ? 'Enregistrer le brouillon' : 'Confirmer la création'}
              </button>
              {state !== 'DRAFT' && (
                <button
                  type="button"
                  className="btn-quiet btn"
                  disabled={busy || d.title.trim() === '' || d.startsAtLocal === ''}
                  onClick={() => void submit(true)}
                >
                  Enregistrer en brouillon à la place
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      <div className="flex justify-between gap-2">
        <button type="button" className="btn-quiet btn" disabled={step === 0} onClick={() => setStep((s) => Math.max(s - 1, 0))}>
          Précédent
        </button>
        {step < 6 && step !== 0 && (
          <button type="button" className="btn" disabled={!canNext} onClick={() => setStep((s) => Math.min(s + 1, 6))}>
            Suivant
          </button>
        )}
      </div>
    </div>
  );
}

const timer = (fn: () => void) => setTimeout(fn, 0);

function DateStep({ d, set }: { d: Draft; set: <K extends keyof Draft>(k: K, v: Draft[K]) => void }) {
  const team = useGet<{
    team: { declaredCount: number; best: { weekday: number; startMinute: number; endMinute: number; count: number; names: string[] }[] };
  }>('/api/command/availability/team');
  const conf = useGet<{ conflicts: { id: string; title: string; startsAt: string }[] }>(
    d.startsAtLocal.length >= 16
      ? `/api/command/conflicts?startsAtLocal=${encodeURIComponent(d.startsAtLocal)}&durationMinutes=${d.durationMinutes}`
      : null,
  );
  return (
    <div className="space-y-4">
      <label className="block text-sm">
        Nom de l’opération
        <input
          className="input mt-1 block w-full max-w-lg"
          maxLength={120}
          value={d.title}
          onChange={(e) => set('title', e.target.value)}
        />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          Date et heure (heure de Paris)
          <input
            type="datetime-local"
            className="input mt-1 block w-full"
            value={d.startsAtLocal}
            onChange={(e) => set('startsAtLocal', e.target.value)}
          />
        </label>
        <label className="block text-sm">
          Durée (minutes)
          <input
            type="number"
            min={15}
            max={1440}
            step={15}
            className="input mt-1 block w-full"
            value={d.durationMinutes}
            onChange={(e) => set('durationMinutes', Number(e.target.value))}
          />
        </label>
      </div>
      {conf.data && conf.data.conflicts.length > 0 && (
        <p className="rounded-lg border border-[#e0b04a] p-2.5 text-sm" role="status">
          Chevauche : {conf.data.conflicts.map((c) => c.title).join(', ')}. Ce n’est pas bloquant.
        </p>
      )}
      <div>
        <h3 className="text-sm font-medium">Meilleurs créneaux d’après les disponibilités déclarées</h3>
        {team.error && <p className="text-xs text-dim">Visible seulement des responsables.</p>}
        {team.data?.team.best.length === 0 && <Empty>Pas encore assez de disponibilités déclarées pour proposer un créneau.</Empty>}
        {team.data && team.data.team.best.length > 0 && (
          <ul className="mt-2 flex flex-wrap gap-2">
            {team.data.team.best.slice(0, 6).map((b) => (
              <li key={`${b.weekday}-${b.startMinute}`}>
                <button
                  type="button"
                  className="cc-pill cursor-pointer"
                  onClick={() => set('startsAtLocal', nextSlot(b.weekday, b.startMinute))}
                >
                  {WEEKDAY_LABEL[b.weekday]} {formatMinute(b.startMinute)} · {b.count} dispo
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-1 text-xs text-dim">Déclarations volontaires, jamais déduites du statut Discord.</p>
      </div>
    </div>
  );
}

function TeamStep({ d, set, canUpdate }: { d: Draft; set: <K extends keyof Draft>(k: K, v: Draft[K]) => void; canUpdate: boolean }) {
  const squads = useGet<{ squads: { id: string; name: string; memberCount: number }[] }>('/api/command/squads');
  const org = useGet<{ organizers: { id: string; name: string }[] }>(canUpdate ? '/api/events/organizers' : null);
  const cfg = useGet<{ settings: { defaultCapacity: number | null } }>('/api/command/settings');
  const usual = cfg.data?.settings.defaultCapacity ?? null;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block text-sm">
          Places maximum
          <input
            type="number"
            min={1}
            max={500}
            className="input mt-1 block w-full"
            value={d.capacity}
            onChange={(e) => set('capacity', e.target.value)}
            placeholder="Illimité"
          />
          {usual !== null && d.capacity !== String(usual) && (
            <button
              type="button"
              className="mt-1 min-h-11 text-xs underline hover:text-fg lg:min-h-0"
              onClick={() => set('capacity', String(usual))}
            >
              Utiliser la taille habituelle du clan ({usual} places)
            </button>
          )}
        </label>
        <label className="block text-sm">
          Effectif minimum
          <input
            type="number"
            min={1}
            max={500}
            className="input mt-1 block w-full"
            value={d.minParticipants}
            onChange={(e) => set('minParticipants', e.target.value)}
          />
        </label>
        <label className="block text-sm">
          Difficulté
          <select
            className="input mt-1 block w-full"
            value={d.difficulty}
            onChange={(e) => set('difficulty', e.target.value as OpDifficulty)}
          >
            {OP_DIFFICULTIES.map((x) => (
              <option key={x} value={x}>
                {DIFFICULTY_LABEL[x]}
              </option>
            ))}
          </select>
        </label>
      </div>
      {canUpdate && (
        <label className="block text-sm">
          Responsable
          <select
            className="input mt-1 block w-full max-w-sm"
            value={d.leaderDiscordId ?? ''}
            onChange={(e) => {
              const o = org.data?.organizers.find((x) => x.id === e.target.value);
              set('leaderDiscordId', o?.id ?? null);
              set('leaderName', o?.name ?? '');
            }}
          >
            <option value="">Moi</option>
            {org.data?.organizers.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <fieldset>
        <legend className="text-sm font-medium">Escouades concernées</legend>
        {squads.data?.squads.length === 0 && <p className="text-sm text-dim">Aucune escouade : créez-en depuis l’onglet Escouades.</p>}
        <div className="mt-1 flex flex-wrap gap-2">
          {squads.data?.squads.map((s) => (
            <label key={s.id} className="cc-pill cursor-pointer">
              <input
                type="checkbox"
                className="mr-1"
                checked={d.squadIds.includes(s.id)}
                onChange={(e) => set('squadIds', e.target.checked ? [...d.squadIds, s.id] : d.squadIds.filter((x) => x !== s.id))}
              />
              {s.name}
            </label>
          ))}
        </div>
        <p className="mt-1 text-xs text-dim">
          Les membres s’inscrivent eux-mêmes ; vous retenez les participants une fois les inscriptions reçues.
        </p>
      </fieldset>
    </div>
  );
}

function GearStep({ d, set }: { d: Draft; set: <K extends keyof Draft>(k: K, v: Draft[K]) => void }) {
  const [q, setQ] = useState('');
  const res = useGet<{ assets: { id: string; label: string; category: string }[] }>(
    q.trim().length >= 2 ? `/api/command/assets?q=${encodeURIComponent(q.trim())}` : null,
  );
  const lists = useMemo(
    () =>
      [
        [
          'Objectifs',
          d.objectives.map((o) => o.label),
          (v: string[]) =>
            set(
              'objectives',
              v.map((label, i) => ({ label, isMain: d.objectives[i]?.isMain ?? false })),
            ),
        ],
        ['Cases pour l’équipe', d.teamChecklist, (v: string[]) => set('teamChecklist', v)],
        ['Cases pour chaque membre', d.personalChecklist, (v: string[]) => set('personalChecklist', v)],
      ] as const,
    [d.objectives, d.teamChecklist, d.personalChecklist, set],
  );
  return (
    <div className="space-y-5">
      <div className="grid gap-4 lg:grid-cols-3">
        {lists.map(([label, items, update]) => (
          <fieldset key={label} className="space-y-1.5">
            <legend className="text-sm font-medium">{label}</legend>
            {items.map((it, i) => (
              <div key={i} className="flex gap-1">
                <input
                  className="input w-full"
                  aria-label={`${label} ${i + 1}`}
                  maxLength={200}
                  value={it}
                  onChange={(e) => update(items.map((x, j) => (j === i ? e.target.value : x)))}
                />
                <button
                  type="button"
                  className="btn-quiet btn !px-2"
                  aria-label="Retirer"
                  onClick={() => update(items.filter((_, j) => j !== i))}
                >
                  ×
                </button>
              </div>
            ))}
            <button type="button" className="btn-quiet btn !py-1 text-sm" onClick={() => update([...items, ''])}>
              Ajouter
            </button>
          </fieldset>
        ))}
      </div>
      <div className="space-y-2">
        <h3 className="text-sm font-medium">Équipement recommandé</h3>
        {d.loadout.length === 0 && (
          <p className="text-sm text-dim">Aucun objet. Cherchez dans le catalogue central (aucun nom saisi à la main).</p>
        )}
        <ul className="space-y-1 text-sm">
          {d.loadout.map((l, i) => (
            <li key={l.assetId} className="flex items-center justify-between gap-2">
              <span>
                {l.label} × {l.quantity} {l.perMember ? 'par membre' : 'au total'}
              </span>
              <button
                type="button"
                className="btn-quiet btn !py-1 text-xs"
                onClick={() =>
                  set(
                    'loadout',
                    d.loadout.filter((_, j) => j !== i),
                  )
                }
              >
                Retirer
              </button>
            </li>
          ))}
        </ul>
        <input
          className="input block w-full max-w-md"
          placeholder="Chercher un objet (2 lettres minimum)"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Chercher un objet"
        />
        {res.data && (
          <ul className="max-h-44 max-w-md overflow-auto rounded-lg border border-line">
            {res.data.assets.map((a) => (
              <li key={a.id}>
                <button
                  type="button"
                  className="w-full px-3 py-2 text-left text-sm hover:bg-[var(--u-soft)]"
                  onClick={() => {
                    if (!d.loadout.some((l) => l.assetId === a.id))
                      set('loadout', [...d.loadout, { assetId: a.id, label: a.label, quantity: 1, perMember: true }]);
                    setQ('');
                  }}
                >
                  {a.label} <span className="text-xs text-dim">· {a.category}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function BriefingPreview({ d }: { d: Draft }) {
  return (
    <div className="cc-deck space-y-2 p-4" aria-label="Aperçu du briefing">
      <p className="cc-label">Aperçu · {kindLabel(d.kind)}</p>
      <h3 className="display text-xl">{d.title || 'Sans titre'}</h3>
      <p className="text-sm text-dim">
        {d.startsAtLocal ? d.startsAtLocal.replace('T', ' à ') : 'Date à choisir'} · {DIFFICULTY_LABEL[d.difficulty]}
        {d.capacity ? ` · ${d.capacity} places` : ''}
        {d.minParticipants ? ` · minimum ${d.minParticipants}` : ''}
      </p>
      {d.objectives.filter((o) => o.label.trim()).length > 0 && (
        <ul className="list-inside list-disc text-sm">
          {d.objectives
            .filter((o) => o.label.trim())
            .map((o, i) => (
              <li key={i}>
                {o.isMain ? '★ ' : ''}
                {o.label}
              </li>
            ))}
        </ul>
      )}
      {d.briefing && <p className="whitespace-pre-line text-sm">{d.briefing}</p>}
      {d.loadout.length > 0 && (
        <p className="text-sm text-dim">Équipement : {d.loadout.map((l) => `${l.label} ×${l.quantity}`).join(', ')}</p>
      )}
    </div>
  );
}
