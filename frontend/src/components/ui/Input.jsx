import { cn } from '@/lib/cn';

export const controlClasses = cn(
  'w-full rounded-lg border border-input bg-card text-sm text-foreground shadow-xs',
  'placeholder:text-muted-foreground/80 transition-[border-color,box-shadow] duration-150',
  'focus-visible:outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/20',
  'aria-[invalid=true]:border-destructive aria-[invalid=true]:focus-visible:ring-destructive/20',
  'disabled:cursor-not-allowed disabled:opacity-60',
);

/**
 * Text input with optional leading icon and trailing element.
 * @param {{ icon?: React.ComponentType, trailing?: React.ReactNode, inputSize?: 'md'|'lg' }} props
 */
export function Input({ icon: Icon, trailing, className, inputSize = 'md', ...props }) {
  const height = inputSize === 'lg' ? 'h-11' : 'h-9';
  if (!Icon && !trailing) return <input className={cn(controlClasses, height, 'px-3', className)} {...props} />;
  return (
    <div className={cn('relative', className)}>
      {Icon && (
        <Icon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      )}
      <input className={cn(controlClasses, height, Icon ? 'pl-9' : 'pl-3', trailing ? 'pr-10' : 'pr-3')} {...props} />
      {trailing && <div className="absolute inset-y-0 right-1 flex items-center">{trailing}</div>}
    </div>
  );
}

export function Textarea({ className, rows = 4, ...props }) {
  return <textarea rows={rows} className={cn(controlClasses, 'min-h-20 resize-y px-3 py-2 leading-relaxed', className)} {...props} />;
}

/**
 * Native select (accessible and mobile-friendly), styled to match inputs.
 * @param {{ options: Array<{ value: string, label: string }>, placeholder?: string }} props
 */
export function Select({ options, placeholder, placeholderHidden = false, className, ...props }) {
  return (
    <div className={cn('relative', className)}>
      <select className={cn(controlClasses, 'h-9 appearance-none pr-9 pl-3')} {...props}>
        {placeholder !== undefined && <option value="" hidden={placeholderHidden}>{placeholder}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
      </select>
      <svg
        className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        aria-hidden="true"
      >
        <path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}
