import Link from 'next/link';
import { PERMISSION_DEFINITIONS, academyOverview, exportMemberData, listOwnRequests } from '@robrun/core';
import { AppShell } from '@/components/app-shell';
import { Avatar } from '@/components/avatar';
import { PrivacyMyData } from '@/components/privacy-my-data';
import { ProfileEditor } from '@/components/profile-editor';
import { RoleChip } from '@/components/role-chip';
import { formatDate } from '@/lib/format';
import { getDeps } from '@/server/deps';
import { requireRoute } from '@/server/page-guard';
import { getUserRoles } from '@/server/services/user';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Mon profil' };

function seniority(from: Date | null, now: Date): string {
  if (!from) return 'Date d’arrivée pas encore connue (elle sera enregistrée à la prochaine synchronisation du bot).';
  const days = Math.max(0, Math.floor((now.getTime() - from.getTime()) / 86_400_000));
  if (days < 1) return `Membre depuis aujourd’hui (${formatDate(from)})`;
  const years = Math.floor(days / 365);
  const months = Math.floor((days % 365) / 30);
  const parts = [
    years ? `${years} an${years > 1 ? 's' : ''}` : '',
    months ? `${months} mois` : '',
    !years && !months ? `${days} jour${days > 1 ? 's' : ''}` : '',
  ].filter(Boolean);
  return `Membre depuis ${parts.join(' et ')} (arrivée le ${formatDate(from)})`;
}

