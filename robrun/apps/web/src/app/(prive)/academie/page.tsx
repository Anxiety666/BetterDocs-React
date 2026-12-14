import { academyOverview, ensureAcademyIfEmpty } from '@robrun/core';
import { AppShell } from '@/components/app-shell';
import { AcademyHome } from '@/components/academy/academy-home';
import { getDeps } from '@/server/deps';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'ZOBIUM ACADEMY' };

export default async function AcademyPage() {
  const ctx = await requireRoute('/academie');
  const { prisma } = getDeps();
  await ensureAcademyIfEmpty(prisma);
  const overview = await academyOverview(prisma, ctx.user.id);
  return (
    <AppShell
      ctx={ctx}
      current="/academie"
      title="ZOBIUM ACADEMY"
      variant="compact"
      subtitle="Cinq parcours pour progresser dans ROB RUN, de la recrue au commandement. Contenu issu des fiches vérifiées de l’encyclopédie."
    >
      <AcademyHome initial={overview} csrfToken={ctx.csrfToken} />
    </AppShell>
  );
}
