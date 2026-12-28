'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/client-api';
import { formatDate } from '@/lib/format';
import { ErrorBox, Loading } from './ui/states';

/** Diagnostic du centre Discord (13.7.6) : lecture seule, chaque problème explique quoi, pourquoi et comment corriger. */
interface Help {
  what: string;
  why: string;
  how: string;
}
interface Check {
  id: string;
  group: 'configuration' | 'bot' | 'permissions' | 'liaison' | 'automatisation' | 'base';
  label: string;
  status: 'ok' | 'warn' | 'fail' | 'unknown';
  detail: string;
  help?: Help;
}
interface Report {
  generatedAt: string;
  healthy: boolean;
  checks: Check[];
  channels: { id: string; name: string; canSend: boolean; reasons: string[] }[];
  recentErrors: { at: string; action: string; channelId: string; code: string; help: Help | null }[];
  latencyMs: number | null;
  notVerifiable: string[];
}

const GROUPS: [Check['group'], string][] = [
  ['configuration', 'Configuration'],
  ['bot', 'Bot et connexion à Discord'],
  ['permissions', 'Droits'],
  ['liaison', 'Liaison entre le site et le bot'],
  ['automatisation', 'Automatisations'],
  ['base', 'Base de données'],
];

/** L'état est porté par une forme ET un mot (jamais par la couleur seule). */
const BADGE: Record<Check['status'], { mark: string; label: string; cls: string }> = {
  ok: { mark: '✓', label: 'Conforme', cls: 'text-emerald-300' },
  warn: { mark: '!', label: 'À surveiller', cls: 'text-amber-300' },
  fail: { mark: '✕', label: 'Bloquant', cls: 'text-red-300' },
  unknown: { mark: '?', label: 'Inconnu', cls: 'text-dim' },
};

export function DiscordDiagnostic({ csrfToken }: { csrfToken: string }) {
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = useCallback(async () => {
    setBusy(true);
    const r = await api<Report>('/api/admin/discord/diagnostic', csrfToken);
    setBusy(false);
    if (r.ok) {
      setReport(r.data);
      setError(null);
    } else setError(r.message);
  }, [csrfToken]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void run();
  }, [run]);

  if (error && !report) return <ErrorBox message={error} onRetry={() => void run()} />;
  if (!report) return <Loading label="Vérification en cours…" />;

  const problems = report.checks.filter((c) => c.status === 'fail').length;
  const warnings = report.checks.filter((c) => c.status === 'warn').length;
  const blocked = report.channels.filter((c) => !c.canSend);

  return (
    <div className="flex flex-col gap-4">
      <div
        role="status"
        aria-live="polite"
        className={`card flex flex-wrap items-center gap-3 p-4 ${report.healthy ? '' : 'border-red-400/40'}`}
      >
        <span className={`text-2xl ${report.healthy ? 'text-emerald-300' : 'text-red-300'}`} aria-hidden="true">
          {report.healthy ? '✓' : '✕'}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-medium">
            {report.healthy
              ? 'Aucun point bloquant détecté'
              : `${problems} point${problems > 1 ? 's' : ''} bloquant${problems > 1 ? 's' : ''} à corriger`}
            {warnings > 0 && ` · ${warnings} à surveiller`}
          </h2>
          <p className="text-xs text-dim">
            Vérifié le {formatDate(report.generatedAt)}
            {report.latencyMs !== null && ` · latence de l’API Discord : ${report.latencyMs} ms`}. Aucun message n’a été envoyé.
          </p>
        </div>
        <button type="button" className="btn" disabled={busy} onClick={() => void run()}>
          {busy ? 'Vérification…' : 'Relancer le diagnostic'}
        </button>
      </div>
      {error && <ErrorBox message={error} onRetry={() => void run()} />}

      {GROUPS.map(([g, title]) => {
        const items = report.checks.filter((c) => c.group === g);
        if (!items.length) return null;
        return (
          <section key={g} aria-labelledby={`dg-${g}`} className="card p-4">
            <h3 id={`dg-${g}`} className="mb-2 text-sm font-medium">
              {title}
            </h3>
            <ul className="flex flex-col gap-2">
              {items.map((c) => {
                const b = BADGE[c.status];
                return (
                  <li key={c.id} className="rounded-lg border border-line p-3" data-status={c.status}>
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span className={`font-mono text-sm ${b.cls}`} aria-hidden="true">
                        {b.mark}
                      </span>
                      <span className="text-sm font-medium">{c.label}</span>
                      <span className={`text-xs ${b.cls}`}>{b.label}</span>
                      <span className="text-xs text-dim">{c.detail}</span>
                    </div>
                    {c.help && c.status !== 'ok' && <HelpBlock help={c.help} />}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}

      <section aria-labelledby="dg-channels" className="card p-4">
        <h3 id="dg-channels" className="mb-1 text-sm font-medium">
          Salons visibles par vous
        </h3>
        <p className="mb-2 text-xs text-dim">
          {report.channels.length - blocked.length} salon(s) où l’envoi est possible, {blocked.length} où il ne l’est pas. La raison précise
          est donnée pour chacun.
        </p>
        {blocked.length === 0 ? (
          <p className="text-sm text-dim">Aucun salon bloqué.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {blocked.map((c) => (
              <li key={c.id} className="rounded-lg border border-line p-3 text-sm">
                <span className="font-medium">#{c.name}</span>
                <ul className="mt-1 list-disc pl-5 text-xs text-dim">
                  {c.reasons.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="dg-errors" className="card p-4">
        <h3 id="dg-errors" className="mb-2 text-sm font-medium">
          Dernières erreurs d’envoi
        </h3>
        {report.recentErrors.length === 0 ? (
          <p className="text-sm text-dim">Aucune erreur d’envoi enregistrée.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {report.recentErrors.map((e) => (
              <li key={`${e.at}-${e.channelId}`} className="rounded-lg border border-line p-3 text-sm">
                <span className="font-mono text-xs text-dim">{formatDate(e.at)}</span> · {e.action} · <code>{e.code}</code>
                {e.help && <HelpBlock help={e.help} />}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="dg-limits" className="card p-4">
        <h3 id="dg-limits" className="mb-1 text-sm font-medium">
          Ce que ce diagnostic ne peut pas prouver
        </h3>
        <ul className="list-disc pl-5 text-xs text-dim">
          {report.notVerifiable.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function HelpBlock({ help }: { help: Help }) {
  return (
    <dl className="mt-2 grid gap-1 text-xs sm:grid-cols-[7rem_1fr]">
      <dt className="text-dim">Ce qui ne marche pas</dt>
      <dd>{help.what}</dd>
      <dt className="text-dim">Pourquoi</dt>
      <dd>{help.why}</dd>
      <dt className="text-dim">Comment corriger</dt>
      <dd>{help.how}</dd>
    </dl>
  );
}
