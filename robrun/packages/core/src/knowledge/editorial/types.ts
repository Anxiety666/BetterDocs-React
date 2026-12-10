import type { Difficulty, KnowledgeKind, Reliability } from '../constants';
import type { SourceRef } from './sources';

/** Fiche rédigée en français (rédaction originale, jamais une copie) : convertie en `EntryInput` par `editorialEntries()`. */
export interface Ed {
  slug: string;
  kind: Extract<KnowledgeKind, 'GUIDE' | 'TIP' | 'MECHANIC' | 'GLOSSARY' | 'LOCATION'>;
  category: string;
  /** Titre anglais de référence (celui du jeu ou de la source) ; sert à la recherche bilingue. */
  nameEn: string;
  nameFr: string;
  summary: string;
  body?: string;
  difficulty?: Difficulty;
  reliability: Reliability;
  /** Version ou date des données : « build 4055 (27/11/2026) », « annonce du 10/12/2026 »… */
  gameVersion: string;
  /** Renseigné quand une source plus récente contredit ou a modifié la donnée. */
  outdatedNote?: string;
  synonyms?: string[];
  tags?: string[];
  src: SourceRef[];
  /** Autres fiches liées (slugs) : celles qui n'existent pas sont ignorées à l'import. */
  rel?: string[];
  /** Données structurées facultatives (listes de chiffres, étapes…). */
  data?: Record<string, unknown>;
}
