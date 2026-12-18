import { describe, expect, it } from 'vitest';
import { buildIcs, detectConflicts, foldIcsLine, rangeFor, recurrenceDates, shiftAnchor } from '../src/command/calendar';

describe('calendrier du centre de commandement', () => {
  it('la semaine va du lundi au dimanche (Paris)', () => {
    const r = rangeFor('week', new Date('2026-12-18T12:00:00Z')); // vendredi
    expect(r.days[0]).toBe('2026-12-14');
    expect(r.days[6]).toBe('2026-12-20');
    expect(r.days).toHaveLength(7);
  });
  it('le mois est une grille de semaines entières', () => {
    const r = rangeFor('month', new Date('2026-12-18T12:00:00Z'));
    expect(r.days.length % 7).toBe(0);
    expect(r.days[0]).toBe('2026-11-30');
    expect(r.days).toContain('2026-12-31');
  });
  it('la semaine du changement d’heure dure 7 jours civils mais pas 7×24 h', () => {
    const r = rangeFor('week', new Date('2027-03-28T10:00:00Z')); // passage à l'heure d'été
    expect(r.days).toHaveLength(7);
    expect(r.to.getTime() - r.from.getTime()).toBe(7 * 24 * 3600_000 - 3600_000);
  });
  it('la navigation avance d’un mois civil', () => {
    const next = shiftAnchor('month', new Date('2026-01-31T12:00:00Z'), 1);
    expect(next.toISOString().startsWith('2026-02-27') || next.toISOString().startsWith('2026-02-28')).toBe(true);
  });
  it('détecte les chevauchements, pas les plages jointives', () => {
    const t = (h: number) => new Date(Date.UTC(2026, 11, 18, h));
    const c = detectConflicts([
      { id: 'a', startsAt: t(18), endsAt: t(20) },
      { id: 'b', startsAt: t(19), endsAt: t(21) },
      { id: 'c', startsAt: t(21), endsAt: t(22) },
    ]);
    expect(c).toEqual([{ a: 'a', b: 'b' }]);
  });
  it('la récurrence garde l’heure locale à travers le changement d’heure', () => {
    const start = new Date('2027-03-23T19:00:00Z'); // 20:00 Paris (hiver)
    const { dates } = recurrenceDates(start, 'WEEKLY', 2);
    expect(dates[0]!.toISOString()).toBe('2027-03-30T18:00:00.000Z'); // 20:00 Paris (été)
  });
  it('signale une occurrence dans l’heure inexistante au lieu de la décaler', () => {
    const start = new Date('2027-03-21T01:30:00Z'); // 02:30 Paris, mais le 28 n'existe pas
    const r = recurrenceDates(start, 'WEEKLY', 1);
    expect(r.dates).toHaveLength(0);
    expect(r.skipped).toHaveLength(1);
  });
  it('génère un ICS valide, pliage correct', () => {
    const ics = buildIcs(
      [{ id: 'e1', title: 'Braquage; é,à', startsAt: new Date('2026-12-18T19:00:00Z'), endsAt: new Date('2026-12-18T20:00:00Z') }],
      new Date('2026-12-18T00:00:00Z'),
    );
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('SUMMARY:Braquage\\; é\\,à');
    expect(ics).toContain('DTSTART:20261218T190000Z');
    for (const l of ics.split('\r\n')) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75);
    expect(foldIcsLine('é'.repeat(100)).split('\r\n ').join('')).toBe('é'.repeat(100));
  });
  it('ICS : un titre ou une description ne peut pas injecter de propriété (CR, LF, CRLF, séparateurs)', () => {
    const evil = 'Gentil\rATTENDEE:mailto:x@y\nURL:http://evil\r\nEND:VEVENT';
    const ics = buildIcs(
      [{ id: 'e2', title: evil, description: evil, startsAt: new Date('2026-12-18T19:00:00Z'), endsAt: new Date('2026-12-18T20:00:00Z') }],
      new Date('2026-12-18T00:00:00Z'),
    );
    const lines = ics.split('\r\n').filter(Boolean);
    expect(lines.some((l) => l.startsWith('ATTENDEE'))).toBe(false);
    expect(lines.some((l) => l.startsWith('URL:'))).toBe(false);
    expect(lines.filter((l) => l === 'END:VEVENT')).toHaveLength(1);
    expect(ics.match(/\r(?!\n)/)).toBeNull();
  });
});