export default async function ProfilePage() {
  const ctx = await requireRoute('/profil');
  const deps = getDeps();
  const roles = await getUserRoles(deps.prisma, ctx.roleIds);
  const name = ctx.user.globalName ?? ctx.user.username;
  const order = new Map(PERMISSION_DEFINITIONS.map((p, i) => [p.key as string, i]));
  const perms = [...ctx.permissions].sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
  const academy = ctx.permissions.has('wiki.view') ? await academyOverview(deps.prisma, ctx.user.id) : null;
  const doneModules = academy ? academy.tracks.reduce((n, t) => n + t.done, 0) : 0;
  const totalModules = academy ? academy.tracks.reduce((n, t) => n + t.modules.length, 0) : 0;
  const [data, myRequests] = await Promise.all([
    exportMemberData(deps.prisma, ctx.user.discordId, deps.now()),
    listOwnRequests(deps.prisma, ctx.user.discordId, deps.now()),
  ]);
  const vr = data.virtualResources;
  const canEdit = ctx.permissions.has('profile.update');

  return (
    <AppShell
      ctx={ctx}
      current="/profil"
      title="Mon profil"
      subtitle="Les informations Discord sont synchronisées automatiquement et ne sont pas modifiables ici."
    >
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="card flex flex-col items-center p-8 text-center">
          <Avatar discordId={ctx.user.discordId} hash={ctx.user.avatar} size={112} name={name} />
          <p className="mt-4 text-xl font-semibold">{name}</p>
          <p className="text-sm text-dim">@{ctx.user.username}</p>
          {ctx.user.robPseudo && (
            <p className="mt-2 text-sm">
              Pseudo ROB RUN : <strong>{ctx.user.robPseudo}</strong>
            </p>
          )}
          {ctx.isOwner && (
            <span className="mt-3 rounded-full border border-gold/40 bg-gold/10 px-3 py-1 text-xs font-medium text-gold">
              Administrateur principal
            </span>
          )}
        </section>

        <section className="card p-6 lg:col-span-2">
          <h2 className="eyebrow">Compte Discord (lecture seule)</h2>
          <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-dim">Identifiant Discord</dt>
              <dd className="font-mono">{ctx.user.discordId}</dd>
            </div>
            <div>
              <dt className="text-dim">Ancienneté sur le serveur</dt>
              <dd>{seniority(ctx.user.joinedGuildAt, deps.now())}</dd>
            </div>
            <div>
              <dt className="text-dim">Première connexion au site</dt>
              <dd>{formatDate(ctx.user.firstLoginAt)}</dd>
            </div>
            <div>
              <dt className="text-dim">Dernière connexion au site</dt>
              <dd>{formatDate(ctx.user.lastLoginAt)}</dd>
            </div>
            <div>
              <dt className="text-dim">Rôles vérifiés auprès de Discord le</dt>
              <dd>{formatDate(ctx.user.rolesVerifiedAt)}</dd>
            </div>
          </dl>
          <h2 className="eyebrow mt-8">Rôles</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {roles.length ? (
              roles.map((r) => <RoleChip key={r.id} name={r.name} color={r.color} />)
            ) : (
              <p className="text-sm text-dim">Aucun rôle connu.</p>
            )}
          </div>
        </section>

        <section className="card p-6 lg:col-span-3" aria-labelledby="profil-activite">
          <h2 id="profil-activite" className="eyebrow">
            Mon activité
          </h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {academy && (
              <div data-u="academy" className="rounded-xl border border-line bg-panel-2 p-4">
                <p className="text-sm text-dim">Progression à l’Académie (visible de vous seul)</p>
                <p className="stat-num u-text mt-1">
                  {doneModules} <span className="text-base text-dim">/ {totalModules} modules</span>
                </p>
                <Link href={academy.next ? `/academie/${academy.next.slug}` : '/academie'} className="btn btn-primary mt-3 min-h-11">
                  {academy.next ? `Continuer : ${academy.next.title}` : 'Voir les parcours'}
                </Link>
              </div>
            )}
            {ctx.permissions.has('members.view') && (
              <div className="rounded-xl border border-line bg-panel-2 p-4">
                <p className="text-sm text-dim">Ce que les autres membres voient de vous</p>
                <p className="mt-1 text-sm">
                  Votre profil dans l’annuaire : avatar, rôles et pseudo ROB RUN ; le reste dépend des droits du lecteur.
                </p>
                <Link href={`/membres/${ctx.user.id}`} className="btn mt-3 min-h-11">
                  Voir mon profil comme les autres
                </Link>
              </div>
            )}
          </div>
        </section>

        <section className="card p-6 lg:col-span-3" aria-labelledby="profil-edition">
          <h2 id="profil-edition" className="eyebrow">
            Mon profil ROB RUN
          </h2>
          {canEdit ? (
            <div className="mt-4 max-w-2xl">
              <ProfileEditor csrfToken={ctx.csrfToken} initial={{ robPseudo: ctx.user.robPseudo, bio: ctx.user.bio }} />
            </div>
          ) : (
            <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-dim">Pseudo ROB RUN</dt>
                <dd>{ctx.user.robPseudo ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-dim">Présentation</dt>
                <dd className="whitespace-pre-line">{ctx.user.bio ?? '—'}</dd>
              </div>
              <p className="text-xs text-dim sm:col-span-2">Vos rôles actuels ne vous permettent pas de modifier ces informations.</p>
            </dl>
          )}
        </section>

        <section className="card p-6 lg:col-span-3">
          <h2 className="eyebrow">Permissions effectives</h2>
          <p className="mt-2 text-sm text-dim">Cumul des permissions associées à vos rôles. Tout ce qui n&apos;est pas listé est refusé.</p>
          <ul className="mt-4 grid gap-2 sm:grid-cols-2">
            {perms.map((p) => (
              <li key={p} className="rounded-lg border border-line bg-panel-2 px-3 py-2">
                <p className="text-sm font-medium">{PERMISSION_DEFINITIONS.find((d) => d.key === p)?.label ?? p}</p>
                <p className="font-mono text-xs text-dim">{p}</p>
              </li>
            ))}
          </ul>
        </section>

        <PrivacyMyData
          csrfToken={ctx.csrfToken}
          initial={myRequests}
          summary={{
            username: ctx.user.globalName ?? ctx.user.username,
            robPseudo: ctx.user.robPseudo,
            hasBio: Boolean(ctx.user.bio),
            sessions: data.sessions.length,
            entriesAboutMe: vr.entriesAboutMe.length,
            entriesRecorded: vr.entriesIRecordedForOthers.length + vr.treasuryEntriesIRecorded.length,
            announcementsAuthored: data.announcementsIAuthored.length,
            securityEvents: data.securityJournal.length,
          }}
        />
      </div>
    </AppShell>
  );
}
