import { Card, EmptyState, Skeleton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { TaskItem } from './TaskItem';

export function TaskListSkeleton({ rows = 4 }) {
  return (
    <ul aria-hidden="true" className="divide-y divide-border">
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className="flex items-start gap-3 px-5 py-3.5">
          <Skeleton className="size-5 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-3 w-1/3" />
          </div>
        </li>
      ))}
    </ul>
  );
}

/**
 * @param {{ tasks: Array, loading?: boolean, empty?: { icon, title, description, action }, title?: React.ReactNode,
 *   headerAction?: React.ReactNode, showProject?: boolean, bare?: boolean, label?: string }} props
 */
export function TaskList({ tasks, loading, empty, title, headerAction, showProject, bare = false, label, className, selectable = false, selectedIds = [], onSelect }) {
  const content = loading ? (
    <TaskListSkeleton />
  ) : tasks.length === 0 ? (
    empty ? <EmptyState compact {...empty} /> : null
  ) : (
    <ul className="divide-y divide-border" aria-label={label}>
      {tasks.map((task) => (
        <TaskItem key={task.id} task={task} showProject={showProject} selectable={selectable} selected={selectedIds.includes(task.id)} onSelect={onSelect} />
      ))}
    </ul>
  );

  if (bare) return <div className={className}>{content}</div>;
  return (
    <Card className={cn('overflow-hidden', className)}>
      {title && (
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-5">
          <h2 className="flex items-center gap-2 text-section-title text-foreground">{title}</h2>
          {headerAction}
        </div>
      )}
      {content}
    </Card>
  );
}
