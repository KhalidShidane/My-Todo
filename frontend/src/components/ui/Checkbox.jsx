import { Check } from 'lucide-react';
import { cn } from '@/lib/cn';

/**
 * Accessible checkbox: a real (visually hidden) input with a custom visual.
 * @param {{ label?: React.ReactNode, description?: string, round?: boolean }} props
 */
export function Checkbox({ id, label, description, round = false, className, checked, onChange, ...props }) {
  return (
    <label htmlFor={id} className={cn('group inline-flex items-start gap-2.5', props.disabled ? 'opacity-60' : 'cursor-pointer', className)}>
      <span className="relative mt-0.5 inline-flex">
        <input id={id} type="checkbox" className="peer sr-only" checked={checked} onChange={onChange} {...props} />
        <span
          aria-hidden="true"
          className={cn(
            'flex size-[18px] items-center justify-center border-[1.5px] border-input bg-card transition-colors duration-150',
            round ? 'rounded-full' : 'rounded-[5px]',
            'group-hover:border-primary/70 peer-checked:border-primary peer-checked:bg-primary',
            'peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring',
            '[&>svg]:opacity-0 peer-checked:[&>svg]:opacity-100',
          )}
        >
          <Check className="size-3 stroke-[3] text-primary-foreground transition-opacity" />
        </span>
      </span>
      {(label || description) && (
        <span className="flex flex-col">
          {label && <span className="text-sm text-foreground">{label}</span>}
          {description && <span className="text-small text-muted-foreground">{description}</span>}
        </span>
      )}
    </label>
  );
}

/**
 * Toggle switch (role="switch").
 * @param {{ checked: boolean, onCheckedChange: (v: boolean) => void, label: string }} props
 */
export function Switch({ id, checked, onCheckedChange, label, disabled, className }) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        'relative inline-flex h-6 w-10 shrink-0 items-center rounded-full border border-transparent transition-colors duration-200',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50',
        checked ? 'bg-primary' : 'bg-input',
        className,
      )}
    >
      <span
        className={cn(
          'inline-block size-5 rounded-full bg-white shadow-sm transition-transform duration-200',
          checked ? 'translate-x-[17px]' : 'translate-x-0.5',
        )}
      />
    </button>
  );
}
