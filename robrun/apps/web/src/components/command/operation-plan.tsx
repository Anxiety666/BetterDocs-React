'use client';

import Link from 'next/link';
import { GameIcon } from '../ui/game-icon';
import { OPERATION_KIND_ICON } from '@/lib/premium-art';
import type { CardMap } from '@robrun/core/src/identity/view';
import { CardAvatar, cardOf } from '../identity/card-bits';
import { useState } from 'react';
import {
  DIFFICULTY_LABEL,
  LIFECYCLE_LABEL,
  OPERATION_TEMPLATES,
  nextLifecycles,
  templateOf,
  type Lifecycle,
} from '@robrun/core/src/command/templates';
import { RECURRENCE_LABEL, RECURRENCES } from '@robrun/core/src/command/calendar';
import { api } from '@/lib/client-api';
import { useFeedback } from '../feedback';
import { Empty, ErrorBox, Loading } from '../ui/states';
import { GameItemVisual } from '../assets/game-images';
import { GlyphNote, glyphKindOf } from '../ui/glyphs';
import { TeamReadinessPanel } from './team-readiness';
import { ReadinessPill, fmtDay, fmtTime, fmtWhen, kindLabel, useGet } from './command-shared';

interface PlanView {
  eventId: string;
  kind: string;
  templateKey: string | null;
  difficulty: string;
  lifecycle: Lifecycle;
  prerequisites: string;
  briefing: string;
  minParticipants: number | null;
  budgetEstimate: string | null;
  version: number;
  recurrenceGroupId: string | null;
  objectives: { id: string; label: string; isMain: boolean; status: string }[];
  checklist: { id: string; scope: 'TEAM' | 'PERSONAL'; label: string; done: boolean; progress?: string }[];
  loadout: { id: string; assetId: string; label: string; quantity: number; perMember: boolean; alternative: string | null }[];
  needs: { assetId: string; label: string; needed: number; available: number; missing: number; alternative: string | null }[];
  squads: { id: string; name: string }[];
  roster: { userId: string; name: string; slot: string; attended: string | null }[];
  registrations: { present: number; maybe: number; absent: number };
  readiness: { score: number | null; state: 'unknown' | 'low' | 'partial' | 'ready' };
  debrief: { difficulties: string; lessons: string; suggestions: string; financialNote: string | null } | null;
  canManage: boolean;
  candidates: { userId: string; name: string; response: string }[];
}
interface PlanData {
  serverNow: string;
  cards?: CardMap;
  plan: PlanView;
  lessons: { eventId: string; title: string; startsAt: string; lessons: string; suggestions: string }[];
}
interface EventData {
  serverNow: string;
  event: {
    id: string;
    title: string;
    description: string;
    objective: string;
    startsAt: string;
    endsAt: string | null;
    capacity: number | null;
    spotsLeft: number | null;
    status: 'OPEN' | 'CANCELLED';
    phase: 'upcoming' | 'started' | 'past' | 'cancelled';
    organizerName: string;
    counts: { present: number; maybe: number; absent: number };
    myResponse: 'PRESENT' | 'ABSENT' | 'MAYBE' | null;
    myAttendance: 'ATTENDED' | 'NO_SHOW' | null;
    canRespond: boolean;
    canManage: boolean;
  };
}

