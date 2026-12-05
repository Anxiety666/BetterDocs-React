export function Logo({ size = 'md' }: { size?: 'md' | 'lg' }) {
  const big = size === 'lg';
  return (
    <div className="flex items-center gap-3 select-none">
      <svg viewBox="0 0 40 40" className={big ? 'size-12' : 'size-9'} aria-hidden="true">
        <rect x="2" y="2" width="36" height="36" rx="8" fill="#17171d" stroke="#d92b3d" strokeWidth="2" />
        <path d="M9 31 24 9h7L16 31Z" fill="#d92b3d" />
        <path d="M17 31 30 12" stroke="#e6b53f" strokeWidth="2.4" strokeLinecap="round" />
      </svg>
      <div className="leading-none">
        <div className={`font-black uppercase tracking-[0.18em] ${big ? 'text-3xl' : 'text-lg'}`}>
          Rob <span className="text-crimson">Run</span>
        </div>
        <div className="eyebrow mt-1.5 !text-[0.6rem]">Espace privé</div>
      </div>
    </div>
  );
}
