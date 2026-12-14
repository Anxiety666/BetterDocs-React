import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getModuleView } from '@robrun/core';
import { AppShell } from '@/components/app-shell';
import { ModulePlayer } from '@/components/academy/module-player';
import { MarkdownLite, ReliabilityBadge, kindLabel } from '@/components/wiki/wiki-ui';
import { getDeps } from '@/server/deps';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';

export default async function AcademyModulePage({ params }: { params: Promise<{ slug: string }> }) {
  const ctx = await requireRoute('/academie');
  const { slug } = await params;
  const v = await getModuleView(getDeps().prisma, slug, ctx.user.id);
  if (!v) notFound();
  const m = v.module;
  return (
    <AppShell ctx={ctx} current="/academie" title={m.title} subtitle={`${v.track.title} · ${m.minutes} min`}>
      <div className="space-y-8">
        <nav aria-label="Fil d’Ariane" className="text-sm text-dim">
          <Link href="/academie" className="inline-flex min-h-11 items-center underline lg:min-h-9">
            ZOBIUM ACADEMY
          </Link>{' '}
          › {v.track.title}
        </nav>
        <p className="text-dim">{m.summary}</p>
        {m.objectives.length > 0 && (
          <section aria-labelledby="m-obj" className="card p-5">
            <h2 id="m-obj" className="text-lg font-display font-medium">
              Objectifs
            </h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
              {m.objectives.map((o) => (
                <li key={o}>{o}</li>
              ))}
            </ul>
          </section>
        )}
        <article aria-label="Contenu du module" className="max-w-prose">
          <MarkdownLite text={m.body} />
        </article>
        {m.tips.length > 0 && (
          <section aria-labelledby="m-tips" className="card p-5">
            <h2 id="m-tips" className="text-lg font-display font-medium">
              Astuces
            </h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
              {m.tips.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </section>
        )}
        <ModulePlayer
          csrfToken={ctx.csrfToken}
          slug={m.slug}
          questions={m.quizQuestions}
          checklist={m.checklist}
          initialFavorite={v.favorite}
          alreadyDone={v.done}
        />
        {v.reading.length > 0 && (
          <section aria-labelledby="m-read" className="space-y-2">
            <h2 id="m-read" className="text-lg font-display font-medium">
              Pour aller plus loin
            </h2>
            <ul className="grid gap-2 sm:grid-cols-2">
              {v.reading.map((r) => (
                <li key={r.slug}>
                  <Link
                    href={`/encyclopedie/${r.slug}`}
                    className="card flex min-h-11 items-center justify-between gap-2 p-3 hover:border-signal"
                  >
                    <span>
                      {r.title} <span className="text-xs text-dim">· {kindLabel(r.kind)}</span>
                    </span>
                    <ReliabilityBadge value={r.reliability} />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
        <nav aria-label="Module précédent et suivant" className="flex flex-wrap justify-between gap-3">
          {v.previous ? (
            <Link href={`/academie/${v.previous.slug}`} className="btn min-h-11">
              ← {v.previous.title}
            </Link>
          ) : (
            <span />
          )}
          {v.following && (
            <Link href={`/academie/${v.following.slug}`} className="btn btn-primary min-h-11">
              {v.following.title} →
            </Link>
          )}
        </nav>
      </div>
    </AppShell>
  );
}
