import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { Activity, CalendarClock, CircleCheck, Clock, Copy, FolderKanban, GraduationCap, Hash, Pencil, RotateCcw, Trash2 } from 'lucide-react';
import { Badge, Button, Card, Checkbox, ColorChip, EmptyState, Progress, Skeleton } from '@/components/ui';
import { PageHeader } from '@/components/common/PageHeader';
import { PriorityBadge, StatusBadge } from '@/components/common/Badges';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { NotFoundPage } from '@/features/errors/ErrorPages';
import { selectWorkspaceReady } from '@/state/workspaceSlice';
import { formatDate, formatTime } from '@/lib/dates';
import { percent } from '@/lib/format';
import { subtaskToggled } from '../tasksSlice';
import { isOverdue } from '../taskQueries';
import { useTaskActions } from '../useTaskActions';
import { apiClient } from '@/services/apiClient';
import { toastShown } from '@/state/toastSlice';
import { loadWorkspace, workspaceReset } from '@/state/workspaceSlice';

function Meta({ icon: Icon, label, children }) {
  return (
    <div className="flex items-start gap-3 py-3">
      <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <dt className="w-24 shrink-0 text-small text-muted-foreground">{label}</dt>
      <dd className="min-w-0 flex-1 text-sm text-foreground">{children}</dd>
    </div>
  );
}

