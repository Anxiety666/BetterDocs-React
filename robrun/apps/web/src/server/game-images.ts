import 'server-only';
import { isImageDisplayable } from '@robrun/core';
import { getDeps } from './deps';

/**
 * Images du catalogue central AFFICHABLES (validées, licence vérifiée, fichier local avec empreinte) : `slug → chemin local`.
 * Vide tant qu'aucune image n'est validée. Une panne de base ne casse jamais la page : aucune image, emplacement neutre.
 */
export async function loadGameImages(): Promise<Record<string, string>> {
  try {
    const rows = await getDeps().prisma.gameAsset.findMany({
      where: { imageStatus: 'VALIDATED', licenseStatus: 'VERIFIED' },
      select: {
        id: true,
        slug: true,
        imageStatus: true,
        licenseStatus: true,
        imagePath: true,
        imageSha256: true,
        license: true,
        availability: true,
      },
      take: 1000,
    });
    const out: Record<string, string> = {};
    for (const r of rows)
      if (isImageDisplayable(r) && r.imagePath) {
        out[r.slug] = r.imagePath;
        // Les modules qui ne portent que l'identifiant du catalogue (COMMAND CENTER : équipement) retrouvent la même image.
        out[r.id.toLowerCase()] = r.imagePath;
      }
    return out;
  } catch {
    return {};
  }
}
