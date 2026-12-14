'use client';

import { useCallback, useState } from 'react';

/** Avatar Discord ; si l'image ne charge pas (hors ligne, bloquée), l'initiale du nom s'affiche plutôt qu'une image cassée. */
export function MemberAvatar({
  src,
  size = 40,
  name = '?',
  className = '',
}: {
  src: string;
  size?: number;
  name?: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  // Une image déjà en échec avant l'hydratation ne déclenche plus onError : on la détecte à l'affichage.
  const check = useCallback((img: HTMLImageElement | null) => {
    if (img?.complete && img.naturalWidth === 0) setFailed(true);
  }, []);
  if (failed || !src)
    return (
      <span
        aria-hidden="true"
        className={`inline-flex shrink-0 items-center justify-center rounded-full bg-[var(--u-soft)] font-display font-medium text-fg ring-1 ring-line ${className}`}
        style={{ width: size, height: size, fontSize: size * 0.42 }}
      >
        {name.trim().charAt(0).toUpperCase() || '?'}
      </span>
    );
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      referrerPolicy="no-referrer"
      ref={check}
      onError={() => setFailed(true)}
      className={`shrink-0 rounded-full bg-panel-2 object-cover ring-1 ring-line ${className}`}
      style={{ width: size, height: size }}
    />
  );
}
