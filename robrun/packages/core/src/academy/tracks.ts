import type { TrackDef } from './types';

export const TRACKS: TrackDef[] = [
  {
    id: 'recrue',
    level: 'DEBUTANT',
    title: 'Recrue',
    promise: 'Les fondamentaux : rôles, pertes, premier argent, argent propre.',
    audience: 'Vous découvrez ROB RUN ou vous reprenez après un Wipe.',
  },
  {
    id: 'combattant',
    level: 'INTERMEDIAIRE',
    title: 'Combattant',
    promise: 'Braquer proprement, se battre à armes égales et sortir vivant.',
    audience: 'Vous maîtrisez les bases et voulez des braquages plus sûrs.',
  },
  {
    id: 'veteran',
    level: 'INTERMEDIAIRE',
    title: 'Vétéran',
    promise: 'Cargaison, clés, base et cycle de sept jours.',
    audience: 'Vous avez un terrain et voulez un revenu régulier.',
  },
  {
    id: 'expert',
    level: 'EXPERT',
    title: 'Expert',
    promise: 'Production, grands braquages et défense de base.',
    audience: 'Vous cherchez les chaînes les plus rentables et les plus risquées.',
  },
  {
    id: 'commandement',
    level: 'EXPERT',
    title: 'Commandement',
    promise: 'Clans, districts, départ collectif et gestion du cycle.',
    audience: 'Vous organisez d’autres joueurs.',
  },
];
