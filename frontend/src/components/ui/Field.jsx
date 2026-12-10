import { cn } from '@/lib/cn';

/** ARIA wiring for a control inside <Field>. */
export function fieldA11y(id, error, hint) {
  const describedBy = [error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(' ') || undefined;
  return { id, 'aria-invalid': error ? true : undefined, 'aria-describedby': describedBy };
}

/**
 * Label + control + hint + error.
 * @param {{ id: string, label: string, error?: string, hint?: string, required?: boolean, action?: React.ReactNode }} props
 */
export function Field({ id, label, error, hint, required, action, className, children }) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-label text-foreground">
          {label}
          {required && (
            <span className="text-destructive-text" aria-hidden="true">
              {' '}*
            </span>
          )}
        </label>
        {action}
      </div>
      {children}
      {hint && !error && (
        <p id={`${id}-hint`} className="text-small text-muted-foreground">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-small text-destructive-text" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
