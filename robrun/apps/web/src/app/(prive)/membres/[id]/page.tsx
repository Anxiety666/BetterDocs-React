import Link from 'next/link';
import { notFound } from 'next/navigation';
import { academyOverview, getMember, identity, levelBand, progression } from '@robrun/core';
import { PlayerCard } from '@/components/identity/player-card';
import { RARITY_STYLE, TrophyArt } from '@/components/progression/trophy-art';
import { AppShell } from '@/components/app-shell';
import { GameIcon } from '@/components/ui/game-icon';
import { levelCrestId, specialtyIcon } from '@/lib/premium-art';
import { ContributionsPanel } from '@/components/contributions-panel';
import { RoleChip } from '@/components/role-chip';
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
  // Fiche de progression : jamais de donnée financière sans droit financier ; un autre membre n'apparaît que s'il l'a choisi (visibilité « Clan »).
  const card = ctx.permissions.has('profile.view')
    ? await progression.getPlayerCard(
        deps.prisma,
        { userId: ctx.user.id, canFinance: ctx.permissions.has('contributions.view') },
        m.id,
        deps.now(),
      )
    : null;
  // Identité : mêmes règles que la fiche (visibilité « Clan », règle financière) ; sans fiche visible, apparence par défaut et aucune devise.
  const appearance = card
    ? ((
        await identity.appearancesFor(deps.prisma, { userId: ctx.user.id, canFinance: ctx.permissions.has('contributions.view') }, [m.id], {
          includeBio: true,
        })
      ).get(m.id) ?? identity.DEFAULT_APPEARANCE())
    : identity.DEFAULT_APPEARANCE();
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
        <aside className="lg:sticky lg:top-4 lg:self-start" aria-label="Carte de joueur">
          <PlayerCard
            variant="full"
            data={{
              name: m.displayName,
              username: m.username,
              avatarUrl: m.avatarUrl,
              appearance,
              level: card?.level ?? null,
              band: card?.band ?? null,
              emblemId: card ? levelCrestId(card.level) : null,
              title: card?.title ?? null,
              ratio: card?.ratio ?? null,
              bio: appearance.bio || null,
              badge: m.inGuild ? null : 'A quitté le serveur',
            }}
          >
            <div className="space-y-2 border-t border-line pt-3 text-sm">
              {m.robPseudo && (
                <p>
                  <span className="text-dim">Pseudo ROB RUN</span>
                  <br />
                  <strong>{m.robPseudo}</strong>
                  <span className="block text-xs text-muted">Déclaratif, non vérifié</span>
                </p>
              )}
              {since && <p className="text-dim">{since}</p>}
              {mine && (
                <div className="flex flex-col gap-2 pt-1">
                  <Link href="/profil/atelier" className="btn btn-primary min-h-11 w-full">
                    Personnaliser ma carte
                  </Link>
                  <Link href="/profil" className="btn min-h-11 w-full">
                    Modifier mon profil
                  </Link>
                </div>
              )}
            </div>
          </PlayerCard>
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

          {card && (
            <section className="prog-card" aria-labelledby="mp-prog" data-u="progress" data-band={Math.min(8, Math.floor(card.level / 12))}>
              <div className="prog-card-body">
                <div className="level-orb" style={{ ['--p' as string]: Math.round(card.ratio * 100) }}>
                  <div className="text-center leading-none">
                    <span className="block text-xs text-dim">Niveau</span>
                    <span className="stat-num block text-4xl">{card.level}</span>
                  </div>
                  <GameIcon
                    id={levelCrestId(card.level)}
                    size={56}
                    className="level-emblem"
                    label={`Écusson du niveau ${card.level}, grade ${levelBand(card.level).name}`}
                  />
                </div>
                <div className="min-w-0 flex-1 space-y-2" style={{ minWidth: '12rem' }}>
                  <h2 id="mp-prog" className="display text-2xl leading-tight">
                    {card.band}
                  </h2>
                  <p className="text-sm text-dim">
                    {card.title ? (
                      <>
                        Titre honorifique : <span className="font-medium text-fg">{card.title}</span>
                      </>
                    ) : (
                      'Aucun titre honorifique équipé'
                    )}
                  </p>
                  <div
                    className="xp-bar"
                    role="progressbar"
                    aria-label="Progression vers le niveau suivant"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(card.ratio * 100)}
                  >
                    <span style={{ width: `${Math.round(card.ratio * 100)}%` }} />
                  </div>
                  <p className="text-xs text-muted">
                    Le niveau et le titre sont honorifiques : ils ne changent ni le grade ni les permissions (voir « Rôle dans le clan »).
                    {!card.full && ' Niveau calculé sur l’expérience publique.'}
                  </p>
                </div>
              </div>
              <div className="space-y-5 border-t border-line p-5 sm:px-8">
                {card.showcase.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-sm font-medium text-dim">Trophées favoris</h3>
                    <ul className="flex flex-wrap gap-3">
                      {card.showcase.map((t) => (
                        <li key={t.key} className="flex w-20 flex-col items-center gap-1 text-center">
                          <TrophyArt emblem={t.emblem} rarity={t.bestRarity} size={56} artKey={t.key} tier={t.currentTier} />
                          <span className="text-xs text-dim">{t.name}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {card.specialties.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-sm font-medium text-dim">Spécialités</h3>
                    <ul className="flex flex-wrap gap-2">
                      {card.specialties.map((sp) => (
                        <li key={sp.label} className="discover-row !border-solid" style={{ ['--c' as string]: 'var(--u)' }}>
                          {specialtyIcon(sp.label) ? (
                            <GameIcon id={specialtyIcon(sp.label)!} size={32} />
                          ) : (
                            <span className="discover-dot" aria-hidden="true" />
                          )}
                          <div>
                            <p className="text-sm font-medium">{sp.label}</p>
                            <p className="text-xs text-dim">{sp.detail}</p>
                          </div>
                        </li>
                      ))}
                    </ul>
                    <p className="text-xs text-muted">
                      Déduites de l’activité enregistrée sur la plateforme (au moins trois actes), jamais déclarées.
                    </p>
                  </div>
                )}
                {card.recent.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-sm font-medium text-dim">Derniers trophées</h3>
                    <ul className="flex flex-wrap gap-2">
                      {card.recent.map((r) => (
                        <li key={r.key} className="rarity-chip" style={{ ['--c' as string]: RARITY_STYLE[r.rarity].glow }}>
                          {r.name} · {RARITY_STYLE[r.rarity].label}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {card.stats.map((x) => (
                    <div key={x.label} className="rounded-lg border border-line p-2">
                      <dt className="text-xs text-dim">{x.label}</dt>
                      <dd className="stat-num text-lg">{x.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
              <div className="prog-card-foot">
                <span className="text-sm text-dim">
                  {mine
                    ? 'Les autres membres ne voient cette fiche que si vous la rendez visible (page Progression).'
                    : 'Fiche visible parce que ce membre l’a choisi. Aucune donnée financière.'}
                </span>
                {mine && (
                  <Link href="/progression" className="btn min-h-11">
                    Ouvrir ma progression
                  </Link>
                )}
              </div>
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
