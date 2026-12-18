import { crc32, inflateRawSync } from 'node:zlib';

/**
 * Lecteur de ZIP durci pour l'importation par lots (phase 13.3, finalisation 13.2.4).
 * Tout se passe EN MÉMOIRE : rien n'est jamais extrait sur le disque à partir d'un nom venant de l'archive.
 * Refus : chiffrement, ZIP64/multi-disques, méthodes autres que « stocké »/« deflate », liens symboliques, dossiers imbriqués,
 * noms hors liste blanche (traversée de chemin, chemin absolu, lecteur Windows, octets de contrôle, fichiers cachés), doublons (casse comprise),
 * trop d'entrées, taille déclarée/réelle excessive, taux de compression suspect (bombe), plages de données qui se chevauchent, CRC faux,
 * extension qui ne correspond pas aux octets magiques.
 */
export interface ZipLimits {
  maxEntries: number;
  maxFileBytes: number;
  maxTotalBytes: number;
  maxRatio: number;
}
export const DEFAULT_ZIP_LIMITS: ZipLimits = { maxEntries: 500, maxFileBytes: 6_000_000, maxTotalBytes: 120_000_000, maxRatio: 100 };

export class ZipError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export const ZIP_NAME = /^[a-z0-9][a-z0-9._-]{0,100}\.(png|webp|avif)$/i;

export function sniffImageKind(b: Buffer): 'png' | 'webp' | 'avif' | null {
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (b.length >= 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  if (b.length >= 12 && b.toString('latin1', 4, 8) === 'ftyp' && /^(avif|avis)$/.test(b.toString('latin1', 8, 12))) return 'avif';
  return null;
}

export interface ZipFile {
  name: string;
  data: Buffer;
}

export function readSafeZip(buf: Buffer, limits: ZipLimits = DEFAULT_ZIP_LIMITS): ZipFile[] {
  if (buf.length < 22) throw new ZipError('zip_invalide', 'Archive trop courte.');
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65_535); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new ZipError('zip_invalide', 'Fin d’archive introuvable.');
  const disk = buf.readUInt16LE(eocd + 4);
  const cdDisk = buf.readUInt16LE(eocd + 6);
  const count = buf.readUInt16LE(eocd + 10);
  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdOffset = buf.readUInt32LE(eocd + 16);
  if (disk !== 0 || cdDisk !== 0) throw new ZipError('zip_multidisque', 'Archive en plusieurs parties refusée.');
  if (count === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) throw new ZipError('zip64', 'ZIP64 refusé.');
  if (count === 0) throw new ZipError('zip_vide', 'Archive vide.');
  if (count > limits.maxEntries) throw new ZipError('trop_d_entrees', `Plus de ${limits.maxEntries} entrées.`);
  if (cdOffset + cdSize > eocd) throw new ZipError('zip_invalide', 'Répertoire central hors limites.');

  const files: ZipFile[] = [];
  const seen = new Set<string>();
  const ranges: [number, number][] = [];
  let total = 0;
  let p = cdOffset;
  for (let n = 0; n < count; n++) {
    if (p + 46 > eocd || buf.readUInt32LE(p) !== 0x02014b50) throw new ZipError('zip_invalide', 'Entrée du répertoire invalide.');
    const flags = buf.readUInt16LE(p + 8);
    const method = buf.readUInt16LE(p + 10);
    const crc = buf.readUInt32LE(p + 16);
    const compSize = buf.readUInt32LE(p + 20);
    const size = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const externalAttr = buf.readUInt32LE(p + 38);
    const localOffset = buf.readUInt32LE(p + 42);
    if (p + 46 + nameLen + extraLen + commentLen > eocd) throw new ZipError('zip_invalide', 'Entrée tronquée.');
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    p += 46 + nameLen + extraLen + commentLen;

    if (flags & 0x1 || flags & 0x40) throw new ZipError('chiffre', `« ${safe(name)} » est chiffré.`);
    if (compSize === 0xffffffff || size === 0xffffffff || localOffset === 0xffffffff) throw new ZipError('zip64', 'ZIP64 refusé.');
    const mode = externalAttr >>> 16;
    if ((mode & 0xf000) === 0xa000) throw new ZipError('lien_symbolique', `« ${safe(name)} » est un lien symbolique.`);
    if (name.endsWith('/')) {
      if (size !== 0) throw new ZipError('zip_invalide', 'Dossier avec contenu.');
      continue; // les dossiers vides sont ignorés ; les fichiers imbriqués sont refusés ci-dessous
    }
    if (!ZIP_NAME.test(name))
      throw new ZipError('nom_refuse', `Nom refusé : « ${safe(name)} » (à plat, minuscules/chiffres, png/webp/avif).`);
    const key = name.toLowerCase();
    if (seen.has(key)) throw new ZipError('doublon', `Nom en double : « ${safe(name)} ».`);
    seen.add(key);
    if (method !== 0 && method !== 8) throw new ZipError('methode', `Méthode de compression refusée pour « ${safe(name)} ».`);
    if (size > limits.maxFileBytes) throw new ZipError('trop_gros', `« ${safe(name)} » dépasse ${limits.maxFileBytes} octets.`);
    total += size;
    if (total > limits.maxTotalBytes) throw new ZipError('trop_gros', 'Taille totale décompressée excessive.');
    if (method === 0 && compSize !== size) throw new ZipError('zip_invalide', 'Tailles incohérentes.');
    if (compSize > 0 && size / compSize > limits.maxRatio)
      throw new ZipError('bombe', `Taux de compression suspect pour « ${safe(name)} ».`);

    if (localOffset + 30 > cdOffset || buf.readUInt32LE(localOffset) !== 0x04034b50)
      throw new ZipError('zip_invalide', 'En-tête local invalide.');
    const lName = buf.readUInt16LE(localOffset + 26);
    const lExtra = buf.readUInt16LE(localOffset + 28);
    if (buf.toString('utf8', localOffset + 30, localOffset + 30 + lName) !== name) throw new ZipError('zip_invalide', 'Noms incohérents.');
    const start = localOffset + 30 + lName + lExtra;
    const end = start + compSize;
    if (end > cdOffset) throw new ZipError('zip_invalide', 'Données hors limites.');
    for (const [a, b] of ranges) if (start < b && a < end) throw new ZipError('chevauchement', 'Plages de données qui se chevauchent.');
    ranges.push([start, end]);

    let data: Buffer;
    if (method === 0) data = Buffer.from(buf.subarray(start, end));
    else {
      try {
        data = inflateRawSync(buf.subarray(start, end), { maxOutputLength: size + 1 });
      } catch {
        throw new ZipError('bombe', `Décompression refusée pour « ${safe(name)} ».`);
      }
    }
    if (data.length !== size) throw new ZipError('zip_invalide', `Taille réelle différente pour « ${safe(name)} ».`);
    if (crc32(data) >>> 0 !== crc) throw new ZipError('crc', `Somme de contrôle fausse pour « ${safe(name)} ».`);
    const kind = sniffImageKind(data);
    const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
    if (!kind || kind !== ext) throw new ZipError('contenu_refuse', `« ${safe(name)} » n’est pas une vraie image ${ext}.`);
    files.push({ name, data });
  }
  return files;
}

function safe(s: string): string {
  return s.replace(/[^\x20-\x7e]/g, '?').slice(0, 80);
}
