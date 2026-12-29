import { collectHealth, type HealthStatus } from '@robrun/core';
import { AppShell } from '@/components/app-shell';
import { AdminGuide } from '@/components/ui/admin-guide';
import { formatDate } from '@/lib/format';
import { getDeps } from '@/server/deps';
import { deployedCommit } from '@/server/handlers/admin-health';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Centre de supervision' };

const LABEL: Record<HealthStatus, string> = { ok: 'Normal', warn: 'À surveiller', fail: 'Intervention nécessaire', unknown: 'Inconnu' };
const DOT: Record<HealthStatus, string> = { ok: 'bg-ok', warn: 'bg-gold', fail: 'bg-signal', unknown: 'bg-muted' };
const OVERALL: Record<HealthStatus, string> = {
  ok: 'Tout fonctionne normalement.',
  warn: 'Quelques points demandent votre attention.',
  fail: 'Une intervention est nécessaire.',
  unknown: 'État partiellement inconnu.',
};

export default async function HealthPage() {
  const ctx = await requireRoute('/admin/sante');
  const deps = getDeps();
  const report = await collectHealth(deps.prisma, { commit: deployedCommit(), now: deps.now() });
  return (
    <AppShell
      ctx={ctx}
      current="/admin/sante"
      title="Centre de supervision"
      subtitle="Une vue simple de la santé de la plateforme, avec ce qu’il faut faire quand quelque chose ne va pas."
    >
      <AdminGuide
        purpose="Savoir en un coup d’œil si le site, le bot, la base de données et les sauvegardes fonctionnent, et quoi faire sinon."
        effect="Rien : cette page est en lecture seule, elle ne lance ni envoi, ni correction, ni restauration."
        safety="Aucun secret, aucune donnée de membre ni aucun montant n’y apparaît. Les erreurs affichées sont nettoyées."
      />
      <section className="card p-5" aria-labelledby="sante-global">
        <div className="flex items-center gap-3">
          <span className={`size-3 rounded-full ${DOT[report.overall]}`} aria-hidden="true" />
          <h2 id="sante-global" className="display text-xl">
            {OVERALL[report.overall]}
          </h2>
        </div>
        <p className="mt-1 text-xs text-dim">Relevé du {formatDate(report.generatedAt)}. Actualisez la page pour un nouveau relevé.</p>
      </section>

      {report.problems.length > 0 && (
        <section className="mt-6" aria-labelledby="sante-problemes">
          <h2 id="sante-problemes" className="eyebrow mb-3">
            À traiter
          </h2>
          <ul className="space-y-3">
            {report.problems.map((p) => (
              <li key={p.id} className="card p-4">
                <p className="flex items-center gap-2 font-medium">
                  <span className={`size-2.5 shrink-0 rounded-full ${DOT[p.status]}`} aria-hidden="true" />
                  {p.label}
                  <span className="text-xs font-normal text-dim">· {LABEL[p.status]}</span>
                </p>
                <p className="mt-1 text-sm text-dim">{p.summary}</p>
                {p.advice && (
                  <p className="mt-2 text-sm">
                    <strong>Que faire : </strong>
                    {p.advice}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-6" aria-labelledby="sante-detail">
        <h2 id="sante-detail" className="eyebrow mb-3">
          Détail
        </h2>
        <ul className="grid gap-3 md:grid-cols-2">
          {report.checks.map((c) => (
            <li key={c.id} className="card p-4">
              <p className="flex items-center gap-2 font-medium">
                <span className={`size-2.5 shrink-0 rounded-full ${DOT[c.status]}`} aria-hidden="true" />
                {c.label}
              </p>
              <p className="mt-1 text-sm text-dim">
                <span className="sr-only">{LABEL[c.status]} : </span>
                {c.summary}
              </p>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-6 grid gap-6 md:grid-cols-2">
        <div className="card p-4" aria-labelledby="sante-erreurs">
          <h2 id="sante-erreurs" className="eyebrow">
            Erreurs récentes
          </h2>
          {report.recentErrors.length === 0 ? (
            <p className="mt-3 text-sm text-dim">Aucune erreur récente.</p>
          ) : (
            <ul className="mt-3 space-y-2 text-sm">
              {report.recentErrors.map((e, i) => (
                <li key={i}>
                  <span className="text-dim">{formatDate(e.at)} · </span>
                  <strong>{e.source}</strong> : {e.message}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="card p-4" aria-labelledby="sante-version">
          <h2 id="sante-version" className="eyebrow">
            Version et sauvegarde
          </h2>
          <dl className="mt-3 space-y-1 text-sm">
            <div>
              <dt className="inline text-dim">Site : </dt>
              <dd className="inline">{report.version.web}</dd>
              {report.version.commit && <dd className="inline font-mono text-xs"> ({report.version.commit.slice(0, 7)})</dd>}
            </div>
            <div>
              <dt className="inline text-dim">Bot : </dt>
              <dd className="inline">{report.version.bot ? report.version.bot.split('+')[0] : 'inconnue'}</dd>
              {report.version.bot?.includes('+') && <dd className="inline font-mono text-xs"> ({report.version.bot.split('+')[1]})</dd>}
            </div>
            <div>
              <dt className="inline text-dim">Dernière sauvegarde réussie : </dt>
              <dd className="inline">{report.backup.lastOkAt ? formatDate(report.backup.lastOkAt) : 'aucune'}</dd>
            </div>
            <div>
              <dt className="inline text-dim">Dernière vérification : </dt>
              <dd className="inline">{report.backup.lastVerifiedAt ? formatDate(report.backup.lastVerifiedAt) : 'aucune'}</dd>
            </div>
          </dl>
          <p className="mt-3 text-xs text-dim">
            Procédure : docs/SAUVEGARDES-ET-RESTAURATION.md (restauration toujours dans une base isolée).
          </p>
        </div>
      </section>
    </AppShell>
  );
}
