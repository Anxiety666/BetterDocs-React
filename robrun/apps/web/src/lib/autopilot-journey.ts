/**
 * Parcours guidé SMART AUTOPILOT : huit étapes, état calculé à partir de ce que le site sait déjà (aucune écriture ici).
 * Fonction pure : testée sans navigateur.
 */
export type JourneyStatus = 'done' | 'current' | 'todo' | 'warn';

export interface JourneyInput {
  botConnected: boolean;
  /** Nombre de constats ouverts de gravité > information. */
  openIssues: number;
  /** Une analyse est en mémoire (plan affiché). */
  analysed: boolean;
  /** Une analyse a déjà eu lieu (date connue), même rechargée plus tard. */
  everAnalysed: boolean;
  automationsInPlan: number;
  /** Le plan affiché a été relu et validé par l'administrateur (case cochée). */
  planValidated: boolean;
  /** Une installation a déjà été appliquée. */
  installed: boolean;
  suspended: boolean;
  watchEnabled: boolean;
  /** Un contrôle de fonctionnement a eu lieu depuis la dernière installation. */
  verified: boolean;
}

export interface JourneyStep {
  n: number;
  id: 'diagnostic' | 'analyse' | 'recommandations' | 'previsualisation' | 'validation' | 'installation' | 'verification' | 'surveillance';
  title: string;
  status: JourneyStatus;
  hint: string;
}

export function journeySteps(i: JourneyInput): JourneyStep[] {
  const steps: Omit<JourneyStep, 'status'>[] & { done: boolean; warn?: boolean }[] = [];
  const add = (n: number, id: JourneyStep['id'], title: string, done: boolean, hint: string, warn = false): void => {
    (steps as { n: number; id: JourneyStep['id']; title: string; hint: string; done: boolean; warn: boolean }[]).push({
      n,
      id,
      title,
      hint,
      done,
      warn,
    });
  };
  add(
    1,
    'diagnostic',
    'Diagnostic',
    i.botConnected,
    i.botConnected
      ? 'Le bot El Zobbot est connecté.'
      : 'Le bot ne répond pas : lancez-le (demarrer.cmd) puis rechargez cette page. L’analyse reste possible.',
    !i.botConnected,
  );
  add(
    2,
    'analyse',
    'Analyse du serveur',
    i.analysed || i.installed,
    i.analysed || i.installed
      ? 'Votre serveur a été analysé (lecture seule, rien n’a été modifié).'
      : i.everAnalysed
        ? 'Une analyse précédente existe : relancez-la pour afficher le plan à jour (lecture seule).'
        : 'Cliquez sur « Analyser » : rien n’est écrit sur Discord.',
  );
  add(
    3,
    'recommandations',
    'Recommandations',
    i.analysed || i.installed,
    i.analysed
      ? `${i.automationsInPlan} automatisations évaluées pour votre serveur.`
      : 'Apparaissent après l’analyse (catalogue de 39 automatisations).',
  );
  add(
    4,
    'previsualisation',
    'Aperçu des salons et publications',
    i.analysed || i.installed,
    i.analysed ? 'Salons créés ou réutilisés, publications attendues : relisez le plan ci-dessous.' : 'Disponible après l’analyse.',
  );
  add(
    5,
    'validation',
    'Validation du plan',
    i.planValidated || i.installed,
    i.planValidated ? 'Plan validé par vous.' : 'Cochez « J’ai relu le plan » une fois l’aperçu vérifié.',
  );
  add(
    6,
    'installation',
    'Installation',
    i.installed,
    i.installed
      ? 'Installation appliquée (une sauvegarde de l’ancienne configuration a été conservée).'
      : 'Crée les salons manquants et active les automatisations choisies.',
  );
  add(
    7,
    'verification',
    'Vérification du fonctionnement',
    i.installed && i.verified && i.openIssues === 0,
    !i.installed
      ? 'Possible après l’installation.'
      : i.openIssues > 0
        ? `${i.openIssues} point(s) à traiter dans « Constats ».`
        : i.verified
          ? 'Tout fonctionne comme prévu.'
          : 'Lancez un contrôle : salons présents, droits du bot, automatisations liées.',
    i.installed && i.openIssues > 0,
  );
  add(
    8,
    'surveillance',
    'Surveillance permanente',
    i.watchEnabled && !i.suspended,
    i.suspended
      ? 'Les automatisations sont suspendues.'
      : i.watchEnabled
        ? 'Le bot surveille votre configuration en continu.'
        : 'Activez la surveillance : le bot contrôle régulièrement et signale les écarts.',
  );

  let currentSet = false;
  return (steps as { n: number; id: JourneyStep['id']; title: string; hint: string; done: boolean; warn: boolean }[]).map((s) => {
    let status: JourneyStatus;
    if (s.done) status = 'done';
    else if (s.warn && s.n === 1) status = 'warn';
    else if (!currentSet) {
      status = 'current';
      currentSet = true;
    } else status = 'todo';
    return { n: s.n, id: s.id, title: s.title, status, hint: s.hint };
  });
}

export interface Glance {
  /** Ce que l'autopilote sait faire (toujours le même texte, jamais une promesse sur un résultat). */
  can: string;
  /** Ce qu'il recommande maintenant (une phrase) ou `null` quand rien n'est à recommander. */
  recommends: string | null;
  /** Étapes déjà terminées, par titre. */
  done: string[];
  /** Ce qui attend l'accord de l'administrateur avant toute écriture sur Discord, ou `null`. */
  needsApproval: string | null;
  /** Ce qui ne fonctionne pas, une phrase par problème. */
  broken: string[];
  /** Prochaine action à faire, ou `null` quand tout est en place. */
  next: { title: string; hint: string } | null;
}

/**
 * « En clair » : le même état que le parcours, regroupé en six rubriques compréhensibles sans vocabulaire technique.
 * Pure et déduite de `journeySteps` : aucune écriture, aucune donnée supplémentaire.
 */
export function glance(i: JourneyInput): Glance {
  const steps = journeySteps(i);
  const current = steps.find((s) => s.status === 'current') ?? null;
  const broken = steps.filter((s) => s.status === 'warn').map((s) => s.hint);
  if (i.installed && i.openIssues > 0) broken.push(`${i.openIssues} point(s) à traiter dans « Constats ».`);
  const awaiting = current && (current.id === 'validation' || current.id === 'installation');
  return {
    can: 'Analyser votre serveur sans rien modifier, créer les salons manquants, relier et activer des messages automatiques, puis surveiller. Jamais de suppression ni de modification d’un salon existant.',
    recommends: i.analysed
      ? `${i.automationsInPlan} messages automatiques adaptés à votre serveur : relisez le plan avant d’installer.`
      : null,
    done: steps.filter((s) => s.status === 'done').map((s) => s.title),
    needsApproval: awaiting
      ? current.id === 'validation'
        ? 'Rien n’est écrit sur Discord tant que vous n’avez pas relu et validé le plan.'
        : 'Prêt à installer : cela crée des salons et active des messages sur Discord, seulement si vous le demandez.'
      : null,
    broken,
    next: current ? { title: current.title, hint: current.hint } : null,
  };
}
