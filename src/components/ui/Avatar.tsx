import React, { useEffect, useState } from 'react';
import { getInitials } from '../../lib/moderation';
import { useResolvedMediaUrl } from '../../lib/imageUtils';

interface AvatarProps {
  src?: string;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'w-7 h-7 text-[11px]',
  sm: 'w-9 h-9 text-xs',
  md: 'w-11 h-11 text-sm',
  lg: 'w-16 h-16 text-lg',
  xl: 'w-24 h-24 text-2xl',
};

const BG_PALETTE = [
  'bg-[#E85D04] text-white',
  'bg-[#0F766E] text-white',
  'bg-[#1D4ED8] text-white',
  'bg-[#047857] text-white',
  'bg-[#B45309] text-white',
  'bg-[#334155] text-white',
];

function pickColorClass(name: string): string {
  const str = (name || 'NG').trim();
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return BG_PALETTE[hash % BG_PALETTE.length];
}

export function Avatar({ src, name, size = 'md', className = '' }: AvatarProps) {
  const resolvedSrc = useResolvedMediaUrl(src);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [resolvedSrc]);

  if (resolvedSrc && !failed) {
    return (
      <img
        src={resolvedSrc}
        alt={`${name}'s profile photo`}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${SIZE_CLASSES[size]} rounded-full object-cover border border-slate-200 dark:border-slate-800 shrink-0 ${className}`}
      />
    );
  }

  return (
    <div
      aria-label={name}
      className={`${SIZE_CLASSES[size]} ${pickColorClass(name)} rounded-full border border-white/20 dark:border-slate-700 font-display font-bold flex items-center justify-center shrink-0 select-none ${className}`}
    >
      {getInitials(name || 'NG')}
    </div>
  );
}
