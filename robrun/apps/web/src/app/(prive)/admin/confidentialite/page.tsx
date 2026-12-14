import {
  getPrivacySettings,
  getRetentionStats,
  isAttestationConfigured,
  listPrivacyLog,
  listRequests,
  previewAllPurges,
  simulateChange,
} from '@robrun/core';
import { AppShell } from '@/components/app-shell';
import { AdminGuide } from '@/components/ui/admin-guide';
import { PrivacyAdmin } from '@/components/privacy-admin';
import { getDeps } from '@/server/deps';
import { requireRoute } from '@/server/page-guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Confidentialité et RGPD' };

export default async function PrivacyAdminPage() {
  const ctx = await requireRoute('/admin/confidentialite');
  const { prisma, now, config } = getDeps();
  const [requests, stats, settings, log, previewList, attestationDb] = await Promise.all([
    listRequests(prisma, now()),
    getRetentionStats(prisma, now()),
    getPrivacySettings(prisma),
    listPrivacyLog(prisma),
    previewAllPurges(prisma),
    isAttestationConfigured(prisma),
  ]);
  const previews = Object.fromEntries(previewList.map((p) => [p.kind, p.count]));
  const proposed = settings.pendingChange ? await simulateChange(prisma, settings, settings.pendingChange) : {};
  return (
    <AppShell
      ctx={ctx}
      current="/admin/confidentialite"
      title="Confidentialité et RGPD"
      subtitle="Demandes des membres, échéances légales, conservation des données et purges. Chaque traitement est journalisé."
    >
      <AdminGuide
        purpose="Traiter les demandes RGPD des membres (accès, effacement) et régler la conservation des données."
        effect="Un effacement approuvé anonymise définitivement les données personnelles d’un membre ; une purge supprime les anciens journaux techniques."
        safety="Deux administrateurs distincts sont requis pour les actions irréversibles, avec un délai de rétractation ; les finances et les permissions ne sont jamais purgées."
      />
      <PrivacyAdmin
        csrfToken={ctx.csrfToken}
        me={ctx.user.discordId}
        initial={{
          requests,
          stats,
          settings,
          log,
          previews,
          proposed,
          attestation: { database: attestationDb, site: config.privacyAttestKey !== null },
        }}
      />
    </AppShell>
  );
}
