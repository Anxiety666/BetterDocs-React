/**
 * Pièces jointes du DISCORD CONTROL CENTER : liste FERMÉE de types, contrôle du contenu réel (octets de tête), nom assaini.
 * Jamais d'exécutable, de script, de page HTML ni de SVG (peut contenir du script). Le type annoncé par le navigateur n'est pas cru.
 */
export const ATTACHMENT_LIMITS = { files: 4, fileBytes: 8 * 1024 * 1024, totalBytes: 20 * 1024 * 1024 } as const;

const TYPES: Record<string, { mime: string; check: (b: Uint8Array) => boolean }> = {
  png: { mime: 'image/png', check: (b) => starts(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
  jpg: { mime: 'image/jpeg', check: (b) => starts(b, [0xff, 0xd8, 0xff]) },
  jpeg: { mime: 'image/jpeg', check: (b) => starts(b, [0xff, 0xd8, 0xff]) },
  gif: { mime: 'image/gif', check: (b) => starts(b, [0x47, 0x49, 0x46, 0x38]) },
  webp: { mime: 'image/webp', check: (b) => starts(b, [0x52, 0x49, 0x46, 0x46]) && starts(b.subarray(8), [0x57, 0x45, 0x42, 0x50]) },
  pdf: { mime: 'application/pdf', check: (b) => starts(b, [0x25, 0x50, 0x44, 0x46, 0x2d]) },
  txt: { mime: 'text/plain', check: (b) => !b.includes(0) && isUtf8(b) },
};
export const ALLOWED_EXTENSIONS = Object.keys(TYPES);

/** Extensions qui ne doivent apparaître nulle part dans le nom (ex. `facture.exe.png`). */
const DANGEROUS = /^(exe|bat|cmd|com|scr|js|mjs|vbs|vbe|ps1|sh|jar|msi|html|htm|svg|dll|lnk|hta|php|py|apk|dmg|iso|reg|wsf)$/i;

function starts(b: Uint8Array, sig: number[]): boolean {
  return b.length >= sig.length && sig.every((v, i) => b[i] === v);
}
function isUtf8(b: Uint8Array): boolean {
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(b);
    return true;
  } catch {
    return false;
  }
}

export interface RawFile {
  name: string;
  size: number;
  data: Uint8Array;
}
export interface CleanFile {
  name: string;
  type: string;
  data: Uint8Array;
}

export function safeFileName(name: string): { base: string; ext: string; segments: string[] } {
  const last = name.split(/[\\/]/).pop() ?? '';
  const cleaned = last
    .normalize('NFKC')
    .replace(/[^A-Za-z0-9._-]/g, '_')
    .replace(/_{2,}/g, '_')
    .slice(0, 80);
  const segments = cleaned.split('.').filter(Boolean);
  const ext = (segments.length > 1 ? segments[segments.length - 1] : '')!.toLowerCase();
  return { base: cleaned || 'fichier', ext, segments };
}

export type AttachmentVerdict = { ok: true; files: CleanFile[] } | { ok: false; code: string; message: string };

export function validateAttachments(files: readonly RawFile[]): AttachmentVerdict {
  if (files.length > ATTACHMENT_LIMITS.files)
    return { ok: false, code: 'trop_de_fichiers', message: `Au plus ${ATTACHMENT_LIMITS.files} pièces jointes par message.` };
  let total = 0;
  const out: CleanFile[] = [];
  for (const f of files) {
    const { base, ext, segments } = safeFileName(f.name);
    if (segments.slice(1).some((s) => DANGEROUS.test(s)))
      return { ok: false, code: 'fichier_interdit', message: `Le fichier « ${base} » a une extension interdite.` };
    const def = TYPES[ext];
    if (!def)
      return {
        ok: false,
        code: 'type_interdit',
        message: `Le type de « ${base} » n’est pas autorisé (autorisés : ${ALLOWED_EXTENSIONS.join(', ')}).`,
      };
    if (f.data.length === 0) return { ok: false, code: 'fichier_vide', message: `Le fichier « ${base} » est vide.` };
    if (f.data.length > ATTACHMENT_LIMITS.fileBytes)
      return { ok: false, code: 'fichier_trop_gros', message: `« ${base} » dépasse ${ATTACHMENT_LIMITS.fileBytes / 1024 / 1024} Mo.` };
    if (!def.check(f.data))
      return { ok: false, code: 'contenu_incoherent', message: `Le contenu de « ${base} » ne correspond pas à son type .${ext}.` };
    total += f.data.length;
    out.push({ name: base, type: def.mime, data: f.data });
  }
  if (total > ATTACHMENT_LIMITS.totalBytes)
    return { ok: false, code: 'total_trop_gros', message: 'Les pièces jointes dépassent 20 Mo au total.' };
  return { ok: true, files: out };
}
