import path from 'node:path';
import type { PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import { AssetError, type Actor } from './service';
import { isSafeAssetPath } from './policy';

/**
 * Stockage PRIVÉ des images importées (phase 13.3, finalisation 13.2.4).
 * Une image non validée n'est JAMAIS dans `public/` (servi à tout membre connecté) : l'importation écrit dans un dossier hors du site
 * (`storage/assets-staging`, ignoré par Git et absent des images Docker) ; `npm run assets:publier` ne copie dans `public/game-assets`
 * que les images VALIDÉES avec licence vérifiée et empreinte identique.
 */
export const DEFAULT_STAGING_DIR = 'storage/assets-staging';

export function stagingRoot(env: Record<string, string | undefined> = process.env, cwd: string = process.cwd()): string {
  return path.resolve(cwd, env.ASSETS_STAGING_DIR ?? DEFAULT_STAGING_DIR);
}

/** Vrai si `file` est strictement sous `root` (après résolution), jamais `root` lui-même. */
export function isInside(root: string, file: string): boolean {
  const rel = path.relative(path.resolve(root), path.resolve(file));
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

export interface BatchManifest {
  batchId: string;
  createdAt: string;
  entries: {
    slug: string;
    imagePath: string;
    sha256: string;
    prev: { imagePath: string | null; imageSha256: string | null; imageStatus: string };
  }[];
}

export const BATCH_ID = /^lot-[0-9]{8}T[0-9]{6}Z-[a-f0-9]{6}$/;

/**
 * Enregistre les propositions d'un lot de façon ATOMIQUE : tout ou rien, dans une seule transaction.
 * L'état précédent de chaque objet est conservé dans le manifeste pour pouvoir annuler le lot.
 */
export async function applyImportAtomic(
  db: PrismaClient,
  batchId: string,
  entries: { slug: string; imagePath: string; sha256: string }[],
  actor: Actor,
): Promise<BatchManifest> {
  if (!BATCH_ID.test(batchId)) throw new AssetError('bad_request', 'Identifiant de lot invalide.');
  if (entries.length === 0 || entries.length > 2000) throw new AssetError('bad_request', 'Un lot contient de 1 à 2000 images.');
  for (const e of entries)
    if (!isSafeAssetPath(e.imagePath) || !/^[a-f0-9]{64}$/.test(e.sha256))
      throw new AssetError('bad_request', 'Chemin ou empreinte invalide.');
  return db.$transaction(async (tx) => {
    const manifest: BatchManifest = { batchId, createdAt: new Date().toISOString(), entries: [] };
    for (const e of entries) {
      const a = await tx.gameAsset.findUnique({ where: { slug: e.slug } });
      if (!a) throw new AssetError('not_found', `Objet inconnu : ${e.slug}`);
      if (a.imageStatus === 'VALIDATED') throw new AssetError('bad_request', `Déjà validé : ${e.slug}`);
      manifest.entries.push({ ...e, prev: { imagePath: a.imagePath, imageSha256: a.imageSha256, imageStatus: a.imageStatus } });
      await tx.gameAsset.update({
        where: { id: a.id },
        data: {
          imagePath: e.imagePath,
          imageSha256: e.sha256,
          imageStatus: 'PROPOSED',
          lockedFields: { set: [...new Set([...a.lockedFields, 'imagePath'])] },
        },
      });
    }
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'asset.batch_imported',
      actorDiscordId: actor.discordId,
      actorName: actor.name,
      targetType: 'GameAssetBatch',
      targetId: batchId,
      details: { count: manifest.entries.length },
    });
    return manifest;
  });
}

/**
 * Annule un lot : seuls les objets encore PROPOSÉS avec la même empreinte reviennent à leur état d'avant (un objet déjà validé ou modifié
 * depuis n'est jamais touché). Transaction unique ; retourne les objets non restaurés.
 */
export async function revertImportBatch(
  db: PrismaClient,
  manifest: BatchManifest,
  actor: Actor,
): Promise<{ restored: string[]; skipped: string[] }> {
  return db.$transaction(async (tx) => {
    const restored: string[] = [];
    const skipped: string[] = [];
    for (const e of manifest.entries) {
      const a = await tx.gameAsset.findUnique({ where: { slug: e.slug } });
      if (a?.imageStatus !== 'PROPOSED' || a.imageSha256 !== e.sha256) {
        skipped.push(e.slug);
        continue;
      }
      const prevStatus = e.prev.imageStatus === 'VALIDATED' ? 'MISSING' : e.prev.imageStatus;
      await tx.gameAsset.update({
        where: { id: a.id },
        data: {
          imagePath: e.prev.imageStatus === 'VALIDATED' ? null : e.prev.imagePath,
          imageSha256: e.prev.imageStatus === 'VALIDATED' ? null : e.prev.imageSha256,
          imageStatus: prevStatus as 'MISSING' | 'PROPOSED' | 'REJECTED',
        },
      });
      restored.push(e.slug);
    }
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'asset.batch_reverted',
      actorDiscordId: actor.discordId,
      actorName: actor.name,
      targetType: 'GameAssetBatch',
      targetId: manifest.batchId,
      details: { restored: restored.length, skipped: skipped.length },
    });
    return { restored, skipped };
  });
}
