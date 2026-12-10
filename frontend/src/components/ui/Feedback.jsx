import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/cn';
import { avatarHue, initials } from '@/lib/format';

/** @param {{ name: string, src?: string|null, size?: 'sm'|'md'|'lg'|'xl' }} props */
export function Avatar({ name, src, size = 'md', className }) {
  const dims = { sm: 'size-7 text-[11px]', md: 'size-9 text-xs', lg: 'size-12 text-sm', xl: 'size-20 text-xl' }[size];
  const hue = avatarHue(name);
  if (src) return <img src={src} alt="" className={cn('shrink-0 rounded-full object-cover', dims, className)} />;
  return (
    <span
      aria-hidden="true"
      className={cn('inline-flex shrink-0 items-center justify-center rounded-full font-semibold select-none', dims, className)}
      style={{ backgroundColor: `oklch(0.9 0.06 ${hue})`, color: `oklch(0.35 0.12 ${hue})` }}
    >
      {initials(name)}
    </span>
  );
}

/** @param {{ value: number, label: string, color?: string, size?: 'sm'|'md' }} props value 0–100 */
export function Progress({ value, label, color, size = 'md', className }) {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
      className={cn('w-full overflow-hidden rounded-full bg-muted', size === 'sm' ? 'h-1.5' : 'h-2', className)}
    >
      <div
        className="h-full rounded-full bg-primary transition-[width] duration-500 ease-out"
        style={{ width: `${clamped}%`, ...(color ? { backgroundColor: color } : {}) }}
      />
    </div>
  );
}

export function Spinner({ className, label = 'Loading' }) {
  return (
    <span role="status" className="inline-flex items-center">
      <Loader2 className={cn('size-5 animate-spin text-muted-foreground', className)} aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </span>
  );
}

export function Skeleton({ className }) {
  return <div aria-hidden="true" className={cn('animate-pulse rounded-md bg-muted', className)} />;
}

/** @param {{ icon?: React.ComponentType, title: string, description?: string, action?: React.ReactNode }} props */
export function EmptyState({ icon: Icon, title, description, action, className, compact = false }) {
  return (
    <div className={cn('flex flex-col items-center justify-center text-center', compact ? 'px-4 py-8' : 'px-6 py-14', className)}>
      {Icon && (
        <span className="mb-4 flex size-12 items-center justify-center rounded-xl border border-border bg-muted text-muted-foreground">
          <Icon className="size-5" aria-hidden="true" />
        </span>
      )}
      <h3 className="text-section-title text-foreground">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-small text-muted-foreground">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

/**
 * Compact segmented control (radio-group semantics).
 * @param {{ options: Array<{ value: string, label: string }>, value: string, onChange: (v: string) => void, label: string }} props
 */
export function SegmentedControl({ options, value, onChange, label, className }) {
  return (
    <div role="radiogroup" aria-label={label} className={cn('inline-flex rounded-lg bg-muted p-0.5', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            'h-7 rounded-md px-3 text-[13px] font-medium transition-colors',
            value === o.value ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
