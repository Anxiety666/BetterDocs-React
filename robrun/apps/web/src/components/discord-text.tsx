import type { ReactNode } from 'react';

/**
 * Rendu fidèle (et sûr) du Markdown Discord utilisé par nos messages : **gras**, *italique*, `code`, retours à la ligne, puces « • »,
 * mentions de rôle `<@&…>` (affichées comme un badge neutre). Aucun HTML n'est interprété : tout passe par des éléments React.
 */
const TOKEN = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*|_[^_\n]+_|<@&\d+>|<@\d+>)/gu;

function inline(line: string, keyBase: string): ReactNode[] {
  return line.split(TOKEN).map((part, i) => {
    const key = `${keyBase}-${i}`;
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={key}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2)
      return (
        <code key={key} className="rounded bg-panel-3 px-1 text-[0.9em]">
          {part.slice(1, -1)}
        </code>
      );
    if ((part.startsWith('*') && part.endsWith('*') && part.length > 2) || (part.startsWith('_') && part.endsWith('_') && part.length > 2))
      return <em key={key}>{part.slice(1, -1)}</em>;
    if (part.startsWith('<@')) {
      return (
        <span key={key} className="rounded bg-panel-3 px-1 text-signal">
          {part.startsWith('<@&') ? '@rôle' : '@membre'}
        </span>
      );
    }
    return part;
  });
}

export function DiscordText({ text, className }: { text: string; className?: string }) {
  const lines = text.split('\n');
  return (
    <div className={className}>
      {lines.map((line, i) => (
        <p key={i} className={line.trim() === '' ? 'h-2' : undefined}>
          {inline(line, `l${i}`)}
        </p>
      ))}
    </div>
  );
}
