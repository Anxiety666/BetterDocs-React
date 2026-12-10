/**
 * Markdown restreint des fiches : titres, paragraphes, listes à puces, listes numérotées, cases à cocher, tableaux, **gras**.
 * Aucun HTML brut, aucun lien, aucune image : tout est rendu comme texte React (échappé). Les identifiants de titres servent au sommaire.
 */
export type Block =
  | { t: 'h'; level: 2 | 3; text: string; id: string }
  | { t: 'p'; text: string }
  | { t: 'ul'; items: { text: string; check: boolean | null }[] }
  | { t: 'ol'; items: string[] }
  | { t: 'table'; head: string[]; rows: string[][] };

export const slugifyHeading = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'section';

const cells = (line: string): string[] =>
  line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
const isSep = (line: string) => /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line.trim());

export function parseMarkdown(text: string): Block[] {
  const lines = text.split('\n').map((l) => l.trimEnd());
  const out: Block[] = [];
  const used = new Map<string, number>();
  let para: string[] = [];
  const flush = () => {
    if (para.length) out.push({ t: 'p', text: para.join(' ') });
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    if (h) {
      flush();
      const base = slugifyHeading(h[2]!);
      const n = used.get(base) ?? 0;
      used.set(base, n + 1);
      out.push({ t: 'h', level: h[1]!.length <= 2 ? 2 : 3, text: h[2]!, id: n ? `h-${base}-${n + 1}` : `h-${base}` });
    } else if (line.trim().startsWith('|') && i + 1 < lines.length && isSep(lines[i + 1]!)) {
      flush();
      const head = cells(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i]!.trim().startsWith('|')) rows.push(cells(lines[i++]!));
      i--;
      out.push({ t: 'table', head, rows });
    } else if (/^[-*]\s+/.test(line)) {
      flush();
      const items: { text: string; check: boolean | null }[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i]!)) {
        const raw = lines[i]!.replace(/^[-*]\s+/, '');
        const c = /^\[( |x|X)\]\s+(.*)$/.exec(raw);
        items.push(c ? { text: c[2]!, check: c[1] !== ' ' } : { text: raw, check: null });
        i++;
      }
      i--;
      out.push({ t: 'ul', items });
    } else if (/^\d+[.)]\s+/.test(line)) {
      flush();
      const items: string[] = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i]!)) items.push(lines[i++]!.replace(/^\d+[.)]\s+/, ''));
      i--;
      out.push({ t: 'ol', items });
    } else if (line.trim() === '') flush();
    else para.push(line.trim());
  }
  flush();
  return out;
}

/** Sommaire : titres de niveau 2 et 3 d'un texte. */
export const headingsOf = (text: string) =>
  parseMarkdown(text).flatMap((b) => (b.t === 'h' ? [{ id: b.id, text: b.text, level: b.level }] : []));
