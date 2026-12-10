import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowUp, CalendarClock, Check, ChevronDown, CircleDot, Clock, ListPlus, ListTodo, MoreHorizontal, Pencil, Play, RotateCcw, StickyNote, Trash2 } from 'lucide-react';
import { Badge, DropdownMenu } from '@/components/ui';
import { cn } from '@/lib/cn';
import { formatMinutes } from '../planUtils';
import { SessionTypeBadge } from './PlannerBits';

const PRIORITY_VARIANT = { high: 'warning', medium: 'neutral', low: 'outline' };

/** One study session with status controls, details and actions. */
export function SessionCard({ session, topicName, missed, highlighted, onStatus, onEdit, onReschedule, onAddTask, onMove, onDelete, canMoveUp, canMoveDown }) {
  const [open, setOpen] = useState(highlighted);
  const ref = useRef(null);
  useEffect(() => { if (highlighted) ref.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, [highlighted]);
  const done = session.status === 'completed';
  const active = session.status === 'in_progress';
  const hasDetails = session.description || session.objectives?.length || session.activities?.length || session.notes;

  return (
    <article ref={ref} aria-label={session.title} className={cn('rounded-xl border bg-card p-3 transition-colors sm:p-4', highlighted ? 'border-primary ring-3 ring-primary/15' : 'border-border', done && 'bg-muted/40')}>
      <div className="flex items-start gap-3">
        <button
          type="button"
          onClick={() => onStatus(done ? 'pending' : 'completed')}
          aria-label={done ? `Mark ${session.title} as not done` : `Mark ${session.title} as completed`}
          aria-pressed={done}
          className={cn('mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border-[1.5px] transition-colors', done ? 'border-success bg-success text-white' : active ? 'border-primary text-primary-text' : 'border-input text-transparent hover:border-primary hover:text-primary-text')}
        >
          {active && !done ? <CircleDot className="size-3.5" /> : <Check className="size-3.5 stroke-[3]" />}
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h4 className={cn('text-sm font-medium text-foreground', done && 'text-muted-foreground line-through')}>{session.title}</h4>
            <DropdownMenu
              widthClass="w-52"
              trigger={(props) => (
                <button type="button" {...props} aria-label={`Actions for ${session.title}`} className="-mt-1 -mr-1 inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground">
                  <MoreHorizontal className="size-4" />
                </button>
              )}
              items={[
                !active && !done && { label: 'Start session', icon: Play, onSelect: () => onStatus('in_progress') },
                !done && { label: 'Mark completed', icon: Check, onSelect: () => onStatus('completed') },
                session.status !== 'pending' && { label: 'Mark pending', icon: RotateCcw, onSelect: () => onStatus('pending') },
                { separator: true },
                { label: 'Edit session', icon: Pencil, onSelect: onEdit },
                { label: 'Change date', icon: CalendarClock, onSelect: onReschedule },
                canMoveUp && { label: 'Move up', icon: ArrowUp, onSelect: () => onMove(-1) },
                canMoveDown && { label: 'Move down', icon: ArrowDown, onSelect: () => onMove(1) },
                session.taskId ? { label: 'Already in My Tasks', icon: ListTodo, disabled: true } : { label: 'Add to My Tasks', icon: ListPlus, onSelect: onAddTask },
                { separator: true },
                { label: 'Delete session', icon: Trash2, destructive: true, onSelect: onDelete },
              ].filter(Boolean)}
            />
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <SessionTypeBadge type={session.type} />
            {topicName && <Badge variant="neutral" className="max-w-48"><span className="truncate">{topicName}</span></Badge>}
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><Clock className="size-3" aria-hidden="true" />{formatMinutes(session.durationMinutes)}{session.actualMinutes ? ` · ${formatMinutes(session.actualMinutes)} logged` : ''}</span>
            {session.priority !== 'medium' && <Badge variant={PRIORITY_VARIANT[session.priority]}>{session.priority === 'high' ? 'High priority' : 'Low priority'}</Badge>}
            {active && <Badge variant="primary">In progress</Badge>}
            {missed && <Badge variant="warning">Missed</Badge>}
            {session.userEdited && session.origin === 'ai' && <Badge variant="outline" title={`AI original: ${session.aiOriginal?.title ?? ''} · ${session.aiOriginal?.date ?? ''} · ${session.aiOriginal?.durationMinutes ?? ''} min`}>Edited</Badge>}
            {session.origin === 'user' && <Badge variant="outline">Added by you</Badge>}
            {session.taskId && <Link to={`/tasks/${session.taskId}`} className="inline-flex h-[22px] items-center gap-1 rounded-md px-2 text-xs font-medium text-primary-text hover:bg-primary-soft"><ListTodo className="size-3.5" aria-hidden="true" /> In My Tasks</Link>}
          </div>
          {hasDetails && (
            <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground">
              <ChevronDown className={cn('size-3.5 transition-transform', open && 'rotate-180')} aria-hidden="true" /> {open ? 'Hide details' : 'Show details'}
            </button>
          )}
          {open && hasDetails && (
            <div className="mt-2 flex flex-col gap-3 border-t border-border pt-3 text-small">
              {session.description && <p className="whitespace-pre-wrap text-muted-foreground">{session.description}</p>}
              {session.objectives?.length > 0 && (
                <div><p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Objectives</p><ul className="mt-1 list-disc space-y-0.5 pl-5 text-foreground">{session.objectives.map((o) => <li key={o}>{o}</li>)}</ul></div>
              )}
              {session.activities?.length > 0 && (
                <div><p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Activities</p><ul className="mt-1 list-disc space-y-0.5 pl-5 text-foreground">{session.activities.map((a) => <li key={a}>{a}</li>)}</ul></div>
              )}
              {session.notes && <p className="flex gap-2 rounded-lg bg-muted/60 p-2.5 whitespace-pre-wrap text-foreground"><StickyNote className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />{session.notes}</p>}
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
