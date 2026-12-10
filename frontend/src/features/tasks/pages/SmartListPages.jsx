import { useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { CalendarCheck, CalendarClock, CircleCheck, FolderKanban, PartyPopper, Search, SearchX, TriangleAlert } from 'lucide-react';
import { Card, EmptyState, Input, Select } from '@/components/ui';
import { PageHeader } from '@/components/common/PageHeader';
import { selectWorkspaceReady } from '@/state/workspaceSlice';
import { PRIORITIES, PRIORITY_LABELS } from '@/lib/constants';
import { addDays, endOfDay, formatDayHeading, formatLongDate, formatRelativeDay, fromDateKey, startOfDay, toDate, toDateKey } from '@/lib/dates';
import { matchesQuery, pluralize } from '@/lib/format';
import { TaskList, TaskListSkeleton } from '../components/TaskList';
import { groupByDay, isOpen, queryTasks, sortTasks } from '../taskQueries';

function DayGroup({ dateKey, count, children, tone }) {
  const date = fromDateKey(dateKey);
  return (
    <section aria-label={formatDayHeading(date)} className="mb-6">
      <h2 className="mb-2 flex items-baseline gap-2 px-1 text-section-title text-foreground">
        <span className={tone}>{formatRelativeDay(date)}</span>
        {formatRelativeDay(date) !== formatDayHeading(date) && <span className="text-small font-normal text-muted-foreground">{formatDayHeading(date)}</span>}
        <span className="ml-auto text-small font-normal text-muted-foreground">{pluralize(count, 'item')}</span>
      </h2>
      {children}
    </section>
  );
}

// ---------------------------------------------------------------- Today
export function TodayPage() {
  const tasks = useSelector((s) => s.tasks);
  const ready = useSelector(selectWorkspaceReady);
  const now = new Date();
  const todayKey = toDateKey(now);
  const overdue = useMemo(() => queryTasks(tasks, { view: 'overdue' }).filter((t) => toDate(t.dueDate) < startOfDay(new Date())), [tasks]);
  const today = useMemo(() => queryTasks(tasks, { view: 'today', sort: 'dueDate' }), [tasks]);
  const completedToday = useMemo(() => sortTasks(tasks.filter((t) => t.completedAt && toDateKey(t.completedAt) === todayKey), '-completedAt'), [tasks, todayKey]);
  const total = today.length + completedToday.length;

  return (
    <>
      <PageHeader
        title="Today"
        description={`${formatLongDate(now)}${ready ? ` · ${completedToday.length} of ${total} done` : ''}`}
      />
      <div className="flex flex-col gap-6">
        {(overdue.length > 0 || !ready) && (
          <TaskList
            loading={!ready}
            label="Overdue tasks"
            title={
              <>
                <TriangleAlert className="size-4 text-destructive-text" aria-hidden="true" />
                Overdue <span className="font-normal text-muted-foreground">({overdue.length})</span>
              </>
            }
            tasks={overdue}
          />
        )}
        <TaskList
          loading={!ready}
          label="Due today"
          title={
            <>
              <CalendarClock className="size-4 text-muted-foreground" aria-hidden="true" />
              Due today <span className="font-normal text-muted-foreground">({today.length})</span>
            </>
          }
          tasks={today}
          empty={{ icon: PartyPopper, title: 'Nothing left for today', description: 'Enjoy the free time.' }}
        />
        {completedToday.length > 0 && (
          <TaskList
            label="Completed today"
            title={
              <>
                <CircleCheck className="size-4 text-success-text" aria-hidden="true" />
                Completed today <span className="font-normal text-muted-foreground">({completedToday.length})</span>
              </>
            }
            tasks={completedToday}
            showProject={false}
          />
        )}
      </div>
    </>
  );
}

function SearchAndPriority({ query, setQuery, priority, setPriority, extra }) {
  return (
    <div className="mb-5 flex flex-col gap-2 sm:flex-row">
      <Input icon={Search} type="search" aria-label="Search" placeholder="Search…" value={query} onChange={(e) => setQuery(e.target.value)} className="sm:max-w-xs sm:flex-1" />
      <Select
        aria-label="Filter by priority"
        value={priority}
        onChange={(e) => setPriority(e.target.value)}
        placeholder="All priorities"
        options={PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABELS[p] }))}
        className="sm:w-44"
      />
      {extra}
    </div>
  );
}

