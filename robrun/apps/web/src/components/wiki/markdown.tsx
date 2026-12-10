import type { ReactNode } from 'react';

import { parseMarkdown } from './markdown-parse';
export { headingsOf, parseMarkdown, slugifyHeading, type Block } from './markdown-parse';

function inline(s: string): ReactNode[] {
  return s.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') && part.length > 4 ? (
      <strong key={i} className="font-medium text-fg">
        {part.slice(2, -2)}
      </strong>
    ) : (
      part
    ),
  );
}

export function MarkdownLite({ text }: { text: string }) {
  const blocks = parseMarkdown(text);
  return (
    <div className="space-y-3 text-sm leading-relaxed text-dim">
      {blocks.map((b, k) => {
        switch (b.t) {
          case 'h':
            return (
              <h3 key={k} id={b.id} className="scroll-mt-20 pt-2 text-base font-medium text-fg">
                {b.text}
              </h3>
            );
          case 'p':
            return <p key={k}>{inline(b.text)}</p>;
          case 'ul':
            return (
              <ul key={k} className={b.items.some((x) => x.check !== null) ? 'space-y-1' : 'list-disc space-y-1 pl-5'}>
                {b.items.map((x, i) =>
                  x.check === null ? (
                    <li key={i}>{inline(x.text)}</li>
                  ) : (
                    <li key={i} className="flex items-start gap-2">
                      <span
                        aria-hidden
                        className="mt-1 inline-block size-4 shrink-0 rounded border border-line text-center text-[11px] leading-[14px] text-fg"
                      >
                        {x.check ? '✓' : ''}
                      </span>
                      <span className="sr-only">{x.check ? 'Fait : ' : 'À faire : '}</span>
                      <span>{inline(x.text)}</span>
                    </li>
                  ),
                )}
              </ul>
            );
          case 'ol':
            return (
              <ol key={k} className="list-decimal space-y-1 pl-5">
                {b.items.map((x, i) => (
                  <li key={i}>{inline(x)}</li>
                ))}
              </ol>
            );
          case 'table':
            return (
              <div key={k} className="overflow-x-auto rounded-lg border border-line">
                <table className="w-full min-w-[20rem] text-left text-sm">
                  <thead className="bg-surface text-fg">
                    <tr>
                      {b.head.map((c, i) => (
                        <th key={i} scope="col" className="px-3 py-2 font-medium">
                          {inline(c)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {b.rows.map((r, i) => (
                      <tr key={i} className="border-t border-line">
                        {r.map((c, j) => (
                          <td key={j} className="px-3 py-2 align-top">
                            {inline(c)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
        }
      })}
    </div>
  );
}
