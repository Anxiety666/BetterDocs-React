import { formatAmount, CURRENCY_NAME } from '@/lib/money';
import { Icon } from './icons';

/** Montant avec le symbole de la monnaie virtuelle du jeu (pièce). Le symbole est décoratif ; le texte lu est « 1 250 pièces ». */
export function Amount({
  value,
  className = '',
  strong = false,
}: {
  value: string | null | undefined;
  className?: string;
  strong?: boolean;
}) {
  const f = formatAmount(value);
  if (f === '—') return <span className="text-dim">—</span>;
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap tabular-nums ${strong ? 'font-semibold' : ''} ${className}`}>
      <Icon name="coin" className="size-[1.05em] shrink-0 text-gold" />
      <span>{f}</span>
      <span className="sr-only"> {CURRENCY_NAME}</span>
    </span>
  );
}
