import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { CalendarClock, Ellipsis, Pencil, Trash2 } from 'lucide-react';
import { Badge, Button, Card, DropdownMenu, Progress } from '@/components/ui';
import { ProjectStatusBadge } from '@/components/common/Badges';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { projectProgress } from '@/features/tasks/taskQueries';
import { formatDate, toDate } from '@/lib/dates';
import { pluralize } from '@/lib/format';
import { toastShown } from '@/state/toastSlice';
import { projectDeleted } from './projectsSlice';

export const isProjectOverdue = (p) => Boolean(p.deadline) && !['completed', 'archived'].includes(p.status) && toDate(p.deadline) < new Date();

/** Delete flow shared by the card and the details page (BR-08: unassign or delete tasks). */
export function DeleteProjectDialog({ project, open, onClose, onDeleted }) {
  const dispatch = useDispatch();
  const taskCount = useSelector((s) => s.tasks.filter((t) => t.projectId === project.id).length);
  return (
    <ConfirmDialog
      open={open}
      onClose={onClose}
      title={`Delete “${project.name}”?`}
      description={`This project has ${pluralize(taskCount, 'task')}. Choose what happens to them.`}
      confirmLabel="Delete project"
      choices={[
        { value: 'unassign', label: 'Keep the tasks', description: 'Tasks stay in My Tasks without a project.' },
        { value: 'delete', label: `Delete ${pluralize(taskCount, 'task')}`, description: 'Tasks are permanently deleted with the project.' },
      ]}
      onConfirm={(taskStrategy) => {
        dispatch(projectDeleted({ id: project.id, taskStrategy }));
        dispatch(toastShown({ title: 'Project deleted', description: taskStrategy === 'delete' ? `${project.name} and its tasks were deleted.` : `${project.name} was deleted. Its tasks were kept.` }));
        onClose();
        onDeleted?.();
      }}
    />
  );
}

export function ProjectCard({ project, onEdit }) {
  const tasks = useSelector((s) => s.tasks);
  const { dateFormat } = useSelector((s) => s.settings);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const progress = projectProgress(tasks, project.id);
  const overdue = isProjectOverdue(project);

  return (
    <Card as="article" className="group relative flex flex-col p-5 transition-[box-shadow,border-color] hover:border-input hover:shadow-sm">
      <div className="flex items-start gap-3">
        <span className="mt-1 size-3 shrink-0 rounded" style={{ backgroundColor: project.color }} aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <h3 className="text-section-title text-foreground">{project.name}</h3>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <ProjectStatusBadge status={project.status} />
            {overdue && <Badge variant="destructive">Overdue</Badge>}
          </div>
        </div>
        <DropdownMenu
          className="relative z-10"
          widthClass="w-40"
          trigger={(props) => (
            <button type="button" {...props} aria-label={`Actions for ${project.name}`} className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground">
              <Ellipsis className="size-4" />
            </button>
          )}
          items={[
            { label: 'Edit', icon: Pencil, onSelect: () => onEdit(project) },
            { label: 'Delete', icon: Trash2, destructive: true, onSelect: () => setDeleteOpen(true) },
          ]}
        />
      </div>
      <p className="mt-3 line-clamp-2 min-h-10 text-body text-muted-foreground">{project.description || 'No description.'}</p>
      <div className="mt-4">
        <div className="mb-1.5 flex justify-between text-small">
          <span className="text-muted-foreground">
            {progress.completedTasks} of {pluralize(progress.totalTasks, 'task')} completed
          </span>
          <span className="font-medium text-foreground tabular">{progress.percent}%</span>
        </div>
        <Progress value={progress.percent} label={`${project.name} progress`} color={project.color} size="sm" />
      </div>
      <div className="mt-4 flex items-center justify-between border-t border-border pt-3 text-small text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <CalendarClock className="size-3.5" aria-hidden="true" />
          {project.deadline ? (
            <span className={overdue ? 'font-medium text-destructive-text' : ''}>Due {formatDate(project.deadline, dateFormat)}</span>
          ) : (
            'No deadline'
          )}
        </span>
        <span>{pluralize(progress.openTasks, 'open task')}</span>
      </div>
      <div className="relative z-10 mt-3">
        <Button variant="outline" size="sm" className="w-full text-destructive-text hover:bg-destructive-soft" aria-label={`Delete ${project.name}`} onClick={() => setDeleteOpen(true)}>
          <Trash2 /> Delete project
        </Button>
      </div>
      <DeleteProjectDialog project={project} open={deleteOpen} onClose={() => setDeleteOpen(false)} />
    </Card>
  );
}
