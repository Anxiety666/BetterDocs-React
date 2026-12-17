import type { AssistantContext, Answer, PlayerGoal, TopicFrame } from './types';
import { ENGINE_ID } from './types';

/**
 * Compréhension conversationnelle DÉTERMINISTE (phase 13.2.1) : références aux réponses précédentes, retour à un sujet, préférences et
 * demandes de précision. Tout est reformulé en une question explicite que le moteur à règles sait traiter ; la lecture retenue est
 * toujours affichée au membre (« Interprété comme : … »). Fonctions pures, sans base ni réseau.
 */

export const foldFr = (s: string): string =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’`]/g, "'");

const ORDINALS: [RegExp, number][] = [
  [/\b(premier|premiere|1er|1ere|1re)\b/, 0],
  [/\b(deuxieme|seconde|second|2e|2eme)\b/, 1],
  [/\b(troisieme|3e|3eme)\b/, 2],
  [/\b(quatrieme|4e|4eme)\b/, 3],
  [/\b(derniere|dernier)\b/, -1],
];
const ORDINAL_PHRASE =
  /\b(?:la|le|l'|cette|ce)?\s*(?:premi[eè]re?|1(?:er|[eè]re|re)|deuxi[eè]me|seconde?|2e(?:me)?|troisi[eè]me|3e(?:me)?|quatri[eè]me|4e(?:me)?|derni[eè]re?)\b(?:\s+(?:arme|option|proposition|suggestion|possibilit[eé]|solution|choix|fiche|r[eé]ponse))?/i;
const DEMONSTRATIVE = /\b(celle|celui)[- ](ci|la|là)\b|\bce dernier\b|\bcette derni[eè]re\b/i;

export type Understanding =
  | { kind: 'plain'; question: string; ctx: AssistantContext }
  | { kind: 'rewrite'; question: string; ctx: AssistantContext; interpretedAs: string }
  | { kind: 'summarize_last'; ctx: AssistantContext }
  | { kind: 'clarify'; question: string; choices: string[]; ctx: AssistantContext };

const QUESTION_WORDS = new Set(
  foldFr(
    'combien ça ca coûte coute coutent rapporte rapportent beaucoup vaut valent quelle quel quels quelles arme armes je tu on il elle prends prend ' +
      'est sont ce cette ces que qui quoi cela cher chere pas peu plus moins très tres bien un une des le la les de du d l ' +
      'et ou mais donc donne dis moi me te se en y à a au aux pour par sur dans avec sans comment pourquoi quand où ou',
  ).split(/\s+/),
);

/** Mots qui qualifient sans désigner de sujet : une question qui n'en contient que ceux-là ne peut pas recevoir de réponse sérieuse. */
const GENERIC_WORDS = new Set(
  foldFr(
    "c'est rentable rentables interessant interessante interessants utile utiles mieux meilleur meilleure meilleurs coup maintenant ensuite apres " +
      'vraiment gain gains argent prix cout valeur faire prendre choisir choisis prends fais dois lequel laquelle lesquels lesquelles ' +
      'bon bonne mal alors',
  ).split(/\s+/),
);

function contentWords(q: string): string[] {
  return foldFr(q)
    .replace(/[^a-z0-9' ]/g, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/^['"]+|['"]+$/g, ''))
    .filter((w) => w.length > 1 && !QUESTION_WORDS.has(w) && !/^\d+$/.test(w));
}

/** Objectifs déclarés (liste fermée) : « je veux gagner de l'argent », « je préfère le PvP »… */
export function extractGoals(q: string): PlayerGoal[] {
  const f = foldFr(q);
  if (!/\b(je veux|mon objectif|mes objectifs|je cherche|j'aimerais|je souhaite|je vise|mon but|je prefere|je préfère|j'aime)\b/.test(f))
    return [];
  const goals: PlayerGoal[] = [];
  if (/\b(argent|gagner|riche|enrichir|rentab|farm)/.test(f)) goals.push('ARGENT');
  if (/\b(pvp|combat|se battre|tuer|duel|fusillade)/.test(f)) goals.push('COMBAT');
  if (/\b(base|batir|construire|construction)/.test(f)) goals.push('BASE');
  if (/\b(apprendre|debuter|decouvrir|comprendre|progresser)/.test(f)) goals.push('APPRENDRE');
  return goals;
}

/** Équipement déjà possédé : « j'ai déjà un gilet lourd et un PDW90 ». Libellés libres (≤ 5, ≤ 40 car.), jamais interprétés comme des ordres. */
export function extractEquipment(q: string): string[] {
  const m = /\bj'ai (?:d[eé]j[aà] )?((?:un|une|le|la|les|des|du)\b[^.?!;]{2,80})/i.exec(q.replace(/[’`]/g, "'"));
  if (!m?.[1]) return [];
  return m[1]
    .split(/\s*(?:,| et )\s*/i)
    .map((x) =>
      x
        .replace(/^(un|une|le|la|les|des|du|de la|de l')\s+/i, '')
        .replace(/\s+(et|mais|donc|alors).*$/i, '')
        .trim(),
    )
    .filter((x) => x.length >= 2 && x.length <= 40 && !/^(budget|argent|\d)/i.test(x))
    .slice(0, 5);
}

/** Retire de la liste des sujets ceux qui sont identiques, garde les plus récents en premier (5 au plus). */
export function pushTopic(topics: readonly TopicFrame[] | undefined, t: TopicFrame): TopicFrame[] {
  const label = t.label.trim().slice(0, 60);
  if (!label) return [...(topics ?? [])].slice(0, 5);
  const rest = (topics ?? []).filter((x) => foldFr(x.label) !== foldFr(label));
  return [{ ...t, label }, ...rest].slice(0, 5);
}

/** Retrouve un sujet de la pile cité dans la question (mot de ≥ 4 lettres du libellé présent dans la question). */
export function matchTopic(question: string, topics: readonly TopicFrame[] | undefined, skipFirst = false): TopicFrame | null {
  if (!topics?.length) return null;
  const q = foldFr(question);
  const qWords = new Set(
    q
      .replace(/[^a-z0-9' ]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 4),
  );
  for (const [i, t] of topics.entries()) {
    if (skipFirst && i === 0) continue;
    const words = foldFr(t.label)
      .replace(/[^a-z0-9' ]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 4 && !QUESTION_WORDS.has(w));
    // tolère le pluriel/singulier (« gilet » / « gilets »)
    if (words.some((w) => qWords.has(w) || qWords.has(w.replace(/s$/, '')) || qWords.has(`${w}s`))) return t;
  }
  return null;
}

const SUMMARY_RE = /\br[eé]sum(?:e|er|ez)\b.*\b(r[eé]ponse|[cç]a|cela|tout|ce que)/i;
const BACK_RE = /\b(revenons|revenir|reviens|retournons|retour|reprenons)\b\s*(?:à|a|au|aux|sur)?\s*(?:la |le |les |l')?(.*)/i;

/**
 * Étape de compréhension, avant le moteur. N'utilise que le contexte de la conversation (mémo de la dernière réponse, pile de sujets,
 * préférences) : jamais d'autre membre, jamais de donnée de clan.
 */
export function understand(question: string, ctx: AssistantContext): Understanding {
  const q = question.trim();
  const last = ctx.last;

  // 1. Résumer la dernière réponse.
  if (SUMMARY_RE.test(q) && last) return { kind: 'summarize_last', ctx };

  // 2. Retour à un sujet précédent : « Revenons au wipe : que préparer ? ».
  const back = BACK_RE.exec(q);
  if (back) {
    const target = matchTopic(back[2] ?? '', ctx.topics);
    if (target) {
      const tail = (back[2] ?? '').split(/[:?]/).slice(1).join(' ').trim() || 'que dois-je savoir ?';
      const nextCtx: AssistantContext = { ...ctx, slugs: target.slugs, intent: target.intent };
      return { kind: 'rewrite', question: `${target.label} : ${tail}`, ctx: nextCtx, interpretedAs: `Retour au sujet « ${target.label} »` };
    }
  }

  // 3. Référence ordinale ou démonstrative à la liste de la dernière réponse.
  if (last?.items.length) {
    const fq = foldFr(q);
    const ord = ORDINALS.find(([re]) => re.test(fq));
    if (ord && ORDINAL_PHRASE.test(q) && q.length < 160) {
      const idx = ord[1] < 0 ? last.items.length - 1 : ord[1];
      const item = last.items[idx];
      if (item) {
        const rewritten = q.replace(ORDINAL_PHRASE, item.title);
        return {
          kind: 'rewrite',
          question: rewritten === q ? `${q} (${item.title})` : rewritten,
          ctx: { ...ctx, slugs: [item.slug] },
          interpretedAs: `« ${ord[1] < 0 ? 'la dernière' : ord[1] === 0 ? 'la première' : `la n° ${ord[1] + 1}`} » = ${item.title}`,
        };
      }
    }
    if (DEMONSTRATIVE.test(q)) {
      const item = last.items[0];
      if (item)
        return {
          kind: 'rewrite',
          question: q.replace(DEMONSTRATIVE, item.title),
          ctx: { ...ctx, slugs: [item.slug] },
          interpretedAs: `« celle-ci » = ${item.title}`,
        };
    }
    // 4. « Laquelle est la meilleure ? » après une comparaison de deux éléments.
    if (/\b(laquelle|lequel|lesquel(?:le)?s)\b/i.test(q) && last.items.length >= 2 && last.intent === 'COMPARE') {
      const [a, b] = last.items as [{ slug: string; title: string }, { slug: string; title: string }];
      const criterion = /\b(pour|en|dans|au|aux|à)\b[^?]*/i.exec(q)?.[0]?.trim();
      return {
        kind: 'rewrite',
        question: `Compare ${a.title} et ${b.title}`,
        ctx: { ...ctx, slugs: [a.slug, b.slug] },
        interpretedAs: `Comparaison de ${a.title} et ${b.title}${criterion ? ` (critère : ${criterion})` : ''}`,
      };
    }
  }

  // 5. Question qui cite un sujet précédent différent du sujet courant : on restaure ce sujet (« Pour le gilet, lequel… »).
  const cited = matchTopic(q, ctx.topics, true);
  if (cited?.titles && cited.titles.length >= 2 && /\b(lequel|laquelle|meilleur|meilleure|mieux)\b/i.test(q)) {
    const [a, b] = cited.titles;
    return {
      kind: 'rewrite',
      question: `Compare ${a} et ${b}`,
      ctx: { ...ctx, slugs: cited.slugs.slice(0, 2), intent: 'COMPARE' },
      interpretedAs: `Sujet repris : ${cited.label} — comparaison de ${a} et ${b}`,
    };
  }
  if (cited && contentWords(q).length <= 8 && !/\b(compare|difference|versus|vs)\b/i.test(foldFr(q))) {
    return {
      kind: 'rewrite',
      question: q,
      ctx: { ...ctx, slugs: cited.slugs, intent: cited.intent },
      interpretedAs: `Sujet repris : ${cited.label}`,
    };
  }

  // 6. Précisions nécessaires : question évaluative ou chiffrée sans aucun sujet (ni dans la phrase, ni dans la conversation).
  const fq = foldFr(q);
  if (
    !ctx.slugs?.length &&
    !ctx.last &&
    !/\b(?:arme|armes|fusil|pistolet)\b/.test(fq) && // la question d'arme a sa propre précision (budget)
    contentWords(q).every((w) => GENERIC_WORDS.has(w)) &&
    /^(combien|ca|cela|quel(?:le)?s?|lequel|laquelle|lesquel(?:le)?s|est[- ]ce|c['’ ]?est|je (?:prends|fais|choisis|dois)|que (?:faire|prendre|choisir)|on (?:fait|prend)|et alors)\b/.test(
      fq,
    ) &&
    fq.split(/\s+/).length <= 8
  )
    return {
      kind: 'clarify',
      question: 'De quoi parlez-vous ? Je n’ai pas de sujet en cours : citez l’objet, l’arme ou le braquage.',
      choices: ['Une arme', 'Un braquage', 'Un véhicule', 'Un équipement'],
      ctx,
    };
  if (/\bquel(?:le)? (?:arme|fusil|pistolet)\b.*\b(prends?|choisir|acheter|prendre|conseill)/.test(fq) && ctx.budget === undefined) {
    return {
      kind: 'clarify',
      question: 'Quel budget avez-vous pour cette arme ? Je choisis selon ce que vous pouvez dépenser (et votre style de jeu).',
      choices: ['10 000 $', '30 000 $', '100 000 $', 'Je ne sais pas'],
      ctx,
    };
  }
  return { kind: 'plain', question: q, ctx };
}

/** Résumé déterministe de la réponse précédente : ses deux premières phrases, sans rien ajouter. */
export function summarizeLast(ctx: AssistantContext): Answer {
  const last = ctx.last;
  const sentences = (last?.summary ?? '').split(/(?<=[.!?])\s+/).filter(Boolean);
  const text = sentences.slice(0, 2).join(' ') || 'Je n’ai pas de réponse précédente à résumer.';
  return {
    engine: ENGINE_ID,
    status: last ? 'ANSWER' : 'NO_ANSWER',
    intent: last?.intent ?? 'GENERAL',
    title: last ? `En bref : ${last.title}` : 'Rien à résumer',
    summary: text,
    sections: last?.items.length ? [{ heading: 'Éléments évoqués', lines: last.items.map((i) => i.title) }] : [],
    tables: [],
    sources: last?.refs ?? [],
    assumptions: ['Résumé de ma réponse précédente, sans information nouvelle.'],
    warnings: [],
    followUps: [],
    confidence: last ? 'HIGH' : 'LOW',
    context: ctx,
    route: 'memory',
  };
}

/** Mémo de la réponse (titres et slugs publics, bornés) à stocker dans le contexte de la conversation. */
export function memoOf(a: Answer): AssistantContext['last'] {
  const items: { slug: string; title: string }[] = [];
  // Une comparaison mémorise les éléments comparés (pas les guides cités en complément).
  if (a.intent === 'COMPARE') {
    const cmp = a.sources.filter((s) => s.kind !== 'GUIDE' && s.kind !== 'ARTICLE' && s.kind !== 'MECHANIC');
    if (cmp.length >= 2)
      return {
        title: a.title.slice(0, 120),
        summary: a.summary.slice(0, 600),
        intent: a.intent,
        items: cmp.slice(0, 4).map((s) => ({ slug: s.slug, title: s.title.slice(0, 80) })),
      };
  }
  for (const t of a.tables)
    for (const r of t.rows) if (r.slug && !items.some((i) => i.slug === r.slug)) items.push({ slug: r.slug, title: r.cells[0] ?? r.slug });
  if (!items.length) for (const s of a.sources) if (!items.some((i) => i.slug === s.slug)) items.push({ slug: s.slug, title: s.title });
  return {
    title: a.title.slice(0, 120),
    summary: a.summary.slice(0, 600),
    intent: a.intent,
    items: items.slice(0, 8).map((i) => ({ slug: i.slug, title: i.title.slice(0, 80) })),
    refs: a.sources.slice(0, 4).map(({ href: _h, ...r }) => r),
  };
}
