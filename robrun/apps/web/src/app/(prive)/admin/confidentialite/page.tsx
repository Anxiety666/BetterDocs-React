import { getPrivacySettings, getRetentionStats, listPrivacyLog, listRequests } from '@robrun/core';
import { AppShell } from '@/components/app-shell';
import { PrivacyAdmin } from '@/components/privacy-admin';
import { getDeps } from '@/server/deps';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Confidentialité et RGPD' };

export default async function PrivacyAdminPage() {
  const ctx = await requireRoute('/admin/confidentialite');
  const { prisma, now } = getDeps();
  const [requests, stats, settings, log] = await Promise.all([
    listRequests(prisma, now()),
    getRetentionStats(prisma, now()),
    getPrivacySettings(prisma),
    listPrivacyLog(prisma),
  ]);
  return (
    <AppShell
      ctx={ctx}
      current="/admin/confidentialite"
      title="Confidentialité et RGPD"
      subtitle="Demandes des membres, échéances légales, conservation des données et purges. Chaque traitement est journalisé."
    >
      <PrivacyAdmin csrfToken={ctx.csrfToken} me={ctx.user.discordId} initial={{ requests, stats, settings, log }} />
    </AppShell>
  );
}
