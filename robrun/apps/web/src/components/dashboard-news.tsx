import Link from 'next/link';
import type { AnnouncementDto } from '@robrun/core';
import { formatDate } from '@/lib/format';
import { IMPORTANCE_LABEL, IMPORTANCE_STYLE } from './announcement-card';

export interface DashboardAlert {
  id: string;
  tone: 'warn' | 'bad';
  text: string;
  href: string;
  action: string;
}

type NewsItem = Pick<AnnouncementDto, 'id' | 'title' | 'importance' | 'pinned' | 'publishAt'>;

/**
 * « À savoir » : alertes qui demandent une action (administrateurs seulement) et dernières annonces visibles par le membre.
 * Les données sont choisies côté serveur selon les droits ACTUELS ; ce composant n'affiche que ce qu'on lui donne.
 */
export function DashboardNews({ alerts, news }: { alerts: DashboardAlert[]; news: NewsItem[] | null }) {
  if (alerts.length === 0 && (news === null || news.length === 0)) return null;
  return (
    <section aria-labelledby="dh-savoir" className="space-y-3" data-u="home">
      <h2 id="dh-savoir" className="sec-title">
        À savoir
      </h2>
      {alerts.length > 0 && (
        <ul className="space-y-2" aria-label="Alertes">
          {alerts.map((a) => (
            <li
              key={a.id}
              className={`flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3 text-sm ${a.tone === 'bad' ? 'bg-crimson/15 shadow-[inset_3px_0_0_var(--color-crimson)]' : 'bg-gold/10 shadow-[inset_3px_0_0_var(--color-gold)]'}`}
            >
              <span>{a.text}</span>
              <Link href={a.href} className="inline-flex min-h-11 items-center underline underline-offset-4 hover:text-signal lg:min-h-9">
                {a.action}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {news && news.length > 0 && (
        <div className="card divide-y divide-line">
          <ul>
            {news.map((n) => (
              <li key={n.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm">
                <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${IMPORTANCE_STYLE[n.importance]}`}>
                  {IMPORTANCE_LABEL[n.importance]}
                </span>
                <span className="min-w-0 flex-1 line-clamp-2 font-medium">{n.title}</span>
                <time className="text-xs text-dim" dateTime={n.publishAt}>
                  {formatDate(n.publishAt)}
                </time>
              </li>
            ))}
          </ul>
          <p className="px-4 py-2 text-sm">
            <Link href="/annonces" className="inline-flex min-h-11 items-center underline underline-offset-4 hover:text-signal lg:min-h-9">
              Voir toutes les annonces
            </Link>
          </p>
        </div>
      )}
    </section>
  );
}
