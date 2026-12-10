export const EVENT_TITLE_MAX = 120;
export const EVENT_DESCRIPTION_MAX = 4000;
export const EVENT_OBJECTIVE_MAX = 400;
export const EVENT_CAPACITY_MAX = 500;
export const EVENT_DURATION_MIN = 5;
export const EVENT_DURATION_MAX = 1440;

/** Délais de rappel proposés (minutes avant le début). Fixés en base (CHECK) : on ne peut pas en inventer d'autres. */
export const REMINDER_OFFSETS = [1440, 180, 60, 15, 5, 0] as const;
export type ReminderOffset = (typeof REMINDER_OFFSETS)[number];
export const REMINDER_LABELS: Record<ReminderOffset, string> = {
  1440: '24 heures avant',
  180: '3 heures avant',
  60: '1 heure avant',
  15: '15 minutes avant',
  5: '5 minutes avant',
  0: 'Au moment du départ',
};
export const DEFAULT_REMINDER_OFFSETS: readonly ReminderOffset[] = [1440, 60];

export const RESPONSES = ['PRESENT', 'ABSENT', 'MAYBE'] as const;
export type EventResponseValue = (typeof RESPONSES)[number];
export const RESPONSE_LABELS: Record<EventResponseValue, string> = {
  PRESENT: 'Présent',
  ABSENT: 'Absent',
  MAYBE: 'Incertain',
};
export const ATTENDANCE_LABELS = { ATTENDED: 'Était présent', NO_SHOW: 'Absent sans prévenir' } as const;

/** Rappel envoyé au plus tard 30 minutes après l'heure prévue ; passé ce délai il est abandonné (il serait trompeur). */
export const REMINDER_GRACE_MS = 30 * 60_000;