export function OperationPlan({
  id,
  csrfToken,
  canRespond,
  canCreate,
  canFinance,
}: {
  id: string;
  csrfToken: string;
  canRespond: boolean;
  canCreate: boolean;
  canFinance: boolean;
}) {
  const ev = useGet<EventData>(`/api/events/${id}`);
  const pl = useGet<PlanData>(`/api/command/operations/${id}`);
  const fb = useFeedback();
  const [busy, setBusy] = useState(false);

  if (ev.loading && !ev.data) return <Loading />;
  if (ev.error || !ev.data)
    return (
      <ErrorBox message={ev.error ?? 'Cette opération est introuvable ou vous ne pouvez pas la voir.'} onRetry={() => void ev.reload()} />
    );
  const e = ev.data.event;
  const reloadAll = () => {
    void ev.reload();
    void pl.reload();
  };
  async function respond(response: 'PRESENT' | 'ABSENT' | 'MAYBE') {
    setBusy(true);
    const r = await api(`/api/events/${id}/respond`, csrfToken, { method: 'POST', json: { response } });
    setBusy(false);
    if (r.ok) {
      fb.success(
        response === 'PRESENT' ? 'Inscription enregistrée.' : response === 'MAYBE' ? 'Noté : peut-être.' : 'Désinscription enregistrée.',
      );
      reloadAll();
    } else fb.error(r.message);
  }
  const plan = pl.data?.plan ?? null;
  const manage = plan?.canManage ?? e.canManage;

  return (
    <div className="space-y-5">
      <header className="cc-deck p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <p className="cc-label flex items-center gap-2">
              {plan && OPERATION_KIND_ICON[plan.kind] && <GameIcon id={OPERATION_KIND_ICON[plan.kind]!} size={28} />}
              {plan ? kindLabel(plan.kind) : 'Opération'}
            </p>
            <h2 className="display text-2xl sm:text-4xl">{e.title}</h2>
            <p className="text-sm text-dim">
              {fmtDay(e.startsAt)} à {fmtTime(e.startsAt)}
              {e.endsAt ? ` → ${fmtTime(e.endsAt)}` : ''} · organisée par {e.organizerName}
            </p>
            <div className="flex flex-wrap gap-2">
              {plan && (
                <span className="cc-pill" data-tone={e.status === 'CANCELLED' ? 'low' : 'live'}>
                  {e.status === 'CANCELLED' ? 'Annulée' : LIFECYCLE_LABEL[plan.lifecycle]}
                </span>
              )}
              {plan && <span className="cc-pill">{DIFFICULTY_LABEL[plan.difficulty as keyof typeof DIFFICULTY_LABEL]}</span>}
              {plan && <ReadinessPill r={plan.readiness} />}
              <span className="cc-pill">
                {e.counts.present} inscrit{e.counts.present > 1 ? 's' : ''}
                {e.capacity ? ` / ${e.capacity}` : ''}
              </span>
            </div>
          </div>
          <div className="space-y-2">
            {canRespond && e.canRespond && (
              <div role="group" aria-label="Mon inscription" className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn"
                  aria-pressed={e.myResponse === 'PRESENT'}
                  disabled={busy}
                  onClick={() => void respond('PRESENT')}
                >
                  {e.myResponse === 'PRESENT' ? '✓ Inscrit' : 'Je m’inscris'}
                </button>
                <button
                  type="button"
                  className="btn-quiet btn"
                  aria-pressed={e.myResponse === 'MAYBE'}
                  disabled={busy}
                  onClick={() => void respond('MAYBE')}
                >
                  Peut-être
                </button>
                {e.myResponse && e.myResponse !== 'ABSENT' && (
                  <button type="button" className="btn-quiet btn" disabled={busy} onClick={() => void respond('ABSENT')}>
                    Me désinscrire
                  </button>
                )}
              </div>
            )}
            <p className="text-xs text-dim">
              S’inscrire annonce votre venue ; la participation est validée par le responsable, la présence réelle est marquée après
              l’opération.
            </p>
          </div>
        </div>
        {(e.description || e.objective) && (
          <div className="mt-4 space-y-1 border-t border-line pt-4 text-sm">
            {e.objective && (
              <p>
                <strong>Objectif :</strong> {e.objective}
              </p>
            )}
            {e.description && <p className="whitespace-pre-line text-dim">{e.description}</p>}
          </div>
        )}
      </header>

      {pl.loading && !pl.data && <Loading />}
      {!plan && !pl.loading && (
        <section className="card space-y-3 p-4">
          <h2 className="sec-title">Plan de l’opération</h2>
          {manage && e.status === 'OPEN' ? (
            <CreatePlan id={id} csrfToken={csrfToken} onDone={reloadAll} />
          ) : (
            <Empty>Cette opération n’a pas encore de plan détaillé (briefing, équipement, checklist).</Empty>
          )}
        </section>
      )}
      {plan && pl.data && (
        <PlanBody
          id={id}
          csrfToken={csrfToken}
          plan={plan}
          lessons={pl.data.lessons}
          cards={pl.data.cards}
          event={e}
          canCreate={canCreate}
          canFinance={canFinance}
          canRespond={canRespond}
          onChange={reloadAll}
        />
      )}
    </div>
  );
}

