import { Link, useNavigate } from 'react-router-dom';
import { CalendarDays, Clock, Eye, Loader2, MoreHorizontal, Pencil, Play, RefreshCw, Trash2, TriangleAlert } from 'lucide-react';
import { Badge, ButtonLink, Card, DropdownMenu, Progress } from '@/components/ui';
import { formatDate, fromDateKey } from '@/lib/dates';
import { formatMinutes, labelOf, SESSION_TYPES } from '../planUtils';
import { PlanStatusBadge } from './PlannerBits';

function daysLabel(days) {
  if (days === null || days === undefined) return '';
  if (days < 0) return 'Exam date passed';
  if (days === 0) return 'Exam today';
  return `${days} day${days === 1 ? '' : 's'} left`;
}

/** Summary card on the planner home page. */
export function PlanCard({ plan, dateFormat, onRegenerate, onDelete }) {
  const navigate = useNavigate();
  const { progress, nextSession } = plan;
  const generating = plan.generation?.state === 'running';
  const failed = plan.generation?.state === 'failed';
  const to = `/study-planner/${plan.id}`;
  return (
    <Card as="article" className="group relative flex flex-col p-5 transition-[box-shadow,border-color] hover:border-input hover:shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-small text-muted-foreground">{plan.courseName}</p>
          <h3 className="mt-0.5 truncate text-[15px] font-semibold text-foreground">
            <Link to={to} className="after:absolute after:inset-0 focus-visible:outline-none">{plan.title}</Link>
          </h3>
        </div>
        <div className="relative z-10 flex shrink-0 items-center gap-1">
          <PlanStatusBadge status={plan.status} />
          <DropdownMenu
            widthClass="w-48"
            trigger={(props) => (
              <button type="button" {...props} aria-label={`Actions for ${plan.title}`} className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground">
                <MoreHorizontal className="size-4" />
              </button>
            )}
            items={[
              { label: 'View plan', icon: Eye, onSelect: () => navigate(to) },
              { label: 'Edit plan', icon: Pencil, onSelect: () => navigate(`${to}?edit=1`) },
              { label: 'Regenerate plan', icon: RefreshCw, onSelect: () => onRegenerate(plan), disabled: generating || plan.status === 'archived' },
              { separator: true },
              { label: 'Delete plan', icon: Trash2, destructive: true, onSelect: () => onDelete(plan), disabled: generating },
            ]}
          />
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-small text-muted-foreground">
        <span className="inline-flex items-center gap-1.5"><CalendarDays className="size-3.5" aria-hidden="true" />{formatDate(fromDateKey(plan.inputs.examDate), dateFormat)}</span>
        {plan.status === 'active' && <span className={plan.daysRemaining <= 3 ? 'font-medium text-destructive-text' : ''}>{daysLabel(plan.daysRemaining)}</span>}
      </div>

      {generating ? (
        <p className="mt-4 flex items-center gap-2 text-small text-primary-text"><Loader2 className="size-4 animate-spin" aria-hidden="true" /> Generating with AI…</p>
      ) : failed && !progress.totalSessions ? (
        <p className="mt-4 flex items-center gap-2 text-small text-destructive-text"><TriangleAlert className="size-4" aria-hidden="true" /> Generation failed. Open the plan to try again.</p>
      ) : (
        <>
          <div className="mt-4 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-semibold text-foreground tabular">{progress.percent}%</span>
            <span className="text-small text-muted-foreground">{progress.completedSessions}/{progress.totalSessions} sessions</span>
          </div>
          <Progress value={progress.percent} label={`${plan.title} progress`} className="mt-2" />
          <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
            {[
              ['Topics', `${progress.completedTopics}/${progress.totalTopics}`],
              ['Study time', formatMinutes(progress.totalMinutes)],
              ['Missed', progress.missedSessions],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg bg-muted/60 px-2 py-2">
                <dt className="text-[11px] text-muted-foreground">{label}</dt>
                <dd className={`text-sm font-medium tabular ${label === 'Missed' && value > 0 ? 'text-warning-text' : 'text-foreground'}`}>{value}</dd>
              </div>
            ))}
          </dl>
        </>
      )}

      <div className="mt-4 border-t border-border pt-3">
        {nextSession ? (
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Next session · {formatDate(fromDateKey(nextSession.date), dateFormat)}</p>
              <p className="truncate text-sm text-foreground">{nextSession.title}</p>
              <p className="flex items-center gap-1 text-xs text-muted-foreground"><Clock className="size-3" aria-hidden="true" />{formatMinutes(nextSession.durationMinutes)} · {labelOf(SESSION_TYPES, nextSession.type)}</p>
            </div>
            <ButtonLink to={`${to}?tab=schedule&session=${nextSession.id}`} size="sm" className="relative z-10 shrink-0"><Play /> Continue</ButtonLink>
          </div>
        ) : (
          <p className="text-small text-muted-foreground">{plan.status === 'completed' ? 'All sessions completed.' : plan.hasPendingAdjustment ? <Badge variant="warning">Adjustment waiting for review</Badge> : 'No upcoming sessions.'}</p>
        )}
      </div>
    </Card>
  );
}
