import { ensureKnowledge, setEmptyKnowledgeHook, type Logger } from '@robrun/core';
import type { PrismaClient } from '@robrun/db';

/**
 * Initialisation automatique de l'encyclopédie (correctif de production, phase 12.3) : au démarrage puis périodiquement, charge le contenu
 * rédigé et les données MetaForge. Idempotent et non destructif (aucune suppression, corrections manuelles préservées) ; aucun SQL manuel.
 * Une panne réseau n'arrête rien : l'essai suivant (30 min plus tard tant que les données de jeu manquent, sinon toutes les 6 h) reprend.
 */
export function startKnowledgeLoop(p: { prisma: PrismaClient; logger: Logger }) {
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  const run = async (): Promise<void> => {
    if (stopped) return;
    const r = await ensureKnowledge({ prisma: p.prisma }, { metaForge: 'auto' });
    if (r.editorial.created + r.editorial.updated > 0 || r.metaforge !== 'SKIPPED' || !r.ran)
      p.logger.info('Encyclopédie initialisée / mise à jour', {
        metaforge: r.metaforge,
        editorial: r.editorial,
        state: r.state,
        ran: r.ran,
      });
    schedule(r.state === 'OK' ? 6 * 3_600_000 : 30 * 60_000);
  };
  const schedule = (ms: number) => {
    if (stopped) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void run(), ms);
    timer.unref();
  };
  // Une question posée sur une base vide relance aussitôt l'initialisation (au plus une passe à la fois).
  setEmptyKnowledgeHook(() => void run());
  return {
    trigger: run,
    stop: () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    },
  };
}
