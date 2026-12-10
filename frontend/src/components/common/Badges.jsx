import { ChevronsUp, Circle, CircleCheck, CircleDot, Flag, SignalHigh, SignalLow, SignalMedium } from 'lucide-react';
import { Badge } from '@/components/ui';
import { PRIORITY_LABELS, PROJECT_STATUS_LABELS, STATUS_LABELS } from '@/lib/constants';
import { cn } from '@/lib/cn';

const PRIORITY_ICONS = { low: SignalLow, medium: SignalMedium, high: SignalHigh, urgent: ChevronsUp };
const PRIORITY_TEXT = {
  low: 'text-priority-low',
  medium: 'text-priority-medium',
  high: 'text-priority-high',
  urgent: 'text-priority-urgent',
};

/** Priority = colour + icon + label (never colour alone — FR-TASK-07). */
export function PriorityBadge({ priority, compact = false, className }) {
  const Icon = PRIORITY_ICONS[priority] ?? Flag;
  return (
    <span
      className={cn('inline-flex h-[22px] items-center gap-1 rounded-md bg-muted px-1.5 text-xs font-medium', PRIORITY_TEXT[priority], className)}
      title={`${PRIORITY_LABELS[priority]} priority`}
    >
      <Icon className="size-3.5" aria-hidden="true" />
      {compact ? <span className="sr-only">{PRIORITY_LABELS[priority]} priority</span> : PRIORITY_LABELS[priority]}
    </span>
  );
}

export const priorityTextClass = (priority) => PRIORITY_TEXT[priority];
export const PriorityIcon = ({ priority, className }) => {
  const Icon = PRIORITY_ICONS[priority] ?? Flag;
  return <Icon className={cn(PRIORITY_TEXT[priority], className)} aria-hidden="true" />;
};

const STATUS_STYLE = {
  todo: { variant: 'neutral', icon: Circle },
  in_progress: { variant: 'primary', icon: CircleDot },
  completed: { variant: 'success', icon: CircleCheck },
};

export function StatusBadge({ status, className }) {
  const style = STATUS_STYLE[status];
  return (
    <Badge variant={style.variant} icon={style.icon} className={className}>
      {STATUS_LABELS[status]}
    </Badge>
  );
}

const PROJECT_STATUS_VARIANT = { planning: 'neutral', active: 'primary', on_hold: 'warning', completed: 'success', archived: 'outline' };

export function ProjectStatusBadge({ status, className }) {
  return (
    <Badge variant={PROJECT_STATUS_VARIANT[status]} className={className}>
      {PROJECT_STATUS_LABELS[status]}
    </Badge>
  );
}
