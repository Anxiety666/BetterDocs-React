import type { PublicSettingsDto } from '@robrun/core';

export function Logo({
  size = 'md',
  site,
  compact = false,
}: {
  size?: 'md' | 'lg';
  compact?: boolean;
  site?: Pick<PublicSettingsDto, 'displayName' | 'hasLogo' | 'logoVersion'>;
}) {
  const big = size === 'lg';
  const name = (site?.displayName ?? 'ROB RUN').trim() || 'ROB RUN';
  const words = name.split(/\s+/);
  const last = words.length > 1 ? words.pop() : null;
  return (
    <div className="flex items-center gap-3 select-none">
      {site?.hasLogo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/site/logo?v=${site.logoVersion}`} alt="" className={`${big ? 'size-12' : 'size-9'} rounded-lg object-contain`} />
      ) : (
        <svg viewBox="0 0 40 40" className={big ? 'size-12' : 'size-9'} aria-hidden="true">
          <rect x="2" y="2" width="36" height="36" rx="8" fill="#121214" stroke="var(--color-line-strong)" strokeWidth="1.5" />
          <path d="M9 31 24 9h7L16 31Z" fill="var(--color-crimson)" />
          <path d="M17 31 30 12" stroke="var(--color-gold)" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      )}
      <div className="min-w-0 leading-none group-data-[collapsed=true]/shell:lg:sr-only">
        <div className={`truncate font-display font-medium tracking-[0.04em] ${big ? 'text-3xl' : 'text-xl'}`}>
          {last ? (
            <>
              {words.join(' ')} <span className="text-signal">{last}</span>
            </>
          ) : (
            name
          )}
        </div>
        <div className={`eyebrow mt-1.5 !text-xs ${compact ? 'hidden' : ''}`}>Espace privé</div>
      </div>
    </div>
  );
}
