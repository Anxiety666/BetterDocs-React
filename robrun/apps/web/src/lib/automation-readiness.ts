/** État de préparation d'une automatisation (phase 12.8) : calcul pur, sans effet, partagé par la carte et les tests. */
export type Readiness = 'active' | 'ready' | 'incomplete' | 'paused' | 'error';

export interface ReadinessInput {
  enabled: boolean;
  channelId: string | null;
  /** Le salon choisi existe encore et le bot peut y publier (null = inconnu). */
  channelUsable: boolean | null;
  rolesRequired: boolean;
  roleCount: number;
  lastError: { label: string } | null;
  hasRun: boolean;
  customized: boolean;
}

export interface ReadinessView {
  state: Readiness;
  label: string;
  /** Ce qu'il reste à faire, en une phrase (vide si rien). */
  hint: string;
  tone: 'ok' | 'warn' | 'bad' | 'dim';
}

export function readinessOf(i: ReadinessInput): ReadinessView {
  if (i.lastError)
    return { state: 'error', label: 'En erreur', hint: `${i.lastError.label} : ouvrez le diagnostic pour corriger.`, tone: 'bad' };
  const missing: string[] = [];
  if (!i.channelId) missing.push('choisir un salon');
  else if (i.channelUsable === false)
    missing.push('choisir un salon où le bot peut publier (le salon actuel est introuvable ou fermé au bot)');
  if (i.rolesRequired && i.roleCount === 0) missing.push('choisir au moins un rôle destinataire');
  if (missing.length > 0) {
    return { state: 'incomplete', label: 'Configuration incomplète', hint: `À faire : ${missing.join(' ; ')}.`, tone: 'warn' };
  }
  if (i.enabled) return { state: 'active', label: 'Active et opérationnelle', hint: '', tone: 'ok' };
  if (i.hasRun || i.customized) {
    return {
      state: 'paused',
      label: 'Désactivée volontairement',
      hint: 'La configuration est conservée : réactivez-la quand vous voulez.',
      tone: 'dim',
    };
  }
  return {
    state: 'ready',
    label: 'Prête à fonctionner',
    hint: 'Testez l’aperçu puis activez-la : rien n’est envoyé tant que vous ne l’activez pas.',
    tone: 'ok',
  };
}
