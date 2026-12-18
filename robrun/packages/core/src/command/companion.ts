import type { PrismaClient } from '@robrun/db';
import { formatParis } from '../events/time';
import { getClanOverview } from '../progression/service';
import { rangeFor } from './calendar';
import { calendarItems, wipePrep } from './overview';
import { teamAvailability, listMissions, type Who } from './people';
import { MISSION_STATUS_LABEL } from './people-constants';
import type { PlanViewer } from './plan';
import { myPreparation } from './prep';
import { READINESS_LABEL, WEEKDAY_LABEL, formatMinute } from './templates';

/**
 * Compagnon du QG (phase 13.4) : réponses DÉTERMINISTES aux questions sur le clan et sur soi (« Qu'est-ce qu'on fait ce soir ? »,
 * « Est-ce que je suis prêt ? »…). Aucun modèle de langage, aucun appel externe : la question est classée par mots-clés tolérants aux
 * fautes de frappe, puis la réponse est composée par les services existants (préparation, calendrier, disponibilités, missions,
 * Wipe, objectifs). Rien n'est inventé : une donnée absente est dite absente. Les droits du demandeur sont recalculés par l'appelant
 * (`PlanViewer`) ; aucune donnée financière n'est lue ici. Séparé du moteur documentaire public (qui ne voit jamais de donnée de clan).
 */
export const CLAN_INTENTS = ['TONIGHT', 'NEXT_OP', 'READY', 'MISSING', 'AVAILABLE', 'MISSIONS', 'WIPE_PREP', 'CLAN_GOALS'] as const;
export type ClanIntent = (typeof CLAN_INTENTS)[number];

export const CLAN_INTENT_EXAMPLES: Record<ClanIntent, string> = {
  TONIGHT: 'Qu’est-ce qu’on fait ce soir ?',
  NEXT_OP: 'Quand est ma prochaine opération ?',
  READY: 'Est-ce que je suis prêt ?',
  MISSING: 'Qu’est-ce qu’il me manque ?',
  AVAILABLE: 'Qui est disponible demain ?',
  MISSIONS: 'Quelles missions dois-je terminer ?',
  WIPE_PREP: 'Comment préparer notre prochain Wipe ?',
  CLAN_GOALS: 'Quels sont les objectifs du clan cette semaine ?',
};

// ------------------------------------------------------------------------------------------------ classification (pure)
/** Minuscules, sans accents, ponctuation → espaces ; « qu'est-ce » devient « qu est ce ». */
export function foldClan(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function distance(a: string, b: string): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 2) return 3;
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]!;
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j]!;
      prev[j] = Math.min(prev[j]! + 1, prev[j - 1]! + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length]!;
}

/** Un mot de la question ressemble au mot-clé : exact, début de mot (≥ 4 lettres) ou 1-2 fautes selon la longueur. */
function near(token: string, key: string): boolean {
  if (token === key) return true;
  if (key.length >= 5 && token.length >= 4 && key.startsWith(token)) return true;
  if (!key.startsWith(token.charAt(0))) return false; // une faute de frappe garde la première lettre (« banque » n'est pas « manque »)
  const tol = key.length >= 8 ? 2 : key.length >= 6 ? 2 : key.length >= 5 ? 1 : 0;
  return tol > 0 && distance(token, key) <= tol;
}
const hasAny = (tokens: readonly string[], keys: readonly string[]): boolean => tokens.some((t) => keys.some((k) => near(t, k)));

const ACTION_VERBS = new Set([
  'supprime',
  'supprimer',
  'annule',
  'annuler',
  'inscris',
  'inscrire',
  'desinscris',
  'cree',
  'creer',
  'ajoute',
  'ajouter',
  'modifie',
  'modifier',
  'change',
  'efface',
  'envoie',
  'envoyer',
  'publie',
  'publier',
  'ignore',
]);

export interface Classified {
  intent: ClanIntent | null;
  /** Plusieurs lectures aussi plausibles : on demande une précision plutôt que de deviner. */
  ambiguous: ClanIntent[];
}