function CreatePlan({ id, csrfToken, onDone }: { id: string; csrfToken: string; onDone: () => void }) {
  const fb = useFeedback();
  const [key, setKey] = useState('other');
  const t = templateOf(key);
  async function create() {
    const tpl = templateOf(key)!;
    const r = await api(`/api/command/operations/${id}`, csrfToken, {
      method: 'PUT',
      json: {
        expectedVersion: null,
        kind: tpl.key,
        templateKey: tpl.key,
        difficulty: tpl.difficulty,
        prerequisites: tpl.prerequisites,
        briefing: tpl.briefing,
        minParticipants: tpl.minParticipants,
        objectives: [
          ...(tpl.mainObjective ? [{ label: tpl.mainObjective, isMain: true }] : []),
          ...tpl.secondaryObjectives.map((label) => ({ label, isMain: false })),
        ],
        checklist: [
          ...tpl.teamChecklist.map((label) => ({ scope: 'TEAM' as const, label })),
          ...tpl.personalChecklist.map((label) => ({ scope: 'PERSONAL' as const, label })),
        ],
      },
    });
    if (r.ok) {
      fb.success('Plan créé : modifiez-le librement.');
      onDone();
    } else fb.error(r.message);
  }
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        void create();
      }}
    >
      <label className="block text-sm">
        Partir d’un modèle
        <select className="input mt-1 block w-full max-w-sm" value={key} onChange={(e) => setKey(e.target.value)}>
          {OPERATION_TEMPLATES.map((o) => (
            <option key={o.key} value={o.key}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      {t && (
        <p className="text-sm text-dim">
          {t.summary} Tout est modifiable ensuite. Les modèles ne contiennent que de l’organisation : consultez l’encyclopédie pour les
          faits du jeu.
        </p>
      )}
      <button className="btn">Créer le plan</button>
    </form>
  );
}

function PlanBody({
  id,
  csrfToken,
  plan,
  lessons,
  event,
  canCreate,
  canFinance,
  canRespond,
  cards,
  onChange,
}: {
  id: string;
  csrfToken: string;
  plan: PlanView;
  lessons: PlanData['lessons'];
  cards?: CardMap;
  event: EventData['event'];
  canCreate: boolean;
  canFinance: boolean;
  canRespond: boolean;
  onChange: () => void;
}) {
  const fb = useFeedback();
  const manage = plan.canManage;
  const cancelled = event.status === 'CANCELLED';
  const [briefing, setBriefing] = useState<string | null>(null);

  async function act(body: unknown, ok: string) {
    const r = await api<Record<string, unknown>>(`/api/command/operations/${id}/actions`, csrfToken, { method: 'POST', json: body });
    if (r.ok) {
      fb.success(ok);
      onChange();
      return true;
    }
    fb.error(r.message);
    return false;
  }
  async function savePlan(patch: Record<string, unknown>, ok = 'Enregistré.') {
    const r = await api(`/api/command/operations/${id}`, csrfToken, { method: 'PUT', json: { expectedVersion: plan.version, ...patch } });
    if (r.ok) {
      fb.success(ok);
      onChange();
      return true;
    }
    fb.error(r.message);
    if (r.status === 409) onChange();
    return false;
  }

  const team = plan.checklist.filter((c) => c.scope === 'TEAM');
  const personal = plan.checklist.filter((c) => c.scope === 'PERSONAL');
  const started = event.phase === 'started' || event.phase === 'past';

  return (
    <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
      <div className="space-y-5">
        {manage && !cancelled && (
          <TeamReadinessPanel
            id={id}
            reloadKey={
              plan.version * 10_000 +
              plan.checklist.filter((c) => c.done).length * 100 +
              plan.roster.length +
              plan.registrations.present * 1000
            }
          />
        )}
        {manage && !cancelled && (
          <section className="card space-y-2 p-4" aria-labelledby="pl-life">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="pl-life" className="sec-title">
                État de l’opération
              </h2>
              {canCreate && (
                <Link href={`/commandement/nouvelle?copie=${id}`} className="btn-quiet btn !py-1 text-sm">
                  Dupliquer (sans inscrits ni résultats)
                </Link>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="cc-pill" data-tone="live">
                {LIFECYCLE_LABEL[plan.lifecycle]}
              </span>
              {nextLifecycles(plan.lifecycle).map((l) => (
                <button
                  key={l}
                  type="button"
                  className="btn-quiet btn !py-1.5 text-sm"
                  disabled={(l === 'IN_PROGRESS' || l === 'DONE') && !started}
                  onClick={() => void act({ action: 'lifecycle', to: l }, `État : ${LIFECYCLE_LABEL[l]}.`)}
                >
                  → {LIFECYCLE_LABEL[l]}
                </button>
              ))}
            </div>
            <p className="text-xs text-dim">
              « En cours » et « Terminée » ne sont possibles qu’après l’heure de début. Pour annuler, utilisez l’administration des
              opérations (les inscrits sont prévenus).
            </p>
          </section>
        )}

        <section className="card space-y-3 p-4" aria-labelledby="pl-brief">
          <h2 id="pl-brief" className="sec-title">
            Briefing
          </h2>
          {manage && !cancelled ? (
            <form
              className="space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (briefing !== null) void savePlan({ briefing }, 'Briefing enregistré.').then((ok) => ok && setBriefing(null));
              }}
            >
              <label className="sr-only" htmlFor="brief">
                Briefing
              </label>
              <textarea
                id="brief"
                className="input block min-h-32 w-full"
                maxLength={4000}
                value={briefing ?? plan.briefing}
                onChange={(e) => setBriefing(e.target.value)}
              />
              <button className="btn !py-1.5" disabled={briefing === null}>
                Enregistrer le briefing
              </button>
            </form>
          ) : plan.briefing ? (
            <p className="whitespace-pre-line text-sm">{plan.briefing}</p>
          ) : (
            <Empty>Aucun briefing pour l’instant.</Empty>
          )}
          {plan.prerequisites && (
            <p className="text-sm">
              <strong>Prérequis :</strong> {plan.prerequisites}
            </p>
          )}
          {plan.budgetEstimate && (
            <p className="text-sm text-dim">
              Budget estimé (argent virtuel, indicatif) : {Number(plan.budgetEstimate).toLocaleString('fr-FR')}
            </p>
          )}
        </section>

        <section className="card space-y-3 p-4" aria-labelledby="pl-obj">
          <h2 id="pl-obj" className="sec-title">
            Objectifs
          </h2>
          {plan.objectives.length === 0 ? (
            <Empty>Aucun objectif défini.</Empty>
          ) : (
            <ul className="space-y-1 text-sm">
              {plan.objectives.map((o) => (
                <li key={o.id} className="flex flex-wrap items-center gap-2">
                  <span>
                    {o.isMain ? '★' : '·'} {o.label}
                  </span>
                  {o.status !== 'OPEN' && (
                    <span className="cc-pill" data-tone={o.status === 'DONE' ? 'ready' : 'low'}>
                      {o.status === 'DONE' ? 'Atteint' : 'Manqué'}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card space-y-3 p-4" aria-labelledby="pl-gear">
          <h2 id="pl-gear" className="sec-title">
            Équipement recommandé
          </h2>
          {plan.needs.length === 0 ? (
            <Empty>Aucun équipement recommandé.</Empty>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {plan.needs.map((n) => (
                <li key={n.assetId} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="flex items-center gap-3">
                    <GameItemVisual slug={n.assetId} kind={glyphKindOf(n.label)} className="h-9 w-16 shrink-0 text-dim" label={n.label} />
                    <span>
                      {n.label} <span className="text-dim">× {n.needed}</span>
                      {n.alternative && <span className="block text-xs text-dim">Alternative : {n.alternative}</span>}
                    </span>
                  </span>
                  <span className="cc-pill" data-tone={n.missing === 0 ? 'ready' : 'partial'}>
                    {n.missing === 0 ? 'Couvert' : `Manque ${n.missing}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-dim">
            Calculé d’après l’équipement que les participants retenus ont déclaré eux-mêmes. Aucune banque ni finance n’est modifiée.
          </p>
          <Link href="/strategie?onglet=equipement" className="text-sm underline">
            Composer l’équipement dans STRATEGY
          </Link>
          <p className="text-xs text-dim">
            Pour aller plus loin :{' '}
            <Link href="/academie" className="underline">
              guides de l’Académie
            </Link>
            {' · '}
            <Link href="/encyclopedie/recherche?type=WEAPON" className="underline">
              armes de l’encyclopédie
            </Link>
          </p>
          {manage && !cancelled && <LoadoutEditor plan={plan} onSave={(loadout) => savePlan({ loadout }, 'Équipement enregistré.')} />}
          {plan.needs.length > 0 && <GlyphNote />}
        </section>

        {(plan.debrief ?? (manage && started && !cancelled)) && (
          <Debrief
            id={id}
            plan={plan}
            canFinance={canFinance}
            manage={manage && started && !cancelled}
            onSave={(b) => act({ action: 'debrief', ...b }, 'Débriefing enregistré.')}
          />
        )}
      </div>

      <aside className="space-y-5">
        <section className="card space-y-2 p-4" aria-labelledby="pl-chk">
          <h2 id="pl-chk" className="sec-title">
            Préparation
          </h2>
          {team.length === 0 && personal.length === 0 && <Empty>Aucune case de préparation.</Empty>}
          {team.length > 0 && (
            <fieldset className="space-y-1">
              <legend className="text-xs text-dim">Pour l’équipe</legend>
              {team.map((c) => (
                <label key={c.id} className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={c.done}
                    disabled={!manage || cancelled}
                    onChange={(e) => void act({ action: 'tick', itemId: c.id, done: e.target.checked }, 'Case mise à jour.')}
                  />
                  <span className={c.done ? 'text-dim line-through' : ''}>{c.label}</span>
                </label>
              ))}
            </fieldset>
          )}
          {personal.length > 0 && (
            <fieldset className="space-y-1 border-t border-line pt-2">
              <legend className="text-xs text-dim">Pour moi</legend>
              {personal.map((c) => (
                <label key={c.id} className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={c.done}
                    disabled={!canRespond || cancelled}
                    onChange={(e) => void act({ action: 'tick', itemId: c.id, done: e.target.checked }, 'Case mise à jour.')}
                  />
                  <span className={c.done ? 'text-dim line-through' : ''}>
                    {c.label}
                    {c.progress && <span className="ml-2 text-xs text-dim">({c.progress} retenus)</span>}
                  </span>
                </label>
              ))}
            </fieldset>
          )}
        </section>

        <section className="card space-y-2 p-4" aria-labelledby="pl-roster">
          <h2 id="pl-roster" className="sec-title">
            Participants retenus
          </h2>
          <p className="text-xs text-dim">
            {plan.registrations.present} inscrit{plan.registrations.present > 1 ? 's' : ''}, {plan.registrations.maybe} incertain
            {plan.registrations.maybe > 1 ? 's' : ''}. Les inscriptions ne valent pas participation : le responsable retient ici titulaires
            et remplaçants.
          </p>
          {plan.roster.length === 0 ? (
            <Empty>Personne n’est encore retenu.</Empty>
          ) : (
            <ul className="space-y-1 text-sm">
              {plan.roster.map((r) => (
                <li key={r.userId} className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2">
                    <CardAvatar card={cardOf(cards, r.userId)} name={r.name} size={24} />
                    {r.name}
                  </span>
                  <span className="flex gap-1.5">
                    <span className="cc-pill">{r.slot === 'PRIMARY' ? 'Titulaire' : 'Remplaçant'}</span>
                    {r.attended && (
                      <span className="cc-pill" data-tone={r.attended === 'ATTENDED' ? 'ready' : 'low'}>
                        {r.attended === 'ATTENDED' ? 'Présent' : 'Absent'}
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {manage && !cancelled && (
            <RosterEditor
              plan={plan}
              onSave={(entries) => act({ action: 'roster', entries, expectedVersion: plan.version }, 'Participants retenus enregistrés.')}
            />
          )}
        </section>

        {plan.squads.length > 0 && (
          <section className="card space-y-1 p-4">
            <h2 className="sec-title">Escouades</h2>
            <p className="flex flex-wrap gap-1.5">
              {plan.squads.map((s) => (
                <span key={s.id} className="cc-pill">
                  {s.name}
                </span>
              ))}
            </p>
          </section>
        )}

        {lessons.length > 0 && (
          <section className="card space-y-2 p-4" aria-labelledby="pl-less">
            <h2 id="pl-less" className="sec-title">
              Leçons d’opérations similaires
            </h2>
            <ul className="space-y-2 text-sm">
              {lessons.map((l) => (
                <li key={l.eventId}>
                  <Link href={`/commandement/operations/${l.eventId}`} className="font-medium hover:text-[var(--u)]">
                    {l.title}
                  </Link>{' '}
                  <span className="text-xs text-dim">({fmtWhen(l.startsAt)})</span>
                  {l.lessons && <p className="text-dim">{l.lessons}</p>}
                  {l.suggestions && <p className="text-dim">Suggestion : {l.suggestions}</p>}
                </li>
              ))}
            </ul>
          </section>
        )}

        {manage && canCreate && !cancelled && (
          <SeriesForm
            onCreate={(rule, count) =>
              act({ action: 'series', rule, count }, 'Série créée : chaque occurrence est une opération indépendante.')
            }
          />
        )}
      </aside>
    </div>
  );
}

function SeriesForm({ onCreate }: { onCreate: (rule: string, count: number) => Promise<boolean> }) {
  const [rule, setRule] = useState<(typeof RECURRENCES)[number]>('WEEKLY');
  const [count, setCount] = useState(4);
  return (
    <section className="card space-y-2 p-4" aria-labelledby="pl-ser">
      <h2 id="pl-ser" className="sec-title">
        Répéter cette opération
      </h2>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void onCreate(rule, count);
        }}
      >
        <label className="text-xs text-dim">
          Rythme
          <select className="input mt-1 block" value={rule} onChange={(e) => setRule(e.target.value as typeof rule)}>
            {RECURRENCES.map((r) => (
              <option key={r} value={r}>
                {RECURRENCE_LABEL[r]}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-dim">
          Occurrences
          <input
            type="number"
            min={1}
            max={12}
            className="input mt-1 block w-20"
            value={count}
            onChange={(e) => setCount(Number(e.target.value))}
          />
        </label>
        <button className="btn !py-1.5">Créer</button>
      </form>
      <p className="text-xs text-dim">
        Même heure de Paris à chaque fois, y compris après un changement d’heure. Rien n’est publié sur Discord automatiquement.
      </p>
    </section>
  );
}

function RosterEditor({
  plan,
  onSave,
}: {
  plan: PlanView;
  onSave: (e: { userId: string; slot: 'PRIMARY' | 'SUBSTITUTE' }[]) => Promise<boolean>;
}) {
  const [sel, setSel] = useState<Record<string, 'PRIMARY' | 'SUBSTITUTE' | ''>>(() =>
    Object.fromEntries(plan.roster.map((r) => [r.userId, r.slot as 'PRIMARY' | 'SUBSTITUTE'])),
  );
  if (plan.candidates.length === 0) return <p className="text-xs text-dim">Aucun inscrit à retenir pour l’instant.</p>;
  return (
    <details className="border-t border-line pt-2">
      <summary className="cursor-pointer py-2 text-sm">Choisir les participants</summary>
      <ul className="space-y-1.5">
        {plan.candidates.map((c) => (
          <li key={c.userId} className="flex items-center justify-between gap-2 text-sm">
            <span>
              {c.name} <span className="text-xs text-dim">({c.response === 'PRESENT' ? 'inscrit' : 'peut-être'})</span>
            </span>
            <select
              className="input !py-1"
              aria-label={`Rôle de ${c.name}`}
              value={sel[c.userId] ?? ''}
              onChange={(e) => setSel({ ...sel, [c.userId]: e.target.value as 'PRIMARY' | 'SUBSTITUTE' | '' })}
            >
              <option value="">Non retenu</option>
              <option value="PRIMARY">Titulaire</option>
              <option value="SUBSTITUTE">Remplaçant</option>
            </select>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="btn mt-2 !py-1.5"
        onClick={() =>
          void onSave(
            Object.entries(sel)
              .filter(([, v]) => v)
              .map(([userId, slot]) => ({ userId, slot: slot as 'PRIMARY' | 'SUBSTITUTE' })),
          )
        }
      >
        Enregistrer
      </button>
    </details>
  );
}

function LoadoutEditor({ plan, onSave }: { plan: PlanView; onSave: (l: unknown[]) => Promise<boolean> }) {
  const [q, setQ] = useState('');
  const res = useGet<{ assets: { id: string; label: string; category: string }[] }>(
    q.trim().length >= 2 ? `/api/command/assets?q=${encodeURIComponent(q.trim())}` : null,
  );
  const current = plan.loadout.map((l) => ({
    id: l.id,
    assetId: l.assetId,
    label: l.label,
    quantity: l.quantity,
    perMember: l.perMember,
    alternative: l.alternative,
  }));
  return (
    <details className="border-t border-line pt-2">
      <summary className="cursor-pointer py-2 text-sm">Modifier l’équipement</summary>
      <label className="block text-xs text-dim">
        Chercher un objet du catalogue
        <input className="input mt-1 block w-full" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Au moins 2 lettres" />
      </label>
      {res.data && (
        <ul className="mt-1 max-h-40 overflow-auto rounded-lg border border-line">
          {res.data.assets.map((a) => (
            <li key={a.id}>
              <button
                type="button"
                className="w-full px-3 py-2 text-left text-sm hover:bg-[var(--u-soft)]"
                onClick={() =>
                  void onSave([...current, { assetId: a.id, label: a.label, quantity: 1, perMember: true }]).then(() => setQ(''))
                }
              >
                {a.label} <span className="text-xs text-dim">· {a.category}</span>
              </button>
            </li>
          ))}
          {res.data.assets.length === 0 && <li className="px-3 py-2 text-sm text-dim">Aucun objet trouvé.</li>}
        </ul>
      )}
      {current.length > 0 && (
        <ul className="mt-2 space-y-1 text-sm">
          {current.map((l, i) => (
            <li key={l.id} className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <GameItemVisual slug={l.assetId} kind={glyphKindOf(l.label)} className="h-8 w-14 shrink-0 text-dim" label={l.label} />
                <span>
                  {l.label} × {l.quantity} {l.perMember ? 'par membre' : 'au total'}
                </span>
              </span>
              <button type="button" className="btn-quiet btn !py-1 text-xs" onClick={() => void onSave(current.filter((_, j) => j !== i))}>
                Retirer
              </button>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}

function Debrief({
  plan,
  canFinance,
  manage,
  onSave,
}: {
  id: string;
  plan: PlanView;
  canFinance: boolean;
  manage: boolean;
  onSave: (b: Record<string, unknown>) => Promise<boolean>;
}) {
  const d = plan.debrief;
  const [f, setF] = useState({
    difficulties: d?.difficulties ?? '',
    lessons: d?.lessons ?? '',
    suggestions: d?.suggestions ?? '',
    financialNote: d?.financialNote ?? '',
  });
  const [obj, setObj] = useState<Record<string, string>>(() => Object.fromEntries(plan.objectives.map((o) => [o.id, o.status])));
  return (
    <section className="card space-y-3 p-4" aria-labelledby="pl-deb">
      <h2 id="pl-deb" className="sec-title">
        Débriefing
      </h2>
      {manage ? (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void onSave({
              ...f,
              ...(canFinance ? {} : { financialNote: undefined }),
              objectives: Object.entries(obj).map(([id, status]) => ({ id, status })),
            });
          }}
        >
          {plan.objectives.length > 0 && (
            <fieldset className="space-y-1">
              <legend className="text-xs text-dim">Objectifs</legend>
              {plan.objectives.map((o) => (
                <label key={o.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span>{o.label}</span>
                  <select
                    className="input !py-1"
                    value={obj[o.id]}
                    onChange={(e) => setObj({ ...obj, [o.id]: e.target.value })}
                    aria-label={`Résultat : ${o.label}`}
                  >
                    <option value="OPEN">Non renseigné</option>
                    <option value="DONE">Atteint</option>
                    <option value="MISSED">Manqué</option>
                  </select>
                </label>
              ))}
            </fieldset>
          )}
          {(['difficulties', 'lessons', 'suggestions'] as const).map((k) => (
            <label key={k} className="block text-xs text-dim">
              {k === 'difficulties'
                ? 'Difficultés rencontrées'
                : k === 'lessons'
                  ? 'Ce qu’on retient'
                  : 'Suggestions pour la prochaine fois'}
              <textarea
                className="input mt-1 block min-h-20 w-full"
                maxLength={3000}
                value={f[k]}
                onChange={(e) => setF({ ...f, [k]: e.target.value })}
              />
            </label>
          ))}
          {canFinance && (
            <label className="block text-xs text-dim">
              Résultat financier (visible seulement des membres autorisés)
              <textarea
                className="input mt-1 block min-h-16 w-full"
                maxLength={1000}
                value={f.financialNote}
                onChange={(e) => setF({ ...f, financialNote: e.target.value })}
              />
            </label>
          )}
          <p className="text-xs text-dim">Les participants réels viennent du marquage des présences : aucune statistique n’est inventée.</p>
          <button className="btn !py-1.5">Enregistrer le débriefing</button>
        </form>
      ) : d ? (
        <div className="space-y-2 text-sm">
          {d.difficulties && (
            <p>
              <strong>Difficultés :</strong> {d.difficulties}
            </p>
          )}
          {d.lessons && (
            <p>
              <strong>À retenir :</strong> {d.lessons}
            </p>
          )}
          {d.suggestions && (
            <p>
              <strong>Suggestions :</strong> {d.suggestions}
            </p>
          )}
          {d.financialNote && (
            <p>
              <strong>Résultat financier :</strong> {d.financialNote}
            </p>
          )}
        </div>
      ) : null}
    </section>
  );
}
