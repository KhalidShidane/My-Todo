import { memo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { CalendarClock, Check, Ellipsis, ListChecks, Pencil, RotateCcw, Trash2 } from 'lucide-react';
import { Checkbox, ColorChip, DropdownMenu } from '@/components/ui';
import { PriorityBadge } from '@/components/common/Badges';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { formatRelativeDay, formatTime } from '@/lib/dates';
import { cn } from '@/lib/cn';
import { isOverdue } from '../taskQueries';
import { useTaskActions } from '../useTaskActions';

/** Round completion toggle with a clear accessible name. */
export function CompleteToggle({ task, onToggle, className }) {
  const done = task.status === 'completed';
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={done}
      aria-label={done ? `Reopen "${task.title}"` : `Complete "${task.title}"`}
      onClick={() => onToggle(task)}
      className={cn(
        'group/check flex size-5 shrink-0 items-center justify-center rounded-full border-[1.5px] transition-colors duration-150',
        done ? 'border-success bg-success text-white' : 'border-input hover:border-primary hover:bg-primary-soft',
        className,
      )}
    >
      <Check className={cn('size-3 stroke-[3]', done ? 'opacity-100' : 'text-primary-text opacity-0 group-hover/check:opacity-100')} aria-hidden="true" />
    </button>
  );
}

export function DueLabel({ task, dateFormat, timeFormat }) {
  if (!task.dueDate) return null;
  const overdue = isOverdue(task);
  const label = `${formatRelativeDay(task.dueDate, dateFormat)}${task.allDay ? '' : `, ${formatTime(task.dueDate, timeFormat)}`}`;
  return (
    <span className={cn('inline-flex items-center gap-1 text-xs', overdue ? 'font-medium text-destructive-text' : 'text-muted-foreground')}>
      <CalendarClock className="size-3.5" aria-hidden="true" />
      {overdue && <span className="sr-only">Overdue:</span>}
      {label}
    </span>
  );
}

/**
 * One task row. Shows priority (icon + label), due date, project and subtask progress.
 * @param {{ task: object, showProject?: boolean }} props
 */
function TaskItemBase({ task, showProject = true, selectable = false, selected = false, onSelect }) {
  const { toggleComplete, edit, remove } = useTaskActions();
  const project = useSelector((s) => (task.projectId ? s.projects.find((p) => p.id === task.projectId) : null));
  const { dateFormat, timeFormat } = useSelector((s) => s.settings);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const done = task.status === 'completed';
  const subDone = task.subtasks.filter((s) => s.isCompleted).length;

  return (
    <li className="group relative flex items-start gap-3 px-4 py-3 transition-colors hover:bg-muted/50 sm:px-5">
      {selectable && <Checkbox id={`select-${task.id}`} checked={selected} onChange={() => onSelect(task.id)} label={<span className="sr-only">Select {task.title}</span>} />}
      <CompleteToggle task={task} onToggle={toggleComplete} className="mt-0.5" />
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-2">
          <Link
            to={`/tasks/${task.id}`}
            className={cn(
              'min-w-0 flex-1 text-sm leading-5 font-medium break-words text-foreground hover:text-primary-text',
              done && 'text-muted-foreground line-through decoration-muted-foreground/60',
            )}
          >
            {task.title}
          </Link>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <PriorityBadge priority={task.priority} />
          <DueLabel task={task} dateFormat={dateFormat} timeFormat={timeFormat} />
          {task.status === 'in_progress' && <span className="text-xs font-medium text-primary-text">In progress</span>}
          {task.subtasks.length > 0 && (
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground tabular" title="Subtasks completed">
              <ListChecks className="size-3.5" aria-hidden="true" />
              {subDone}/{task.subtasks.length}
            </span>
          )}
          {showProject && project && <ColorChip color={project.color}>{project.name}</ColorChip>}
          {task.completedAt && done && (
            <span className="text-xs text-muted-foreground">Completed {formatRelativeDay(task.completedAt, dateFormat).toLowerCase()}</span>
          )}
        </div>
      </div>
      <DropdownMenu
        widthClass="w-44"
        trigger={(props) => (
          <button
            type="button"
            {...props}
            aria-label={`Actions for "${task.title}"`}
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-opacity hover:bg-accent hover:text-foreground sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100 sm:aria-expanded:opacity-100"
          >
            <Ellipsis className="size-4" />
          </button>
        )}
        items={[
          { label: 'Edit', icon: Pencil, onSelect: () => edit(task.id) },
          done
            ? { label: 'Reopen', icon: RotateCcw, onSelect: () => toggleComplete(task) }
            : { label: 'Mark complete', icon: Check, onSelect: () => toggleComplete(task) },
          { separator: true },
          { label: 'Delete', icon: Trash2, destructive: true, onSelect: () => setConfirmOpen(true) },
        ]}
      />
      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => {
          setConfirmOpen(false);
          remove(task.id);
        }}
        title="Delete task?"
        description={
          <>
            <span className="font-medium text-foreground">“{task.title}”</span> will be permanently deleted along with its subtasks.
          </>
        }
      />
    </li>
  );
}

export const TaskItem = memo(TaskItemBase);
