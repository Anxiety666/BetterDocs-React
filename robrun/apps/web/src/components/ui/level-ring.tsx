import { GameIcon } from './game-icon';
import { GRADE_ICON, LEVEL_RING_ICON, gradeIcon, levelRingIcon } from '@/lib/premium-art';

/**
 * Cadre de niveau : l'anneau (acier, bronze, or ou mythe selon le niveau) entoure le numéro, écrit en code (le centre de l'illustration
 * est vide). Le grade éventuel (cosmétique) s'ajoute à côté. Illustrations ORIGINALES, jamais des images du jeu.
 */
export function LevelRing({ level, size = 56, showGrade = true }: { level: number; size?: number; showGrade?: boolean }) {
  const ring = LEVEL_RING_ICON.includes(levelRingIcon(level) as (typeof LEVEL_RING_ICON)[number])
    ? levelRingIcon(level)
    : LEVEL_RING_ICON[0];
  const grade = showGrade ? gradeIcon(level) : null;
  const gradeKnown = grade !== null && (Object.values(GRADE_ICON) as string[]).includes(grade);
  return (
    <span className="inline-flex items-center gap-1.5 align-middle">
      <span className="relative inline-grid place-items-center" style={{ width: size, height: size }}>
        <GameIcon id={ring} size={size} className="absolute inset-0" />
        <strong className="stat-num relative tabular-nums" style={{ fontSize: Math.round(size * 0.36) }}>
          {level}
        </strong>
      </span>
      {gradeKnown && <GameIcon id={grade} size={Math.round(size * 0.55)} />}
    </span>
  );
}
