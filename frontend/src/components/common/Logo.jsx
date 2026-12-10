import { useId } from 'react';
import { Link } from 'react-router-dom';
import { cn } from '@/lib/cn';

/** Taskly's calendar-check mark, drawn in the brand's purple-to-cyan gradient. */
export function LogoMark({ className }) {
  const gradientId = `taskly-gradient-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return (
    <svg viewBox="0 0 48 48" className={cn('size-8 shrink-0', className)} aria-hidden="true">
      <defs>
        <linearGradient id={gradientId} x1="4" y1="12" x2="44" y2="36" gradientUnits="userSpaceOnUse">
          <stop stopColor="#B51FEF" />
          <stop offset="0.52" stopColor="#493FEA" />
          <stop offset="1" stopColor="#16B9E4" />
        </linearGradient>
      </defs>
      <path d="M6 16h36v19a7 7 0 0 1-7 7H13a7 7 0 0 1-7-7V16Z" fill="none" stroke={`url(#${gradientId})`} strokeWidth="4.5" strokeLinejoin="round" />
      <path d="M15 5v9M33 5v9" fill="none" stroke={`url(#${gradientId})`} strokeWidth="5" strokeLinecap="round" />
      <path d="m14 26 7 7 15-17" fill="none" stroke={`url(#${gradientId})`} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M9 38a7 7 0 0 0 4 1h22a7 7 0 0 0 7-7v-3" fill="none" stroke={`url(#${gradientId})`} strokeWidth="2.5" strokeLinecap="round" opacity="0.48" />
    </svg>
  );
}

/** @param {{ to?: string, compact?: boolean }} props */
export function Logo({ to = '/', compact = false, className }) {
  return (
    <Link to={to} className={cn('inline-flex items-center gap-2.5 rounded-lg', className)} aria-label="Taskly home">
      <LogoMark />
      {!compact && (
        <span className="brand-wordmark text-[15px] font-semibold tracking-[0.14em]">TASKLY</span>
      )}
    </Link>
  );
}
