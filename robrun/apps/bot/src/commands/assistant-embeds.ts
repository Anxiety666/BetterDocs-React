import type { Answer, AnswerTable, DeepDive } from '@robrun/core';
import { neutralizeLinks } from '@robrun/core';
import { callout, nextStep } from './design';
import { COLOR, clip, reply, type ActionRow, type Button, type Embed, type ReplyPayload } from './embeds';

/** Texte de fiche affiché tel quel : jamais de lien masqué ni de mention (la source du lien est toujours montrée à part). */
const noLinks = (t: string): string => neutralizeLinks(t);

/**
 * Mise en forme Discord des réponses de ZOBIUM INTELLIGENCE. Limites respectées : description ≤ 4 000 caractères (on vise 3 500),
 * valeur de champ ≤ 1 000, 5 rangées de 5 boutons maximum, `custom_id` ≤ 100 caractères (ici ≤ 20), libellé de bouton ≤ 80.
 */
const ZI_PREFIX = 'zi';
const PAGE_CHARS = 3500;
const ZI_FOOTER = 'ZOBIUM INTELLIGENCE · assistant à règles (pas un modèle de langage)';

const CONF: Record<string, string> = {
  HIGH: 'Confiance élevée : données recoupées',
  MEDIUM: 'Confiance moyenne : données en partie à confirmer',
  LOW: 'Confiance faible : vérifiez en jeu',
};
const stripParens = (h: string): string => h.replace(/\s*\(.*\)/, '').replace(/\*/g, '');

/** Tableau → lignes lisibles (Discord n'affiche pas de tableau) : nom en gras puis jusqu'à 4 colonnes « libellé valeur ». */
function tableLines(t: AnswerTable, maxRows = 6): string[] {
  const head = t.columns.map(stripParens);
  return t.rows.slice(0, maxRows).map((r) => {
    const rest = r.cells
      .slice(1, 5)
      .map((c, i) => (c && c !== '—' ? `${head[i + 1] ?? ''} ${c}`.trim() : ''))
      .filter(Boolean)
      .join(' · ');
    return clip(`• **${(r.cells[0] ?? '').replace(/\*/g, '')}** — ${rest}`, 220);
  });
}

interface Block {
  title: string;
  lines: string[];
}
function blocks(a: Answer): Block[] {
  const out: Block[] = [];
  for (const s of a.sections) out.push({ title: s.heading, lines: s.lines.map((l) => `• ${l}`) });
  for (const t of a.tables.slice(1)) out.push({ title: t.caption, lines: tableLines(t) });
  if (a.assumptions.length) out.push({ title: 'Hypothèses et limites', lines: a.assumptions.map((l) => `• ${l}`) });
  return out;
}

/** Pages de la réponse : page 1 = résumé, avertissements et premier tableau ; les suivantes = sections, tableaux, hypothèses. */
export function answerPages(a: Answer): string[] {
  const summary = clip(noLinks(a.summary), 700);
  const first: string[] = [];
  if (a.status === 'NO_ANSWER') {
    // Honnêteté d'abord : pas de réponse inventée, et une piste concrète pour la suite.
    first.push(
      callout('help', summary),
      '',
      nextStep('Reformulez avec le nom exact de l’objet, de l’arme ou du braquage, ou précisez votre budget ou votre équipe.'),
    );
  } else if (a.status === 'CLARIFY') {
    first.push(`**${summary}**`, '', nextStep('Choisissez une proposition avec les boutons, ou précisez votre question.'));
  } else first.push(`**${summary}**`);
  if (a.warnings.length)
    first.push('', ...a.warnings.slice(0, 3).map((w) => callout('warning', `**À vérifier** — ${clip(noLinks(w), 300)}`)));
  const t0 = a.tables[0];
  if (t0) first.push('', `__${t0.caption}__`, ...tableLines(t0));
  const pages: string[] = [clip(first.join('\n'), PAGE_CHARS)];
  let cur = '';
  for (const b of blocks(a)) {
    const text = `**${b.title}**\n${b.lines.map((l) => clip(noLinks(l), 480)).join('\n')}`;
    if (cur && cur.length + text.length + 2 > PAGE_CHARS) {
      pages.push(cur);
      cur = '';
    }
    cur = cur ? `${cur}\n\n${clip(text, PAGE_CHARS)}` : clip(text, PAGE_CHARS);
  }
  if (cur) pages.push(cur);
  return pages;
}

function sourcesField(a: Answer): { name: string; value: string } | null {
  if (a.sources.length === 0) return null;
  return {
    name: 'Sources (encyclopédie)',
    value: a.sources
      .slice(0, 6)
      .map((s) => `• ${s.title} — ${s.reliabilityLabel}${s.outdated ? ' ⚠️' : ''}`)
      .join('\n'),
  };
}

