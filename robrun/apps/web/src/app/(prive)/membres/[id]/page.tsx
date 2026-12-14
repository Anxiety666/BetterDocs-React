import Link from 'next/link';
import { notFound } from 'next/navigation';
import { academyOverview, getMember } from '@robrun/core';
import { AppShell } from '@/components/app-shell';
import { ContributionsPanel } from '@/components/contributions-panel';
import { MemberAvatar } from '@/components/member-avatar';
import { RoleChip, discordColorToHex } from '@/components/role-chip';
import { formatDate } from '@/lib/format';
import { getDeps } from '@/server/deps';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Profil d’un membre' };

const CONTRIBUTION_READ = [
  'contributions.view',
  'contributions.history.view',
  'contributions.leaderboard.view',
  'contributions.create',
  'contributions.correct',
] as const;

function seniority(from: string | null, now: Date): string | null {
  if (!from) return null;
  const days = Math.max(0, Math.floor((now.getTime() - new Date(from).getTime()) / 86_400_000));
  if (days < 1) return 'Arrivé aujourd’hui';
  const years = Math.floor(days / 365);
  const months = Math.floor((days % 365) / 30);
  const parts = [
    years ? `${years} an${years > 1 ? 's' : ''}` : '',
    months ? `${months} mois` : '',
    !years && !months ? `${days} jour${days > 1 ? 's' : ''}` : '',
  ].filter(Boolean);
  return `Membre depuis ${parts.join(' et ')}`;
}

/**
 * Profil d'un membre. Mêmes droits que la liste (`members.view`) : les champs détaillés (arrivée, présentation, connexions)
 * exigent `members.details.view`, les contributions exigent les droits financiers habituels ; la progression de l'Académie
 * n'est montrée qu'à son propriétaire (aucune permission ne permet de la consulter chez un autre membre).
 */
export default async function MemberProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireRoute('/membres');
  const { id } = await params;
  if (!/^[a-z0-9]{20,32}$/.test(id)) notFound();
  const deps = getDeps();
  const details = ctx.permissions.has('members.details.view');
  const m = await getMember(deps.prisma, id, { detail: details });
  if (!m) notFound();
  const detail = 'discordId' in m ? m : null;
  const mine = m.id === ctx.user.id;
  const canContrib = CONTRIBUTION_READ.some((p) => ctx.permissions.has(p));
  const overview = mine ? await academyOverview(deps.prisma, ctx.user.id) : null;
  const doneModules = overview ? overview.tracks.reduce((n, t) => n + t.done, 0) : 0;
  const totalModules = overview ? overview.tracks.reduce((n, t) => n + t.modules.length, 0) : 0;
  const since = detail ? seniority(detail.joinedGuildAt, deps.now()) : null;

  return (
    <AppShell
      ctx={ctx}
      current="/membres"
      title={m.displayName}
      subtitle={`@${m.username}`}
      variant="contextual"
      back={{ href: '/membres', label: 'Annuaire des membres' }}
      eyebrow={mine ? 'Votre profil vu par les autres membres' : 'Profil de membre'}
    >
      <div className="grid gap-5 lg:grid-cols-[18rem_minmax(0,1fr)]" data-u="clan">
        <aside
          className="da-raised da-brackets overflow-hidden lg:sticky lg:top-4 lg:self-start"
          style={{ '--rar': discordColorToHex(m.roles.find((r) => r.color > 0)?.color ?? 0) ?? 'var(--u)' } as React.CSSProperties}
        >
          <div className="da-banner" aria-hidden="true" />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 pb-5 text-left lg:flex-col lg:text-center">
            <div className="-mt-10 rounded-full border-4 border-[#1d191e]">
              <MemberAvatar src={m.avatarUrl} size={80} name={m.displayName} />
            </div>
            <div className="min-w-0 flex-1 lg:flex-none">
              <p className="display truncate text-xl">{m.displayName}</p>
              <p className="text-sm text-dim">@{m.username}</p>
              {!m.inGuild && <span className="chip mt-1">A quitté le serveur</span>}
            </div>
            {m.robPseudo && (
              <p className="w-full text-sm">
                <span className="text-dim">Pseudo ROB RUN</span>
                <br />
                <strong>{m.robPseudo}</strong>
                <span className="block text-xs text-muted">Déclaratif, non vérifié</span>
              </p>
            )}
            {since && <p className="w-full text-sm text-dim">{since}</p>}
            {mine && (
              <Link href="/profil" className="btn btn-primary min-h-11 w-full">
                Modifier mon profil
              </Link>
            )}
          </div>
        </aside>

        <div className="min-w-0 space-y-5">
          <section className="card p-5" aria-labelledby="mp-roles">
            <h2 id="mp-roles" className="sec-title">
              Rôle dans le clan
            </h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {m.roles.length ? (
                m.roles.map((r) => <RoleChip key={r.id} name={r.name} color={r.color} />)
              ) : (
                <p className="text-sm text-dim">Aucun rôle.</p>
              )}
            </div>
          </section>

          {detail?.bio && (
            <section className="card p-5" aria-labelledby="mp-bio">
              <h2 id="mp-bio" className="sec-title">
                Présentation
              </h2>
              <p className="mt-3 max-w-[68ch] whitespace-pre-line text-sm leading-relaxed">{detail.bio}</p>
            </section>
          )}

          {canContrib && (
            <section aria-labelledby="mp-contrib" className="space-y-3">
              <h2 id="mp-contrib" className="sec-title">
                Contributions
              </h2>
              <ContributionsPanel memberId={m.id} memberName={m.displayName} csrf={ctx.csrfToken} />
              <p className="flex flex-wrap gap-2 text-sm">
                <Link className="btn min-h-11" href="/classement">
                  Voir sa place au classement
                </Link>
                <Link className="btn min-h-11" href="/finances">
                  Finances du clan
                </Link>
              </p>
            </section>
          )}

          {overview && (
            <section className="card space-y-3 p-5" aria-labelledby="mp-acad" data-u="academy">
              <h2 id="mp-acad" className="sec-title">
                Ma progression à l’Académie
              </h2>
              <p className="text-sm text-dim">
                Visible de vous seul : aucune permission ne permet de consulter cette progression chez un autre membre.
              </p>
              <p className="stat-num u-text">
                {doneModules} <span className="text-base text-dim">/ {totalModules} modules terminés</span>
              </p>
              <Link href={overview.next ? `/academie/${overview.next.slug}` : '/academie'} className="btn btn-primary min-h-11">
                {overview.next ? `Continuer : ${overview.next.title}` : 'Voir les parcours'}
              </Link>
            </section>
          )}

          <section className="card p-5" aria-labelledby="mp-more">
            <h2 id="mp-more" className="sec-title">
              Activité
            </h2>
            <ul className="mt-3 space-y-1 text-sm text-dim">
              <li>{m.hasProfile ? 'A déjà ouvert le site.' : 'N’a jamais ouvert le site.'}</li>
              {detail && (
                <li>
                  Dernière connexion au site : {detail.lastLoginAt ? formatDate(detail.lastLoginAt) : 'jamais'} (ne dit rien de la présence
                  sur Discord).
                </li>
              )}
              {detail && <li>Arrivée sur le serveur : {formatDate(detail.joinedGuildAt)}.</li>}
            </ul>
            <p className="mt-3 text-xs text-muted">
              La participation aux opérations d’un membre n’est pas affichée ici : la consulter pour d’autres membres n’est pas prévu par
              les permissions actuelles.
            </p>
          </section>
        </div>
      </div>
    </AppShell>
  );
}
