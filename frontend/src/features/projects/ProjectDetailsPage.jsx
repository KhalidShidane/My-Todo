import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { CalendarClock, CircleCheck, ListTodo, Pencil, Trash2, TriangleAlert } from 'lucide-react';
import { Badge, Button, Card, Progress, Skeleton } from '@/components/ui';
import { PageHeader } from '@/components/common/PageHeader';
import { ProjectStatusBadge } from '@/components/common/Badges';
import { StatCard } from '@/components/common/StatCard';
import { NotFoundPage } from '@/features/errors/ErrorPages';
import { TaskFilters } from '@/features/tasks/components/TaskFilters';
import { TaskList } from '@/features/tasks/components/TaskList';
import { projectProgress, queryTasks } from '@/features/tasks/taskQueries';
import { useTaskUrlParams } from '@/features/tasks/useTaskUrlParams';
import { selectWorkspaceReady } from '@/state/workspaceSlice';
import { formatDate } from '@/lib/dates';
import { DeleteProjectDialog, isProjectOverdue } from './ProjectCard';
import { ProjectFormDialog } from './ProjectFormDialog';

export function ProjectDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const ready = useSelector(selectWorkspaceReady);
  const project = useSelector((s) => s.projects.find((p) => p.id === id));
  const tasks = useSelector((s) => s.tasks);
  const { dateFormat } = useSelector((s) => s.settings);
  const { params, setParam, clearAll } = useTaskUrlParams();
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const projectTasks = useMemo(() => queryTasks(tasks, { ...params, projectId: id }), [tasks, params, id]);

  if (!ready) return <Skeleton className="h-96" />;
  if (!project) return <NotFoundPage title="Project not found" description="This project doesn't exist or was deleted." />;

  const progress = projectProgress(tasks, id);
  const overdue = isProjectOverdue(project);

  return (
    <>
      <PageHeader
        title={project.name}
        breadcrumbs={[{ label: 'Projects', to: '/projects' }, { label: project.name }]}
        description={project.description || undefined}
        actions={
          <>
            <Button variant="outline" onClick={() => setEditOpen(true)}>
              <Pencil /> Edit
            </Button>
            <Button variant="outline" className="text-destructive-text hover:bg-destructive-soft" onClick={() => setDeleteOpen(true)}>
              <Trash2 /> Delete
            </Button>
          </>
        }
      />

      <Card className="mb-6 p-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="size-3 rounded" style={{ backgroundColor: project.color }} aria-hidden="true" />
          <ProjectStatusBadge status={project.status} />
          {overdue && <Badge variant="destructive">Overdue</Badge>}
          <span className="ml-auto inline-flex items-center gap-1.5 text-small text-muted-foreground">
            <CalendarClock className="size-4" aria-hidden="true" />
            {project.startDate && `${formatDate(project.startDate, dateFormat)} → `}
            {project.deadline ? formatDate(project.deadline, dateFormat) : 'No deadline'}
          </span>
        </div>
        <div className="mt-5 flex items-end justify-between">
          <p className="text-stat text-foreground">{progress.percent}%</p>
          <p className="text-small text-muted-foreground">{progress.totalTasks === 0 ? 'No tasks yet' : `${progress.completedTasks} of ${progress.totalTasks} tasks completed`}</p>
        </div>
        <Progress value={progress.percent} label="Project progress" color={project.color} className="mt-2" />
      </Card>

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label="Total" value={progress.totalTasks} icon={ListTodo} tone="primary" />
        <StatCard label="Open" value={progress.openTasks} icon={CalendarClock} />
        <StatCard label="Completed" value={progress.completedTasks} icon={CircleCheck} tone="success" />
        <StatCard label="Overdue" value={progress.overdueTasks} icon={TriangleAlert} tone={progress.overdueTasks ? 'destructive' : 'neutral'} />
      </div>

      <TaskFilters params={params} setParam={setParam} clearAll={clearAll} resultCount={projectTasks.length} hide={['project']} />
      <TaskList
        tasks={projectTasks}
        showProject={false}
        label={`${project.name} tasks`}
        empty={{ icon: ListTodo, title: progress.totalTasks ? 'No tasks match your filters' : 'No tasks in this project', description: progress.totalTasks ? 'Clear the filters to see all project tasks.' : 'Create tasks from My Tasks and assign them to this project.' }}
      />

      <ProjectFormDialog open={editOpen} project={project} onClose={() => setEditOpen(false)} />
      <DeleteProjectDialog project={project} open={deleteOpen} onClose={() => setDeleteOpen(false)} onDeleted={() => navigate('/projects')} />
    </>
  );
}
