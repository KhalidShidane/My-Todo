import { cn } from '@/lib/cn';

const VARIANTS = {
  neutral: 'bg-secondary text-secondary-foreground',
  primary: 'bg-primary-soft text-primary-text',
  success: 'bg-success-soft text-success-text',
  warning: 'bg-warning-soft text-warning-text',
  destructive: 'bg-destructive-soft text-destructive-text',
  outline: 'border border-border text-muted-foreground',
};

/** @param {{ variant?: keyof VARIANTS, icon?: React.ComponentType }} props */
export function Badge({ variant = 'neutral', icon: Icon, className, children, ...props }) {
  return (
    <span
      className={cn(
        'inline-flex h-[22px] shrink-0 items-center gap-1 rounded-md px-2 text-xs font-medium whitespace-nowrap',
        VARIANTS[variant],
        className,
      )}
      {...props}
    >
      {Icon && <Icon className="size-3.5" aria-hidden="true" />}
      {children}
    </span>
  );
}

/** Coloured dot + label chip for projects (identity colour, neutral text). */
export function ColorChip({ color, children, className }) {
  return (
    <span className={cn('inline-flex h-[22px] max-w-full items-center gap-1.5 rounded-md border border-border px-2 text-xs text-muted-foreground', className)}>
      <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden="true" />
      <span className="truncate">{children}</span>
    </span>
  );
}
