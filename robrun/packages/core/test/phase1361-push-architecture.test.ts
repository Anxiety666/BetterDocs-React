import { describe, expect, it } from 'vitest';
import { PUSH_DELIVERY_HOSTS, genericPushPayload, isAcceptablePushEndpoint, isWebPushEnabled } from '../src';

describe('architecture Web Push (13.6.1) : désactivée par défaut', () => {
  it('seule la valeur exacte « on » active', () => {
    expect(isWebPushEnabled({})).toBe(false);
    for (const v of ['', 'true', '1', 'ON', 'yes', ' on']) expect(isWebPushEnabled({ WEB_PUSH: v })).toBe(false);
    expect(isWebPushEnabled({ WEB_PUSH: 'on' })).toBe(true);
  });
  it('n’accepte que https vers un service de remise reconnu', () => {
    expect(isAcceptablePushEndpoint('https://fcm.googleapis.com/fcm/send/abc')).toBe(true);
    expect(isAcceptablePushEndpoint('https://web.push.apple.com/Qabc')).toBe(true);
    expect(isAcceptablePushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/x')).toBe(true);
    for (const bad of [
      'http://fcm.googleapis.com/x',
      'https://evil.example/fcm.googleapis.com',
      'https://fcm.googleapis.com.evil.example/x',
      'https://u:p@fcm.googleapis.com/x',
      'https://fcm.googleapis.com:8443/x',
      'https://fcm.googleapis.com/x#frag',
      'https://127.0.0.1/x',
      'not a url',
      `https://fcm.googleapis.com/${'a'.repeat(700)}`,
    ])
      expect(isAcceptablePushEndpoint(bad), bad).toBe(false);
    expect(PUSH_DELIVERY_HOSTS).toHaveLength(3);
  });
  it('la charge utile est générique : aucun chiffre, nom, montant ni identifiant', () => {
    for (const k of ['operation_soon', 'departure_soon', 'reminder'] as const) {
      const p = genericPushPayload(k);
      expect(`${p.title} ${p.body}`).not.toMatch(/\d|\$|<@|@/u);
      expect(p.path).toBe('/en-partie');
    }
  });
});
