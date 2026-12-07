import { createHmac } from 'node:crypto';

/**
 * Attestations HMAC-SHA256 des opérations sensibles. Le site signe avec `PRIVACY_ATTEST_KEY` ; la base vérifie avec sa propre copie de
 * la clé, illisible par les rôles applicatifs. Un accès SQL au seul rôle applicatif ne permet donc pas de forger une validation.
 * Les messages sont reconstruits À L'IDENTIQUE côté SQL (`robrun_privacy_approval_guard`, `robrun_privacy_settings_guard`).
 */
const sign = (key: string, message: string) => createHmac('sha256', key).update(message, 'utf8').digest('hex');

export function attestApproval(key: string, requestId: string, approverDiscordId: string, justification: string | null): string {
  return sign(key, `approve\n${requestId}\n${approverDiscordId}\n${justification ?? ''}`);
}

/** Message canonique d'une proposition : `clé=valeur` triées par code de caractère, séparées par `;`. */
export function canonicalChange(change: object): string {
  return Object.entries(change as Record<string, unknown>)
    .filter(([, v]) => v !== null && v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${String(v)}`)
    .join(';');
}

export function attestSettingsConfirmation(key: string, proposedBy: string, confirmedBy: string, change: object): string {
  return sign(key, `settings\n${proposedBy}\n${confirmedBy}\n${canonicalChange(change)}`);
}