// ---------------------------------------------------------------- Upcoming
export function UpcomingPage() {
  const tasks = useSelector((s) => s.tasks);
  const projects = useSelector((s) => s.projects);
  const ready = useSelector(selectWorkspaceReady);
  const [query, setQuery] = useState('');
  const [priority, setPriority] = useState('');
  const [days, setDays] = useState('14');

  const groups = useMemo(() => {
    const now = new Date();
    const horizon = endOfDay(addDays(now, Number(days)));
    const inWindow = (iso) => iso && toDate(iso) > endOfDay(now) && toDate(iso) <= horizon;
    const upcomingTasks = tasks.filter(
      (t) => isOpen(t) && inWindow(t.dueDate) && (!priority || t.priority === priority) && (!query || matchesQuery(t.title, query) || matchesQuery(t.description, query)),
    );
    const deadlines = priority
      ? []
      : projects.filter((p) => !['completed', 'archived'].includes(p.status) && inWindow(p.deadline) && (!query || matchesQuery(p.name, query)));
    const byDay = new Map();
    for (const t of sortTasks(upcomingTasks, 'dueDate')) {
      const key = toDateKey(t.dueDate);
      if (!byDay.has(key)) byDay.set(key, { tasks: [], projects: [] });
      byDay.get(key).tasks.push(t);
    }
    for (const p of deadlines) {
      const key = toDateKey(p.deadline);
      if (!byDay.has(key)) byDay.set(key, { tasks: [], projects: [] });
      byDay.get(key).projects.push(p);
    }
    return [...byDay.entries()].sort(([a], [b]) => (a < b ? -1 : 1));
  }, [tasks, projects, query, priority, days]);

  return (
    <>
      <PageHeader title="Upcoming" description="Deadlines after today, grouped by day." />
      <SearchAndPriority
        query={query}
        setQuery={setQuery}
        priority={priority}
        setPriority={setPriority}
        extra={
          <Select
            aria-label="Time window"
            value={days}
            onChange={(e) => setDays(e.target.value)}
            options={[
              { value: '7', label: 'Next 7 days' },
              { value: '14', label: 'Next 14 days' },
              { value: '30', label: 'Next 30 days' },
            ]}
            className="sm:w-40"
          />
        }
      />
      {!ready ? (
        <Card>
          <TaskListSkeleton rows={5} />
        </Card>
      ) : groups.length === 0 ? (
        <Card>
          <EmptyState
            icon={query || priority ? SearchX : CalendarClock}
            title={query || priority ? 'No matching deadlines' : 'Nothing coming up'}
            description={query || priority ? 'Try another search or priority.' : `No tasks or project deadlines in the next ${days} days.`}
          />
        </Card>
      ) : (
        groups.map(([key, group]) => (
          <DayGroup key={key} dateKey={key} count={group.tasks.length + group.projects.length}>
            <Card className="overflow-hidden">
              {group.projects.map((p) => (
                <div key={p.id} className="flex items-center gap-3 border-b border-border bg-muted/40 px-5 py-2.5 text-sm last:border-0">
                  <FolderKanban className="size-4" style={{ color: p.color }} aria-hidden="true" />
                  <span className="font-medium text-foreground">{p.name}</span>
                  <span className="text-muted-foreground">· project deadline</span>
                </div>
              ))}
              {group.tasks.length > 0 && <TaskList bare tasks={group.tasks} label={`Tasks due ${key}`} />}
            </Card>
          </DayGroup>
        ))
      )}
    </>
  );
}

// ---------------------------------------------------------------- Completed
export function CompletedPage() {
  const tasks = useSelector((s) => s.tasks);
  const ready = useSelector(selectWorkspaceReady);
  const [query, setQuery] = useState('');
  const [priority, setPriority] = useState('');
  const [range, setRange] = useState('all');

  const groups = useMemo(() => {
    const since = range === 'all' ? null : startOfDay(addDays(new Date(), -Number(range)));
    const done = tasks.filter(
      (t) =>
        t.status === 'completed' &&
        (!since || toDate(t.completedAt) >= since) &&
        (!priority || t.priority === priority) &&
        (!query || matchesQuery(t.title, query) || matchesQuery(t.description, query)),
    );
    return groupByDay(sortTasks(done, '-completedAt'), 'completedAt', true);
  }, [tasks, query, priority, range]);
  const count = groups.reduce((n, g) => n + g.items.length, 0);

  return (
    <>
      <PageHeader title="Completed" description={ready ? `${pluralize(count, 'completed task')}. Reopen anything that needs another look.` : 'Your finished work.'} />
      <SearchAndPriority
        query={query}
        setQuery={setQuery}
        priority={priority}
        setPriority={setPriority}
        extra={
          <Select
            aria-label="Completed within"
            value={range}
            onChange={(e) => setRange(e.target.value)}
            options={[
              { value: 'all', label: 'All time' },
              { value: '7', label: 'Last 7 days' },
              { value: '30', label: 'Last 30 days' },
            ]}
            className="sm:w-40"
          />
        }
      />
      {!ready ? (
        <Card>
          <TaskListSkeleton rows={5} />
        </Card>
      ) : groups.length === 0 ? (
        <Card>
          <EmptyState
            icon={query || priority || range !== 'all' ? SearchX : CalendarCheck}
            title={query || priority || range !== 'all' ? 'No matching completed tasks' : 'No completed tasks yet'}
            description="Tasks you complete will be listed here by completion date."
          />
        </Card>
      ) : (
        groups.map((g) => (
          <DayGroup key={g.key} dateKey={g.key} count={g.items.length} tone="text-foreground">
            <TaskList tasks={g.items} label={`Completed ${g.key}`} />
          </DayGroup>
        ))
      )}
    </>
  );
}
