import { avatarUrl, identity, levelBand, levelEmblemId, progression } from '@robrun/core';
import { AppShell } from '@/components/app-shell';
import { AtelierApp } from '@/components/identity/atelier-app';
import { visibleRoutes } from '@/lib/routes';
import { getDeps } from '@/server/deps';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Atelier d’identité' };

/** Atelier de personnalisation : l'identifiant du membre vient de la session ; rien n'est enregistré avant sa validation (PUT /api/identity). */
export default async function AtelierPage({ searchParams }: { searchParams: Promise<{ vue?: string }> }) {
  const ctx = await requireRoute('/profil/atelier');
  const { prisma, now } = getDeps();
  const viewer = { userId: ctx.user.id, canFinance: ctx.permissions.has('contributions.view') };
  const [collection, overview] = await Promise.all([
    identity.getCollection(prisma, viewer, now()),
    progression.getOverview(prisma, viewer, now()),
  ]);
  const { vue } = await searchParams;
  const name = ctx.user.globalName ?? ctx.user.username;
  const pages = visibleRoutes(ctx.permissions)
    .filter((r) => r.section !== 'admin' && !r.href.startsWith('/membres/'))
    .map((r) => ({ href: r.href, label: r.navLabel ?? r.label }));
  return (
    <AppShell
      ctx={ctx}
      current="/profil/atelier"
      title="Atelier d’identité"
      variant="compact"
      subtitle="Composez votre carte de joueur. Tout se débloque par vos accomplissements réels."
    >
      {collection && collection.enabled ? (
        <AtelierApp
          csrf={ctx.csrfToken}
          collection={JSON.parse(JSON.stringify(collection))}
          me={{
            name,
            username: ctx.user.username,
            avatarUrl: avatarUrl(ctx.user.discordId, ctx.user.avatar, 256),
            level: overview.level.level,
            band: overview.band.name,
            emblemId: levelEmblemId(levelBand(overview.level.level).index),
            ratio: overview.level.ratio,
          }}
          pages={pages}
          initialTab={vue}
        />
      ) : (
        <p className="card p-5 text-sm text-dim">
          La PROGRESSION n’est pas encore activée par l’administration : l’atelier s’ouvrira avec elle, car chaque cosmétique se débloque
          par un accomplissement.
        </p>
      )}
    </AppShell>
  );
}