export function classifyClanQuestion(question: string): Classified {
  const f = foldClan(question);
  const tokens = f.split(' ').filter(Boolean);
  if (tokens.length === 0) return { intent: null, ambiguous: [] };
  const has = (...k: string[]) => hasAny(tokens, k);
  // Le compagnon ne fait que répondre : jamais d'action (supprimer, inscrire…), jamais de question sur le jeu lui-même ou sur l'argent.
  if (ACTION_VERBS.has(tokens[0]!)) return { intent: null, ambiguous: [] };
  if (/\b(dans le jeu|du jeu|officiel|officielle|existent|existe)\b/.test(f)) return { intent: null, ambiguous: [] };
  if (has('banque', 'solde', 'contribue', 'contribution', 'contributions', 'argent', 'tresorerie')) return { intent: null, ambiguous: [] };
  const score: Partial<Record<ClanIntent, number>> = {};
  const add = (i: ClanIntent, n: number) => (score[i] = (score[i] ?? 0) + n);

  if (/\b(ce soir|se soir|cette soiree|ce jour|tonight)\b/.test(f) || has('aujourd', 'ajd', 'aujourdhui')) {
    if (has('fait', 'faire', 'prevu', 'programme', 'operation', 'raid', 'sortie', 'planning', 'agenda')) add('TONIGHT', 3);
    else add('TONIGHT', 1);
  }
  if (
    has('prochain', 'prochaine', 'prochaines', 'next', 'quand') &&
    has('operation', 'operations', 'op', 'ops', 'sortie', 'raid', 'braquage', 'convoi')
  )
    add('NEXT_OP', 3);
  if (has('pret', 'prete', 'prets', 'pretes', 'ready')) add('READY', 3);
  if (has('manque', 'manquer', 'manquant', 'manquants', 'manquent', 'apporter', 'ramener', 'equiper')) add('MISSING', 3);
  if (has('equipement', 'materiel', 'matos', 'stuff', 'loadout') && has('faut', 'besoin', 'manque')) add('MISSING', 2);
  if (has('dispo', 'disponible', 'disponibles', 'libre', 'libres', 'dispos') && has('qui', 'combien', 'quels', 'membres'))
    add('AVAILABLE', 3);
  if (
    has('qui') &&
    has('peut', 'pourra', 'sera', 'viens', 'vient', 'jouer', 'venir', 'participer') &&
    requestedDay(question, new Date(0)) !== null
  )
    add('AVAILABLE', 3);
  if (has('mission', 'missions', 'tache', 'taches', 'todo'))
    add('MISSIONS', has('terminer', 'finir', 'faire', 'dois', 'reste', 'restent', 'mes', 'ma') ? 3 : 2);
  if (has('wipe', 'wip')) {
    if (has('prepar', 'preparer', 'preparation', 'organiser', 'notre', 'prochain', 'prochaine', 'faut', 'checklist')) add('WIPE_PREP', 4);
    else add('WIPE_PREP', 1);
  }
  if (
    has('objectif', 'objectifs', 'goal', 'goals') &&
    has('clan', 'semaine', 'collectif', 'collectifs', 'equipe', 'nous', 'notre', 'communaute')
  )
    add('CLAN_GOALS', 3);

  const ranked = (Object.entries(score) as [ClanIntent, number][]).sort((a, b) => b[1] - a[1]);
  const best = ranked[0];
  if (!best || best[1] < 2) return { intent: null, ambiguous: [] };
  const second = ranked[1];
  if (second && second[1] >= 2 && best[1] - second[1] < 1) return { intent: null, ambiguous: [best[0], second[0]] };
  return { intent: best[0], ambiguous: [] };
}

