/** Constantes des missions (données pures, importables par le navigateur). */
export const MISSION_STATUSES = ['TODO', 'ASSIGNED', 'IN_PROGRESS', 'BLOCKED', 'DONE'] as const;
export type MissionStatus = (typeof MISSION_STATUSES)[number];
export const MISSION_STATUS_LABEL: Record<MissionStatus, string> = {
  TODO: 'À faire',
  ASSIGNED: 'Assignée',
  IN_PROGRESS: 'En cours',
  BLOCKED: 'Bloquée',
  DONE: 'Terminée',
};
export const MISSION_PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'URGENT'] as const;
export const MISSION_PRIORITY_LABEL: Record<(typeof MISSION_PRIORITIES)[number], string> = {
  LOW: 'Basse',
  NORMAL: 'Normale',
  HIGH: 'Haute',
  URGENT: 'Urgente',
};
