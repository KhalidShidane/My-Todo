import { Link } from 'react-router-dom';
import { Card, Skeleton } from '@/components/ui';
import { cn } from '@/lib/cn';

/**
 * Headline number tile (no chart — a single value's job is a stat, not a plot).
 * @param {{ label: string, value: React.ReactNode, icon: React.ComponentType, hint?: React.ReactNode,
 *   tone?: 'primary'|'success'|'warning'|'destructive'|'neutral', to?: string, loading?: boolean }} props
 */
export function StatCard({ label, value, icon: Icon, hint, tone = 'neutral', to, loading = false }) {
  const toneClass = {
    primary: 'bg-primary-soft text-primary-text',
    success: 'bg-success-soft text-success-text',
    warning: 'bg-warning-soft text-warning-text',
    destructive: 'bg-destructive-soft text-destructive-text',
    neutral: 'bg-muted text-muted-foreground',
  }[tone];

  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="text-small font-medium text-muted-foreground">{label}</span>
        <span className={cn('flex size-8 items-center justify-center rounded-lg', toneClass)}>
          <Icon className="size-4" aria-hidden="true" />
        </span>
      </div>
      {loading ? <Skeleton className="mt-3 h-8 w-16" /> : <p className="mt-2 text-stat text-foreground">{value}</p>}
      {hint && <p className="mt-1 text-small text-muted-foreground">{hint}</p>}
    </>
  );

  return (
    <Card as="div" className={cn('p-4 sm:p-5', to && 'transition-[box-shadow,border-color] hover:border-input hover:shadow-sm')}>
      {to ? (
        <Link to={to} className="block rounded-lg focus-visible:outline-offset-4">
          {body}
        </Link>
      ) : (
        body
      )}
    </Card>
  );
}
