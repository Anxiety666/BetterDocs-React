import type { PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import { purgeRateLimits } from '../rate-limit';
import type { DiscordClient } from '../discord/client';
import type { Logger } from '../logger';
import { applyMemberState, invalidateMember, markMemberLeft, snapshotFromMember } from './members';
import { syncAllRoles } from './roles';

export interface ReconcileStats {
  roles: { upserted: number; deleted: number };
  membersSeen: number;
  membersLeft: number;
  sessionsPurged: number;
}

/**
 * Vérification périodique de secours : rattrape tout événement manqué (bot hors ligne, déconnexion gateway…).
 * Discord est la source de vérité : rôles, membres présents, membres partis.
 * Toute erreur d'API interrompt la réconciliation SANS rien supprimer (jamais d'éviction sur données partielles).
 */
export async function reconcileGuild(p: {
  prisma: PrismaClient;
  client: DiscordClient;
  guildId: string;
  logger?: Logger;
  now?: () => Date;
}): Promise<ReconcileStats> {
  const now = p.now ?? (() => new Date());
  const startedAt = now();

  const roles = await syncAllRoles(p.prisma, p.guildId, await p.client.getGuildRoles(p.guildId));

  const seen = new Set<string>();
  let after = '0';
  for (;;) {
    const pageStartedAt = now();
    const page = await p.client.listGuildMembers(p.guildId, after, 1000);
    for (const member of page) {
      const snap = snapshotFromMember(member);
      if (!snap) continue;
      seen.add(snap.discordId);
      await applyMemberState(p.prisma, snap, { guildId: p.guildId, now: pageStartedAt, ifOlderThan: pageStartedAt });
    }
    if (page.length < 1000) break;
    const last = page[page.length - 1]?.user?.id;
    if (!last) break;
    after = last;
  }

  // Les membres connus mais absents de la liste complète ont quitté le serveur.
  let membersLeft = 0;
  if (seen.size > 0) {
    const stale = await p.prisma.user.findMany({
      where: { inGuild: true, discordId: { notIn: [...seen] }, OR: [{ rolesVerifiedAt: null }, { rolesVerifiedAt: { lt: startedAt } }] },
      select: { discordId: true },
    });
    for (const { discordId } of stale) {
      // Absent de la liste ne suffit pas : un départ n'est CONFIRMÉ que par une réponse « membre inconnu » de Discord.
      try {
        if ((await p.client.getGuildMember(p.guildId, discordId)) === null) {
          await markMemberLeft(p.prisma, discordId, 'absent_de_la_reconciliation');
          membersLeft++;
        }
      } catch (error) {
        // Confirmation impossible : rien n'est supprimé, mais le cache est invalidé (revérification en direct à la prochaine action).
        await invalidateMember(p.prisma, discordId);
        p.logger?.warn('Départ non confirmé : cache invalidé', { error });
      }
    }
  }

  const purged = await p.prisma.session.deleteMany({ where: { expiresAt: { lt: now() } } });
  await purgeRateLimits(p.prisma, now()).catch(() => undefined); // compteurs de débit expirés

  const stats: ReconcileStats = { roles, membersSeen: seen.size, membersLeft, sessionsPurged: purged.count };
  if (roles.deleted > 0 || membersLeft > 0) {
    await writeAudit(p.prisma, { category: 'SYNC', action: 'reconcile.changes', details: { rolesDeleted: roles.deleted, membersLeft } });
  }
  p.logger?.info('Réconciliation terminée', { ...stats });
  return stats;
}
