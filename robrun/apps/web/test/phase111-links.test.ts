import { describe, expect, it } from 'vitest';
import { DEFAULT_REMINDER_TEXT, renderReminderText, validateReminderText } from '@robrun/core';

/** PHASE 11.1 — un texte personnalisé ne doit contenir aucun lien, même déguisé. */
describe('11.1 — validation des liens du message personnalisé', () => {
  it('le texte par défaut et des textes ordinaires sont acceptés', () => {
    expect(validateReminderText(DEFAULT_REMINDER_TEXT)).toBeNull();
    for (const t of [
      'Bienvenue {pseudo} ! Connecte-toi quand tu peux.',
      'Merci de te connecter avant la prochaine opération. À très vite.',
      "Salut, c'est l'équipe. Prends 2 minutes pour ça.",
      'Réponds-nous ici.Merci.',
      'Contribution de 1.500 pièces à vérifier.',
    ])
      expect(validateReminderText(t), t).toBeNull();
  });

  it.each([
    'https://exemple.test',
    'HTTP://EXEMPLE.TEST',
    'ftp://exemple.test',
    'discord://invite',
    'www.exemple.fr',
    'exemple.com',
    'Va sur discord.gg/abc',
    'discord.gg/abc',
    'discord . gg / abc',
    'discord (dot) gg/abc',
    'discord[.]gg/abc',
    'discord dot gg slash abc',
    'd i s c o r d . g g',
    'discordapp.com/invite/abc',
    'discord.com/invite/abc',
    'dsc.gg/abc',
    'bit.ly/abc',
    't.me/groupe',
    'écris à contact@exemple.fr',
    'exemple。com',
    'ｅｘｅｍｐｌｅ．ｃｏｍ',
    'ex​emple.com',
    'hxxps://exemple.test',
    'mailto:moi@exemple.fr',
    'javascript:alert(1)',
    '192.168.0.1',
    'rejoins /invite/abc',
    'dis*cord*.gg',
    '@everyone',
    '@here',
    '<@123456789012345678>',
    '<#123456789012345678>',
    'texte‮gnirts',
  ])('refuse : %s', (t) => {
    expect(validateReminderText(t), t).not.toBeNull();
  });

  it('un texte enregistré avant le durcissement et devenu invalide est remplacé par le texte par défaut à l’envoi', () => {
    expect(renderReminderText('Passe sur discord.gg/abc {pseudo}', 'Aigle')).toBe(renderReminderText(null, 'Aigle'));
    expect(renderReminderText('Bienvenue {pseudo}', 'Aigle')).toBe('Bienvenue Aigle');
  });
});

describe('revue de sécurité 11.1 : contournements supplémentaires', () => {
  it.each(['visitez café.com', 'пример.com', 'rejoins evil.ai', 'discord.im/x', '{pseudo}.gg/abc', 'voir <id:browse>'])('refuse %s', (t) =>
    expect(validateReminderText(t)).not.toBeNull(),
  );
  it('accepte un texte normal avec {pseudo}', () =>
    expect(validateReminderText('Salut {pseudo}, connecte-toi au site du clan.')).toBeNull());
});