export function answerEmbed(a: Answer, pages: string[], page: number, thumbnailUrl?: string | null, links?: string | null): Embed {
  const color = a.status === 'NO_ANSWER' ? COLOR.warning : a.status === 'CLARIFY' ? COLOR.info : COLOR.brand;
  const src = sourcesField(a);
  const conf = a.status === 'ANSWER' ? ` · ${CONF[a.confidence] ?? ''}` : '';
  return {
    color,
    title: `${a.status === 'ANSWER' ? '🧠 ' : ''}${a.title}${pages.length > 1 ? ` (${page + 1}/${pages.length})` : ''}`,
    description: pages[page] ?? '',
    ...(page === 0 && (src || links)
      ? { fields: [...(src ? [src] : []), ...(links ? [{ name: 'Fiches sur le site', value: clip(links, 1000) }] : [])] }
      : {}),
    ...(page === 0 && thumbnailUrl ? { thumbnail: { url: thumbnailUrl } } : {}),
    footer: { text: clip(`${ZI_FOOTER}${conf}`, 2000) },
  };
}

const cid = (sid: string, action: string): string => `${ZI_PREFIX}:${sid}:${action}`;
export function parseCid(id: string): { sid: string; action: string } | null {
  const m = /^zi:([a-z0-9]{10}):(prev|next|deep|share|f[0-3]|c[0-3])$/.exec(id);
  return m ? { sid: m[1]!, action: m[2]! } : null;
}

const btn = (label: string, id: string, style: 1 | 2 | 3 = 2, disabled = false): Button => ({
  type: 2,
  style,
  label: clip(label, 80),
  custom_id: id,
  ...(disabled ? { disabled: true } : {}),
});

interface ComponentOptions {
  sid: string;
  page: number;
  pages: number;
  answer: Answer;
  siteUrl: string | null;
  canShare: boolean;
  /** Commande d'origine : permet de proposer l'outil de ZOBIUM STRATEGY correspondant. */
  command?: string | undefined;
}
/** Onglet de `/strategie` qui prolonge la commande (le site détaille ; aucun calcul n'est fait par le moteur conversationnel). */
const STRATEGY_TAB: Record<string, string> = {
  arme: 'armes',
  comparer: 'armes',
  vehicule: 'vehicules',
  rentabilite: 'rentabilite',
  braquage: 'braquage',
  loot: 'braquage',
  carte: 'lieux',
};
function answerComponents(o: ComponentOptions): ActionRow[] {
  const rows: ActionRow[] = [];
  const nav: Button[] = [];
  if (o.pages > 1) {
    nav.push(btn('◀ Précédent', cid(o.sid, 'prev'), 2, o.page === 0), btn('Suivant ▶', cid(o.sid, 'next'), 2, o.page >= o.pages - 1));
  }
  if (o.answer.status === 'ANSWER') {
    nav.push(btn('Approfondir', cid(o.sid, 'deep'), 1));
    if (o.canShare) nav.push(btn('Partager dans le salon', cid(o.sid, 'share'), 2));
  }
  if (nav.length) rows.push({ type: 1, components: nav });
  const links: Button[] = [];
  const top = o.answer.sources[0];
  if (o.siteUrl && top) links.push({ type: 2, style: 5, label: 'Voir la fiche complète', url: `${o.siteUrl}/encyclopedie/${top.slug}` });
  if (o.siteUrl) links.push({ type: 2, style: 5, label: 'ZOBIUM INTELLIGENCE (site)', url: `${o.siteUrl}/zobium-intelligence` });
  const tab = o.command ? STRATEGY_TAB[o.command] : undefined;
  if (o.siteUrl && tab)
    links.push({ type: 2, style: 5, label: 'Comparer sur ZOBIUM STRATEGY', url: `${o.siteUrl}/strategie?onglet=${tab}` });
  if (links.length) rows.push({ type: 1, components: links });
  const choices = o.answer.clarify?.choices ?? [];
  const follow = (choices.length ? choices : o.answer.followUps).slice(0, 4);
  if (follow.length)
    rows.push({
      type: 1,
      components: follow.map((f, i) => btn(f, cid(o.sid, `${choices.length ? 'c' : 'f'}${i}`))),
    });
  return rows;
}

export interface ReplyOptions {
  sid: string;
  page: number;
  pages: string[];
  answer: Answer;
  siteUrl: string | null;
  canShare: boolean;
  command?: string | undefined;
}
export function answerReply(o: ReplyOptions): ReplyPayload {
  return reply([answerEmbed(o.answer, o.pages, o.page)], answerComponents({ ...o, pages: o.pages.length }));
}

export function deepEmbed(a: Answer, dives: DeepDive[]): Embed {
  return {
    color: COLOR.info,
    title: `🔎 Approfondir — ${a.title}`,
    description: clip(
      dives.length === 0
        ? 'Aucune fiche à détailler.'
        : dives
            .map(
              (d) =>
                `**${d.title}** — ${d.reliabilityLabel}${d.verifiedAt ? ` (vérifiée le ${d.verifiedAt.slice(0, 10)})` : ''}\n${d.excerpt}`,
            )
            .join('\n\n'),
      PAGE_CHARS,
    ),
    footer: { text: 'Début du texte des fiches citées · ' + ZI_FOOTER },
  };
}
