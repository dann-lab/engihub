import React from 'react';

interface NigineLogoProps {
  showWordmark?: boolean;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function NigineLogo({ showWordmark = true, size = 'md', className = '' }: NigineLogoProps) {
  const dim = size === 'sm' ? 'w-7 h-7' : size === 'lg' ? 'w-10 h-10' : 'w-8 h-8';
  const textSize = size === 'sm' ? 'text-base' : size === 'lg' ? 'text-xl' : 'text-lg';

  return (
    <span className={`inline-flex items-center gap-2.5 shrink-0 whitespace-nowrap select-none ${className}`}>
      <svg
        viewBox="0 0 64 64"
        fill="none"
        className={`${dim} shrink-0`}
        aria-hidden="true"
      >
        <rect width="64" height="64" rx="10" className="fill-[#0D1117] dark:fill-[#151B23]" />
        <rect
          x="1.5"
          y="1.5"
          width="61"
          height="61"
          rx="8.5"
          className="stroke-slate-300/20 dark:stroke-slate-700/80"
          strokeWidth="2"
        />
        <path
          d="M17 15V49M47 15V49"
          stroke="#F7F6F2"
          strokeWidth="6.5"
          strokeLinecap="square"
        />
        <path
          d="M17 17L47 47"
          stroke="#E85D04"
          strokeWidth="6.5"
          strokeLinecap="square"
        />
        <circle cx="47" cy="17" r="3.5" fill="#E85D04" />
      </svg>
      {showWordmark && (
        <span className={`font-display font-extrabold tracking-tight text-slate-950 dark:text-[#F7F6F2] ${textSize}`}>
          NIGINE
        </span>
      )}
    </span>
  );
}