/** Jour demandé (0 = aujourd'hui) pour « qui est disponible … ? » ; `null` si la question n'en précise aucun. 1 = lundi … 7 = dimanche. */
export function requestedDay(question: string, now: Date): { offset: number; label: string; weekday: number } | null {
  const f = foldClan(question);
  const tokens = f.split(' ');
  const weekdayOf = (offset: number): number => {
    const key = rangeFor('day', new Date(now.getTime() + offset * 86_400_000 + 7_200_000)).days[0]!;
    return ((new Date(`${key}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;
  };
  if (/\bapres demain\b/.test(f)) return { offset: 2, label: 'après-demain', weekday: weekdayOf(2) };
  if (hasAny(tokens, ['demain'])) return { offset: 1, label: 'demain', weekday: weekdayOf(1) };
  if (/\bce soir\b/.test(f) || hasAny(tokens, ['aujourd', 'ajd'])) return { offset: 0, label: 'aujourd’hui', weekday: weekdayOf(0) };
  const names = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
  for (const [i, name] of names.entries()) {
    if (tokens.some((t) => near(t, name))) {
      const offset = (i + 1 - weekdayOf(0) + 7) % 7 || 7;
      return { offset, label: name, weekday: i + 1 };
    }
  }
  return null;
}

// ------------------------------------------------------------------------------------------------ réponses
export interface CompanionAnswer {
  status: 'ANSWER';
  intent: ClanIntent;
  title: string;
  summary: string;
  lines: string[];
  links: { label: string; href: string }[];
  /** Lecture retenue de la question, affichée au membre. */
  interpretedAs: string;
}
export type CompanionResult =
  | CompanionAnswer
  | { status: 'CLARIFY'; question: string; choices: string[] }
  | { status: 'DENIED'; intent: ClanIntent; message: string }
  | { status: 'NONE' };

const link = (label: string, href: string) => ({ label, href });
const answer = (
  intent: ClanIntent,
  title: string,
  summary: string,
  lines: string[],
  links: { label: string; href: string }[],
): CompanionAnswer => ({
  status: 'ANSWER',
  intent,
  title,
  summary,
  lines: lines.slice(0, 12),
  links,
  interpretedAs: CLAN_INTENT_EXAMPLES[intent],
});

export async function askClan(
  prisma: PrismaClient,
  viewer: PlanViewer & { username: string },
  question: string,
  now: Date,
): Promise<CompanionResult> {
  if (!viewer.permissions.has('events.view')) return { status: 'NONE' };
  const c = classifyClanQuestion(question);
  if (c.ambiguous.length)
    return {
      status: 'CLARIFY',
      question: 'Je peux répondre à plusieurs questions proches. Laquelle voulez-vous ?',
      choices: c.ambiguous.map((i) => CLAN_INTENT_EXAMPLES[i]),
    };
  if (!c.intent) return { status: 'NONE' };
  const who: Who = { userId: viewer.userId, discordId: viewer.discordId, username: viewer.username, permissions: viewer.permissions };

  switch (c.intent) {
    case 'TONIGHT': {
      const r = rangeFor('day', now);
      const items = (await calendarItems(prisma, viewer, r.from, r.to)).filter((i) => !i.cancelled && i.endsAt > now);
      if (items.length === 0) {
        const prep = await myPreparation(prisma, viewer, now);
        return answer(
          'TONIGHT',
          'Rien de prévu aujourd’hui',
          'Aucune opération n’est inscrite au calendrier pour le reste de la journée.',
          prep?.next ? [`Prochaine opération : ${prep.next.title}, ${formatParis(prep.next.startsAt)}.`] : [],
          [link('Ouvrir le calendrier', '/commandement?vue=calendrier')],
        );
      }
      return answer(
        'TONIGHT',
        items.length === 1 ? 'Une opération aujourd’hui' : `${items.length} opérations aujourd’hui`,
        'Voici ce qui est au programme, d’après le calendrier du clan.',
        items.map(
          (i) =>
            `${formatParis(i.startsAt)} · ${i.title} (${i.kindLabel}) — ${i.present} présent${i.present > 1 ? 's' : ''}${i.capacity ? ` sur ${i.capacity}` : ''}${i.myResponse ? `, votre réponse : ${i.myResponse}` : ', vous n’avez pas encore répondu'}${i.myConflicts.length ? ' — attention : chevauchement avec une autre de vos opérations' : ''}`,
        ),
        [
          link('Voir le calendrier', '/commandement?vue=calendrier'),
          ...items.slice(0, 2).map((i) => link(i.title, `/commandement/operations/${i.id}`)),
        ],
      );
    }
    case 'NEXT_OP': {
      const prep = await myPreparation(prisma, viewer, now);
      const n = prep?.next;
      if (!n)
        return answer(
          'NEXT_OP',
          'Aucune opération à venir',
          'Aucune opération ouverte n’est planifiée pour le moment.',
          [],
          [link('Ouvrir le calendrier', '/commandement?vue=calendrier')],
        );
      return answer(
        'NEXT_OP',
        n.title,
        `${formatParis(n.startsAt)}${n.leaderName ? ` · chef d’opération : ${n.leaderName}` : ''}.`,
        [
          n.registered ? `Vous êtes inscrit${n.mySlot === 'SUBSTITUTE' ? ' comme remplaçant' : ''}.` : 'Vous n’êtes pas encore inscrit.',
          ...(n.mainObjective ? [`Objectif principal : ${n.mainObjective}`] : []),
          ...(n.lifecycleLabel ? [`État : ${n.lifecycleLabel}`] : []),
        ],
        [link('Ouvrir l’opération', `/commandement/operations/${n.eventId}`), link('Ma préparation', '/commandement?vue=preparation')],
      );
    }
    case 'READY':
    case 'MISSING': {
      const prep = await myPreparation(prisma, viewer, now);
      const n = prep?.next;
      if (!n)
        return answer(
          c.intent,
          'Pas d’opération à préparer',
          'Aucune opération ouverte ne vous attend pour l’instant.',
          [],
          [link('Ouvrir le calendrier', '/commandement?vue=calendrier')],
        );
      const missing = n.needs.filter((x) => x.missing > 0);
      const undone = n.personalChecklist.filter((x) => !x.done);
      if (c.intent === 'MISSING')
        return answer(
          'MISSING',
          missing.length || undone.length ? 'Ce qu’il vous reste à préparer' : 'Il ne vous manque rien',
          missing.length || undone.length
            ? `Pour « ${n.title} », d’après ce que vous avez déclaré (le contenu réel du jeu n’est jamais consulté : gardez votre équipement déclaré à jour).`
            : `Pour « ${n.title} », tout ce qui est demandé est déclaré et vos cases personnelles sont cochées.`,
          [
            ...missing.map((x) => `Équipement : ${x.label} — il en manque ${x.missing}${x.alternative ? ` (ou ${x.alternative})` : ''}`),
            ...undone.map((x) => `À faire : ${x.label}`),
          ],
          [link('Ma préparation', '/commandement?vue=preparation')],
        );
      return answer(
        'READY',
        n.readiness.score === null ? 'Préparation non évaluable' : `Préparation : ${n.readiness.score} %`,
        n.readiness.score === null
          ? `« ${n.title} » n’a ni liste personnelle ni équipement demandé : rien à mesurer.`
          : `${READINESS_LABEL[n.readiness.state]} pour « ${n.title} » (${formatParis(n.startsAt)}).`,
        [
          ...(n.readiness.score !== null && n.readiness.score < 100
            ? [`${missing.length} équipement(s) manquant(s), ${undone.length} case(s) personnelle(s) à cocher.`]
            : []),
          n.registered ? 'Vous êtes inscrit.' : 'Vous n’êtes pas encore inscrit à cette opération.',
        ],
        [link('Ma préparation', '/commandement?vue=preparation')],
      );
    }
    case 'AVAILABLE': {
      const day = requestedDay(question, now);
      if (!day)
        return {
          status: 'CLARIFY',
          question: 'Pour quel jour ?',
          choices: ['Qui est disponible ce soir ?', 'Qui est disponible demain ?', 'Qui est disponible samedi ?'],
        };
      const res = await teamAvailability(prisma, who);
      if (!res.ok)
        return {
          status: 'DENIED',
          intent: 'AVAILABLE',
          message: 'Les disponibilités de l’équipe sont réservées aux responsables d’opération.',
        };
      const slots = res.data.best.filter((b) => b.weekday === day.weekday);
      return answer(
        'AVAILABLE',
        `Disponibilités déclarées : ${WEEKDAY_LABEL[day.weekday] ?? day.label}`,
        slots.length
          ? `Créneaux où le plus de membres se sont déclarés libres (${day.label}). Ce sont des créneaux déclarés par les membres, jamais déduits de leur statut Discord.`
          : `Aucun créneau commun marquant n’est déclaré pour ${day.label} (${res.data.declaredCount} membre(s) ont déclaré des disponibilités au total).`,
        slots.map(
          (s) =>
            `${formatMinute(s.startMinute)}–${formatMinute(s.endMinute)} : ${s.count} membre${s.count > 1 ? 's' : ''}${s.names.length ? ` (${s.names.join(', ')}${s.names.length < s.count ? ' et d’autres qui ne souhaitent pas être listés' : ''})` : ' (noms non communiqués)'}`,
        ),
        [link('Disponibilités de l’équipe', '/commandement?vue=disponibilites')],
      );
    }
    case 'MISSIONS': {
      const list = (await listMissions(prisma, who, now, 'mine')).filter((m) => m.status !== 'DONE');
      return answer(
        'MISSIONS',
        list.length ? `${list.length} mission${list.length > 1 ? 's' : ''} à terminer` : 'Aucune mission en cours',
        list.length ? 'Vos missions ouvertes, les plus urgentes d’abord.' : 'Aucune mission ne vous est confiée pour le moment.',
        [...list]
          .sort((a, b) => Number(b.overdue) - Number(a.overdue) || (a.dueAt?.getTime() ?? Infinity) - (b.dueAt?.getTime() ?? Infinity))
          .map(
            (m) =>
              `${m.title} : ${MISSION_STATUS_LABEL[m.status]}${m.dueAt ? `, pour le ${formatParis(m.dueAt)}` : ''}${m.overdue ? ' (en retard)' : ''}`,
          ),
        [link('Tableau des missions', '/commandement?vue=missions')],
      );
    }
    case 'WIPE_PREP': {
      const w = await wipePrep(prisma, viewer, now);
      const next = w.next;
      const links = [link('Centre de préparation du Wipe', '/commandement?vue=wipe'), link('Guides de l’Académie', '/academie')];
      if (!next)
        return answer(
          'WIPE_PREP',
          'Aucun départ collectif planifié',
          'Aucun départ de Wipe n’est planifié : je n’invente pas de date. Un responsable peut en planifier un depuis l’administration.',
          [],
          links,
        );
      const team = next.plan?.checklist.filter((x) => x.scope === 'TEAM') ?? [];
      const done = team.filter((x) => x.done).length;
      return answer(
        'WIPE_PREP',
        'Préparer le prochain Wipe',
        `Départ prévu ${formatParis(next.startsAt)} : serveur ${next.serverName ?? 'à déterminer'}.`,
        [
          `${next.counts.present} présent(s), ${next.counts.maybe} incertain(s).`,
          team.length
            ? `Liste commune : ${done} / ${team.length} éléments faits.`
            : 'Aucune liste commune n’est encore définie : ajoutez-en depuis le centre du Wipe.',
          'Rien n’est lancé automatiquement : ni Wipe financier, ni remise à zéro.',
        ],
        links,
      );
    }
    case 'CLAN_GOALS': {
      const o = await getClanOverview(prisma, { canFinance: viewer.permissions.has('contributions.view'), readOnly: true }, now);
      const active = o.goals.filter((g) => g.state === 'ACTIVE');
      return answer(
        'CLAN_GOALS',
        active.length ? `${active.length} objectif${active.length > 1 ? 's' : ''} du clan en cours` : 'Aucun objectif collectif actif',
        active.length
          ? 'Progression actuelle des objectifs collectifs (nombres d’activité, jamais de montants).'
          : 'Aucun objectif collectif n’est actif (ou la progression n’est pas activée).',
        active.map((g) => `${g.title} : ${g.value} / ${g.target}${g.endsAt ? `, jusqu’au ${formatParis(g.endsAt)}` : ''}`),
        [link('Objectifs du clan', '/progression?vue=clan')],
      );
    }
  }
}
