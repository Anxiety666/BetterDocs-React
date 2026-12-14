import type { AnnouncementDto } from '@robrun/core';
import { formatDate } from '@/lib/format';
import { Icon } from './icons';

export const IMPORTANCE_LABEL = { INFO: 'Information', IMPORTANT: 'Important', URGENT: 'Urgent' } as const;
export const IMPORTANCE_STYLE = {
  INFO: 'border-line text-dim',
  IMPORTANT: 'border-gold/50 text-gold',
  URGENT: 'border-crimson/60 text-signal',
} as const;
const BAR = { INFO: 'bg-line', IMPORTANT: 'bg-gold', URGENT: 'bg-crimson' } as const;

/** Une annonce. Le texte est affiché comme du texte brut (aucun HTML interprété). */
export function AnnouncementCard({
  a,
}: {
  a: Pick<AnnouncementDto, 'title' | 'content' | 'importance' | 'pinned' | 'publishAt' | 'expiresAt' | 'author'> & { targeted?: boolean };
}) {
  return (
    <article className="card relative overflow-hidden p-5 pl-6">
      <span className={`absolute inset-y-0 left-0 w-1.5 ${BAR[a.importance]}`} aria-hidden="true" />
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className={`rounded-full border px-2 py-0.5 font-semibold ${IMPORTANCE_STYLE[a.importance]}`}>
          {IMPORTANCE_LABEL[a.importance]}
        </span>
        {a.targeted && <span className="rounded-full border border-line px-2 py-0.5 text-dim">Réservée à certains rôles</span>}
        {a.pinned && (
          <span className="inline-flex items-center gap-1 text-gold">
            <Icon name="pin" className="size-3.5" /> Épinglée
          </span>
        )}
        <time className="text-dim" dateTime={a.publishAt}>
          {formatDate(a.publishAt)}
        </time>
        <span className="text-dim">· par {a.author}</span>
        {a.expiresAt && <span className="text-dim">· jusqu&apos;au {formatDate(a.expiresAt)}</span>}
      </div>
      <h2 className="mt-3 text-lg font-semibold">{a.title}</h2>
      <p className="mt-2 whitespace-pre-line break-words text-sm leading-relaxed">{a.content}</p>
    </article>
  );
}