export function TaskDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const ready = useSelector(selectWorkspaceReady);
  const task = useSelector((s) => s.tasks.find((t) => t.id === id));
  const project = useSelector((s) => s.projects.find((p) => p.id === task?.projectId));
  const { dateFormat, timeFormat } = useSelector((s) => s.settings);
  const { toggleComplete, edit, remove } = useTaskActions();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [activity, setActivity] = useState([]);
  const [dependencies, setDependencies] = useState([]);
  useEffect(() => {
    if (!task) return;
    Promise.all([apiClient.get(`/tasks/${id}/activity`, { params: { limit: 100 } }), apiClient.get(`/tasks/${id}/dependencies`)]).then(([history, deps]) => {
      setActivity(history.data.data); setDependencies(deps.data.data);
    }).catch(() => { setActivity([]); setDependencies([]); });
  }, [id, task]);

  if (!ready) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-80" />
        <Skeleton className="h-64" />
      </div>
    );
  }
  if (!task) return <NotFoundPage title="Task not found" description="This task doesn't exist or was deleted." />;

  const done = task.status === 'completed';
  const subDone = task.subtasks.filter((s) => s.isCompleted).length;
  const fmt = (iso) => `${formatDate(iso, dateFormat)}, ${formatTime(iso, timeFormat)}`;

  return (
    <>
      <PageHeader
        title={task.title}
        documentTitle={task.title}
        breadcrumbs={[{ label: 'My Tasks', to: '/tasks' }, { label: 'Task details' }]}
        actions={
          <>
            {task.studyLink && (
              <Link to={`/study-planner/${task.studyLink.planId}?tab=schedule&session=${task.studyLink.sessionId}`} className="inline-flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium text-primary-text hover:bg-primary-soft">
                <GraduationCap className="size-4" aria-hidden="true" /> View in study plan
              </Link>
            )}
            <Button variant={done ? 'outline' : 'primary'} onClick={() => toggleComplete(task)}>
              {done ? (
                <>
                  <RotateCcw /> Reopen
                </>
              ) : (
                <>
                  <CircleCheck /> Mark complete
                </>
              )}
            </Button>
            <Button variant="outline" onClick={() => edit(task.id)}>
              <Pencil /> Edit
            </Button>
            <Button variant="outline" onClick={async () => { try { await apiClient.post(`/tasks/${task.id}/duplicate`); dispatch(workspaceReset()); await dispatch(loadWorkspace()).unwrap(); dispatch(toastShown({ title: 'Task duplicated', variant: 'success' })); navigate('/tasks'); } catch { dispatch(toastShown({ title: 'Could not duplicate task', variant: 'destructive' })); } }}>
              <Copy /> Duplicate
            </Button>
            <Button variant="ghost" size="icon" aria-label="Delete task" onClick={() => setConfirmOpen(true)}>
              <Trash2 />
            </Button>
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          <Card className="p-5">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={task.status} />
              <PriorityBadge priority={task.priority} />
              {isOverdue(task) && <Badge variant="destructive">Overdue</Badge>}
            </div>
            <h2 className="mt-5 text-label text-muted-foreground">Description</h2>
            {task.description ? (
              <p className="mt-1.5 text-body whitespace-pre-wrap text-foreground">{task.description}</p>
            ) : (
              <p className="mt-1.5 text-body text-muted-foreground italic">No description.</p>
            )}
          </Card>

          <Card className="p-5">
            <h2 className="text-section-title">Notes</h2>
            <p className="mt-2 whitespace-pre-wrap text-body text-foreground">{task.notes || <span className="text-muted-foreground italic">No notes yet.</span>}</p>
          </Card>

          <Card className="p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-section-title">Subtasks</h2>
              <span className="text-small text-muted-foreground tabular">
                {subDone} of {task.subtasks.length} done
              </span>
            </div>
            {task.subtasks.length === 0 ? (
              <EmptyState compact title="No subtasks" description="Break the work into steps from the edit dialog." action={<Button variant="outline" size="sm" onClick={() => edit(task.id)}>Add subtasks</Button>} />
            ) : (
              <>
                <Progress value={percent(subDone, task.subtasks.length)} label="Subtask progress" size="sm" className="mt-3" />
                <ul className="mt-4 flex flex-col gap-2.5">
                  {task.subtasks.map((s) => (
                    <li key={s.id}>
                      <Checkbox
                        id={`sub-${s.id}`}
                        checked={s.isCompleted}
                        onChange={() => dispatch(subtaskToggled({ taskId: task.id, subtaskId: s.id }))}
                        label={<span className={s.isCompleted ? 'text-muted-foreground line-through' : ''}>{s.title}</span>}
                      />
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Card>
          {task.checklist?.length > 0 && <Card className="p-5">
            <h2 className="text-section-title">Checklist</h2>
            <ul className="mt-3 flex flex-col gap-2">{task.checklist.map((item, index) => <li key={`${item.title}-${index}`}><Checkbox id={`check-${index}`} checked={item.isCompleted} onChange={() => dispatch({ type: 'tasks/taskUpdated', payload: { id: task.id, changes: { checklist: task.checklist.map((entry, i) => i === index ? { ...entry, isCompleted: !entry.isCompleted } : entry) } } })} label={item.title} /></li>)}</ul>
          </Card>}
          <Card className="p-5">
            <h2 className="flex items-center gap-2 text-section-title"><Activity className="size-4" /> Activity history</h2>
            {activity.length ? <ol className="mt-3 space-y-2">{activity.map((item) => <li key={item._id ?? item.id} className="flex flex-wrap justify-between gap-2 border-t border-border pt-2 text-sm"><span className="capitalize text-foreground">{item.action.replaceAll('_', ' ')}</span><time className="text-small text-muted-foreground">{formatDate(item.createdAt, dateFormat)} {formatTime(item.createdAt, timeFormat)}</time></li>)}</ol> : <p className="mt-2 text-small text-muted-foreground">No activity recorded yet.</p>}
          </Card>
        </div>

        <Card as="aside" className="h-fit px-5 py-2" aria-label="Task details">
          <dl className="divide-y divide-border">
            <Meta icon={CalendarClock} label="Due">
              {task.dueDate ? (
                <span className={isOverdue(task) ? 'font-medium text-destructive-text' : ''}>
                  {formatDate(task.dueDate, dateFormat)}
                  {task.allDay ? ' · All day' : `, ${formatTime(task.dueDate, timeFormat)}`}
                </span>
              ) : (
                <span className="text-muted-foreground">No due date</span>
              )}
            </Meta>
            <Meta icon={FolderKanban} label="Project">
              {project ? (
                <Link to={`/projects/${project.id}`} className="hover:underline">
                  <ColorChip color={project.color}>{project.name}</ColorChip>
                </Link>
              ) : (
                <span className="text-muted-foreground">None</span>
              )}
            </Meta>
            <Meta icon={Hash} label="Tags">
              {task.tags.length ? (
                <span className="flex flex-wrap gap-1.5">
                  {task.tags.map((t) => (
                    <Badge key={t} variant="outline">
                      #{t}
                    </Badge>
                  ))}
                </span>
              ) : (
                <span className="text-muted-foreground">None</span>
              )}
            </Meta>
            <Meta icon={Clock} label="Created">
              {fmt(task.createdAt)}
            </Meta>
            <Meta icon={Clock} label="Updated">
              {fmt(task.updatedAt)}
            </Meta>
            {task.completedAt && (
              <Meta icon={CircleCheck} label="Completed">
                {fmt(task.completedAt)}
              </Meta>
            )}
            {task.recurrence?.frequency && <Meta icon={RotateCcw} label="Repeats">{task.recurrence.frequency}{task.recurrence.interval > 1 ? ` · every ${task.recurrence.interval}` : ''}</Meta>}
            {dependencies.length > 0 && <Meta icon={Activity} label="Depends on"><ul className="space-y-1">{dependencies.map((dependency) => <li key={dependency.id ?? dependency._id}><Link to={`/tasks/${dependency.id ?? dependency._id}`} className="hover:underline">{dependency.title}</Link><span className="ml-2 text-xs text-muted-foreground">{dependency.status}</span></li>)}</ul></Meta>}
          </dl>
        </Card>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => {
          setConfirmOpen(false);
          remove(task.id);
          navigate('/tasks');
        }}
        title="Delete task?"
        description="This task and its subtasks will be permanently deleted."
      />
    </>
  );
}
