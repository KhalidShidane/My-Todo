import { cn } from '@/lib/cn';

export function Card({ className, as: Tag = 'section', ...props }) {
  return <Tag className={cn('rounded-xl border border-border bg-card text-card-foreground shadow-xs', className)} {...props} />;
}

/** @param {{ title: React.ReactNode, description?: React.ReactNode, action?: React.ReactNode, icon?: React.ComponentType }} props */
export function CardHeader({ title, description, action, icon: Icon, className, titleAs: Title = 'h2' }) {
  return (
    <div className={cn('flex items-start justify-between gap-3 px-5 pt-5', className)}>
      <div className="flex min-w-0 items-start gap-3">
        {Icon && (
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary-text">
            <Icon className="size-4" aria-hidden="true" />
          </span>
        )}
        <div className="min-w-0">
          <Title className="text-section-title text-foreground">{title}</Title>
          {description && <p className="mt-0.5 text-small text-muted-foreground">{description}</p>}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function CardContent({ className, ...props }) {
  return <div className={cn('p-5', className)} {...props} />;
}

export function CardFooter({ className, ...props }) {
  return <div className={cn('flex items-center gap-2 border-t border-border px-5 py-3', className)} {...props} />;
}
