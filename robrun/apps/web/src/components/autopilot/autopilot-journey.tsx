'use client';

import { glance, journeySteps, type JourneyInput, type JourneyStep } from '@/lib/autopilot-journey';
import { Icon } from '../icons';

export interface JourneyProps {
  input: JourneyInput;
  canManage: boolean;
  busy: boolean;
  planValidated: boolean;
  onAnalyze: () => void;
  onValidate: (v: boolean) => void;
  onApply: () => void;
  onVerify: () => void;
  onWatch: () => void;
}

const MARK: Record<JourneyStep['status'], string> = { done: '✓', current: '→', warn: '!', todo: '' };

/** « En clair » : six rubriques courtes (peut faire, recommande, déjà fait, accord, ne fonctionne pas, prochaine action). */
export function AutopilotGlance({ input }: { input: JourneyInput }) {
  const g = glance(input);
  const rows: [string, React.ReactNode][] = [
    ['Peut faire', g.can],
    ['Recommande', g.recommends ?? 'Lancez l’analyse pour obtenir des recommandations adaptées à votre serveur.'],
    ['Déjà fait', g.done.length > 0 ? g.done.join(', ') : 'Rien pour l’instant.'],
    ['Votre accord', g.needsApproval ?? 'Rien n’attend votre accord.'],
    [
      'Ne fonctionne pas',
      g.broken.length > 0 ? (
        <ul className="list-disc pl-5">
          {g.broken.map((b) => (
            <li key={b}>{b}</li>
          ))}
        </ul>
      ) : (
        'Rien à signaler.'
      ),
    ],
    ['Prochaine action', g.next ? `${g.next.title} — ${g.next.hint}` : 'Tout est en place.'],
  ];
  return (
    <section className="card p-4 sm:p-5" aria-labelledby="ap-clair">
      <h2 id="ap-clair" className="sec-title">
        En clair
      </h2>
      <dl className="mt-3 divide-y divide-line text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="grid gap-1 py-2 sm:grid-cols-[11rem_1fr] sm:gap-4">
            <dt className={label === 'Prochaine action' ? 'font-medium text-gold' : 'text-dim'}>{label}</dt>
            <dd className={label === 'Ne fonctionne pas' && g.broken.length > 0 ? 'text-gold' : ''}>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Parcours en huit étapes : tout se fait depuis le site, aucun fichier de configuration à modifier. */
export function AutopilotJourney(p: JourneyProps) {
  const steps = journeySteps(p.input);
  const current = steps.find((s) => s.status === 'current');
  const action = (s: JourneyStep): React.ReactNode => {
    if (s.status !== 'current' && !(s.id === 'validation' && p.input.analysed && !p.input.installed)) return null;
    switch (s.id) {
      case 'analyse':
        return (
          <button className="btn btn-primary" disabled={p.busy} onClick={p.onAnalyze}>
            <Icon name="search" className="size-4" /> Analyser mon serveur
          </button>
        );
      case 'validation':
        return (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={p.planValidated} onChange={(e) => p.onValidate(e.target.checked)} />
            J’ai relu le plan (salons, publications, volume)
          </label>
        );
      case 'installation':
        return (
          <button className="btn btn-primary" disabled={p.busy || !p.canManage} onClick={p.onApply}>
            <Icon name="check" className="size-4" /> Installer
          </button>
        );
      case 'verification':
        return (
          <button className="btn btn-primary" disabled={p.busy || !p.canManage} onClick={p.onVerify}>
            <Icon name="refresh" className="size-4" /> Contrôler maintenant
          </button>
        );
      case 'surveillance':
        return (
          <button className="btn btn-primary" disabled={p.busy || !p.canManage} onClick={p.onWatch}>
            <Icon name="eye" className="size-4" /> Activer la surveillance
          </button>
        );
      case 'diagnostic':
      case 'recommandations':
      case 'previsualisation':
        return null;
    }
  };
  return (
    <section aria-labelledby="ap-journey" className="card p-4">
      <h2 id="ap-journey" className="font-display text-lg font-medium">
        Mise en service guidée
      </h2>
      <p className="mt-0.5 text-sm text-dim">
        {current ? `Prochaine étape : ${current.title}.` : 'Toutes les étapes sont terminées.'} Rien n’est écrit sur Discord avant votre
        validation.
      </p>
      <ol className="mt-3 space-y-2">
        {steps.map((s) => (
          <li
            key={s.id}
            aria-current={s.status === 'current' ? 'step' : undefined}
            className={`flex flex-wrap items-center gap-3 rounded-lg border px-3 py-2 ${s.status === 'current' ? 'border-gold bg-gold/5' : s.status === 'todo' ? 'border-line opacity-60' : 'border-line'}`}
          >
            <span
              aria-hidden="true"
              className={`grid size-7 shrink-0 place-items-center rounded-full border text-sm ${s.status === 'done' ? 'border-ok text-ok' : s.status === 'warn' ? 'border-gold text-gold' : 'border-line text-dim'}`}
            >
              {MARK[s.status] || s.n}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">
                {s.n}. {s.title}
                <span className="sr-only">
                  {' '}
                  —{' '}
                  {s.status === 'done'
                    ? 'terminée'
                    : s.status === 'current'
                      ? 'à faire maintenant'
                      : s.status === 'warn'
                        ? 'avertissement'
                        : 'à venir'}
                </span>
              </p>
              <p className="text-xs text-dim">{s.hint}</p>
            </div>
            {action(s) && <div className="w-full pl-10 sm:w-auto sm:pl-0">{action(s)}</div>}
          </li>
        ))}
      </ol>
      {!p.canManage && (
        <p className="mt-2 text-sm text-dim">Votre rôle permet de consulter ; installer et surveiller demandent « automation.manage ».</p>
      )}
    </section>
  );
}
