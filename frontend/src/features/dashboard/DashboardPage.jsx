import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { CalendarClock, CircleCheck, Clock, Flame, FolderKanban, ListTodo, PartyPopper, Sun, TriangleAlert } from 'lucide-react';
import { Card, Progress, Skeleton } from '@/components/ui';
import { PageHeader } from '@/components/common/PageHeader';
import { StatCard } from '@/components/common/StatCard';
import { PriorityIcon } from '@/components/common/Badges';
import { ChartCard } from '@/components/charts/ChartCard';
import { CompletionRateBars, CreatedCompletedBars, PriorityDonut } from '@/components/charts/Charts';
import { TaskList } from '@/features/tasks/components/TaskList';
import { currentStreak, isOpen, priorityDistribution, productivitySeries, queryTasks, selectTaskStats, sortTasks } from '@/features/tasks/taskQueries';
import { selectWorkspaceReady } from '@/state/workspaceSlice';
import { addDays, endOfDay, formatLongDate, formatRelativeDay, greeting, toDate } from '@/lib/dates';
import { PRIORITY_LABELS } from '@/lib/constants';
import { percent, pluralize } from '@/lib/format';

function UpcomingDeadlines({ tasks, projects, loading, dateFormat }) {
  const now = new Date();
  const horizon = endOfDay(addDays(now, 7));
  const items = [
    ...tasks.filter((t) => isOpen(t) && t.dueDate && toDate(t.dueDate) > now && toDate(t.dueDate) <= horizon).map((t) => ({ id: t.id, type: 'task', title: t.title, date: t.dueDate, priority: t.priority, to: `/tasks/${t.id}` })),
    ...projects.filter((p) => p.deadline && !['completed', 'archived'].includes(p.status) && toDate(p.deadline) > now && toDate(p.deadline) <= horizon).map((p) => ({ id: p.id, type: 'project', title: p.name, date: p.deadline, color: p.color, to: `/projects/${p.id}` })),
  ]
    .sort((a, b) => toDate(a.date) - toDate(b.date))
    .slice(0, 5);

  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between border-b border-border px-5 py-3">
        <h2 className="flex items-center gap-2 text-section-title">
          <CalendarClock className="size-4 text-muted-foreground" aria-hidden="true" /> Upcoming deadlines
        </h2>
        <Link to="/upcoming" className="text-small font-medium text-primary-text hover:underline">
          View all
        </Link>
      </div>
      {loading ? (
        <div className="space-y-3 p-5">
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      ) : items.length === 0 ? (
        <p className="px-5 py-8 text-center text-small text-muted-foreground">Nothing due in the next 7 days.</p>
      ) : (
        <ul className="divide-y divide-border">
          {items.map((item) => (
            <li key={`${item.type}-${item.id}`}>
              <Link to={item.to} className="flex items-center gap-3 px-5 py-3 hover:bg-muted/50">
                {item.type === 'task' ? (
                  <PriorityIcon priority={item.priority} className="size-4 shrink-0" />
                ) : (
                  <FolderKanban className="size-4 shrink-0" style={{ color: item.color }} aria-hidden="true" />
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-foreground">{item.title}</span>
                  <span className="text-xs text-muted-foreground">{item.type === 'task' ? `${PRIORITY_LABELS[item.priority]} priority` : 'Project deadline'}</span>
                </span>
                <span className="shrink-0 text-xs font-medium text-muted-foreground">{formatRelativeDay(item.date, dateFormat)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function DashboardPage() {
  const user = useSelector((s) => s.auth.user);
  const tasks = useSelector((s) => s.tasks);
  const projects = useSelector((s) => s.projects);
  const { dateFormat, weekStartsOn } = useSelector((s) => s.settings);
  const ready = useSelector(selectWorkspaceReady);
  const stats = useSelector(selectTaskStats);
  const loading = !ready;

  const todayTasks = useMemo(() => queryTasks(tasks, { view: 'today', sort: 'dueDate' }).slice(0, 10), [tasks]);
  const upcomingTasks = useMemo(() => queryTasks(tasks, { view: 'upcoming', sort: 'dueDate' }).slice(0, 5), [tasks]);
  const recentlyCompleted = useMemo(() => sortTasks(tasks.filter((t) => t.status === 'completed'), '-completedAt').slice(0, 5), [tasks]);
  const weekly = useMemo(() => productivitySeries(tasks, 'day', 7, weekStartsOn), [tasks, weekStartsOn]);
  const completionRates = useMemo(() => productivitySeries(tasks, 'week', 8, weekStartsOn).map((p) => ({ ...p, rate: p.created ? Math.min(100, Math.round(p.completed * 100 / p.created)) : 0 })), [tasks, weekStartsOn]);
  const priorities = useMemo(() => priorityDistribution(tasks.filter(isOpen)), [tasks]);
  const streak = useMemo(() => currentStreak(tasks), [tasks]);
  const weekTotals = weekly.reduce((acc, d) => ({ created: acc.created + d.created, completed: acc.completed + d.completed }), { created: 0, completed: 0 });
  const firstName = user?.name?.split(' ')[0] ?? 'there';

  return (
    <>
      <PageHeader
        documentTitle="Dashboard"
        title={`${greeting()}, ${firstName}`}
        description={
          <>
            {formatLongDate(new Date())}
            {ready && (
              <>
                {' · '}
                {stats.dueToday === 0 ? 'Nothing due today' : `${pluralize(stats.dueToday, 'task')} due today`}
              </>
            )}
          </>
        }
      />

      <section aria-label="Task statistics" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard label="Total tasks" value={stats.total} icon={ListTodo} tone="primary" to="/tasks" loading={loading} hint={`${stats.open} open`} />
        <StatCard label="Completed" value={stats.completed} icon={CircleCheck} tone="success" to="/completed" loading={loading} hint={`${stats.completionRate}% completion rate`} />
        <StatCard label="Pending" value={stats.todo} icon={Clock} tone="neutral" to="/tasks?status=todo" loading={loading} hint={`${stats.inProgress} in progress`} />
        <StatCard label="Overdue" value={stats.overdue} icon={TriangleAlert} tone={stats.overdue ? 'destructive' : 'neutral'} to="/tasks?due=overdue" loading={loading} hint={stats.overdue ? 'Needs attention' : 'All on track'} />
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-6 lg:col-span-2">
          <TaskList
            title={
              <>
                <Sun className="size-4 text-muted-foreground" aria-hidden="true" /> Today’s tasks
              </>
            }
            headerAction={
              <Link to="/today" className="text-small font-medium text-primary-text hover:underline">
                View all
              </Link>
            }
            tasks={todayTasks}
            loading={loading}
            label="Today's tasks"
            empty={{ icon: PartyPopper, title: 'Nothing due today', description: 'Enjoy the space, or pull something forward from Upcoming.' }}
          />

          <ChartCard
            title="Weekly productivity"
            description="Tasks created and completed over the last 7 days"
            loading={loading}
            summary={`${weekTotals.completed} completed and ${weekTotals.created} created in the last 7 days.`}
            table={{ columns: ['Day', 'Completed', 'Created'], rows: weekly.map((d) => [d.label, d.completed, d.created]) }}
          >
            <CreatedCompletedBars data={weekly} />
          </ChartCard>

          <div className="grid gap-6 md:grid-cols-2">
            <TaskList
              title="Upcoming tasks"
              headerAction={
                <Link to="/upcoming" className="text-small font-medium text-primary-text hover:underline">
                  View all
                </Link>
              }
              tasks={upcomingTasks}
              loading={loading}
              showProject={false}
              label="Upcoming tasks"
              empty={{ icon: CalendarClock, title: 'No upcoming tasks', description: 'Tasks due in the next 7 days appear here.' }}
            />
            <TaskList
              title="Recently completed"
              headerAction={
                <Link to="/completed" className="text-small font-medium text-primary-text hover:underline">
                  View all
                </Link>
              }
              tasks={recentlyCompleted}
              loading={loading}
              showProject={false}
              label="Recently completed tasks"
              empty={{ icon: CircleCheck, title: 'No completed tasks yet', description: 'Completed tasks will show up here.' }}
            />
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <Card className="p-5">
            <h2 className="text-section-title">Productivity overview</h2>
            {loading ? (
              <Skeleton className="mt-4 h-28" />
            ) : (
              <>
                <div className="mt-4 flex items-end justify-between">
                  <div>
                    <p className="text-stat text-foreground">{stats.completionRate}%</p>
                    <p className="text-small text-muted-foreground">Overall completion rate</p>
                  </div>
                  <div className="flex items-center gap-1.5 rounded-lg bg-warning-soft px-2.5 py-1.5 text-sm font-medium text-warning-text">
                    <Flame className="size-4" aria-hidden="true" /> {pluralize(streak, 'day')} streak
                  </div>
                </div>
                <Progress value={stats.completionRate} label="Overall completion rate" className="mt-4" />
                <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-border pt-4">
                  <div>
                    <dt className="text-small text-muted-foreground">Completed this week</dt>
                    <dd className="text-lg font-semibold text-foreground tabular">{stats.completedThisWeek}</dd>
                  </div>
                  <div>
                    <dt className="text-small text-muted-foreground">Weekly progress</dt>
                    <dd className="text-lg font-semibold text-foreground tabular">{percent(weekTotals.completed, weekTotals.created)}%</dd>
                  </div>
                </dl>
              </>
            )}
          </Card>

          <UpcomingDeadlines tasks={tasks} projects={projects} loading={loading} dateFormat={dateFormat} />

          <ChartCard
            title="Open tasks by priority"
            loading={loading}
            height={200}
            summary={priorities.map((p) => `${PRIORITY_LABELS[p.key]}: ${p.count}`).join(', ')}
            table={{ columns: ['Priority', 'Open tasks'], rows: priorities.map((p) => [PRIORITY_LABELS[p.key], p.count]) }}
          >
            <PriorityDonut data={priorities} />
          </ChartCard>

          <ChartCard
            title="Task completion"
            description="Weekly completion rate, last 8 weeks"
            loading={loading}
            height={180}
            summary={`Latest week: ${completionRates.at(-1)?.rate ?? 0}% of created tasks completed.`}
            table={{ columns: ['Week of', 'Completion rate'], rows: completionRates.map((r) => [r.label, `${r.rate}%`]) }}
          >
            <CompletionRateBars data={completionRates} />
          </ChartCard>
        </div>
      </div>
    </>
  );
}
