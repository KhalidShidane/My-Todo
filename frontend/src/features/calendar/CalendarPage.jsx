import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { CalendarDays, ChevronLeft, ChevronRight, FolderKanban } from 'lucide-react';
import { Button, Card, EmptyState, SegmentedControl, Skeleton } from '@/components/ui';
import { PageHeader } from '@/components/common/PageHeader';
import { PriorityIcon } from '@/components/common/Badges';
import { isOverdue, sortTasks } from '@/features/tasks/taskQueries';
import { selectWorkspaceReady } from '@/state/workspaceSlice';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import {
  addDays,
  addMonths,
  formatDayHeading,
  formatMonthYear,
  formatRelativeDay,
  formatTime,
  fromDateKey,
  isSameMonth,
  isToday,
  monthGrid,
  toDate,
  toDateKey,
  weekDays,
  weekdayLabels,
} from '@/lib/dates';
import { cn } from '@/lib/cn';

const VIEWS = [
  { value: 'month', label: 'Month' },
  { value: 'week', label: 'Week' },
  { value: 'day', label: 'Day' },
];

/** Calendar items keyed by local date: tasks by due date + project deadlines. */
function useCalendarItems() {
  const tasks = useSelector((s) => s.tasks);
  const projects = useSelector((s) => s.projects);
  return useMemo(() => {
    const map = new Map();
    const push = (key, item) => {
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(item);
    };
    for (const t of sortTasks(tasks.filter((x) => x.dueDate), 'dueDate')) {
      push(toDateKey(t.dueDate), { type: 'task', task: t, color: null });
    }
    for (const p of projects.filter((x) => x.deadline && x.status !== 'archived')) {
      push(toDateKey(p.deadline), { type: 'project', project: p, color: p.color });
    }
    return map;
  }, [tasks, projects]);
}

function ItemChip({ item, timeFormat, compact = false }) {
  const navigate = useNavigate();
  if (item.type === 'project') {
    return (
      <button
        type="button"
        onClick={() => navigate(`/projects/${item.project.id}`)}
        className="flex w-full items-center gap-1.5 truncate rounded-md border border-dashed border-border px-1.5 py-0.5 text-left text-[11px] font-medium text-foreground hover:bg-accent"
        title={`Project deadline: ${item.project.name}`}
      >
        <FolderKanban className="size-3 shrink-0" style={{ color: item.color }} aria-hidden="true" />
        <span className="truncate">{item.project.name}</span>
      </button>
    );
  }
  const { task } = item;
  const done = task.status === 'completed';
  return (
    <button
      type="button"
      onClick={() => navigate(`/tasks/${task.id}`)}
      title={task.title}
      className={cn(
        'flex w-full items-center gap-1.5 rounded-md bg-muted px-1.5 py-0.5 text-left text-[11px] text-foreground hover:bg-accent',
        done && 'text-muted-foreground line-through',
        isOverdue(task) && 'bg-destructive-soft text-destructive-text',
      )}
    >
      <span className="h-3 w-0.5 shrink-0 rounded-full" style={{ backgroundColor: item.color ?? 'var(--input)' }} aria-hidden="true" />
      <PriorityIcon priority={task.priority} className="size-3 shrink-0" />
      {!compact && !task.allDay && <span className="shrink-0 text-muted-foreground tabular">{formatTime(task.dueDate, timeFormat)}</span>}
      <span className="truncate">{task.title}</span>
    </button>
  );
}

function MonthView({ date, items, weekStartsOn, timeFormat, onOpenDay }) {
  const days = monthGrid(date, weekStartsOn);
  return (
    <Card className="overflow-hidden">
      <div className="grid grid-cols-7 border-b border-border bg-muted/50">
        {weekdayLabels(weekStartsOn).map((d) => (
          <div key={d} className="px-2 py-2 text-center text-xs font-medium text-muted-foreground">
            {d}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7 grid-rows-6">
        {days.map((day) => {
          const key = toDateKey(day);
          const dayItems = items.get(key) ?? [];
          const inMonth = isSameMonth(day, date);
          const today = isToday(day);
          return (
            <div
              key={key}
              className={cn('group relative flex min-h-28 flex-col gap-1 border-r border-b border-border p-1.5 [&:nth-child(7n)]:border-r-0', !inMonth && 'bg-muted/30')}
            >
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => onOpenDay(key)}
                  aria-label={`${formatDayHeading(day)}${dayItems.length ? `, ${dayItems.length} items` : ''}. Open day view`}
                  className={cn(
                    'flex size-7 items-center justify-center rounded-full text-xs font-medium tabular hover:bg-accent',
                    today ? 'bg-primary text-primary-foreground hover:bg-primary/90' : inMonth ? 'text-foreground' : 'text-muted-foreground',
                  )}
                  aria-current={today ? 'date' : undefined}
                >
                  {day.getDate()}
                </button>
              </div>
              <div className="flex flex-col gap-0.5">
                {dayItems.slice(0, 3).map((item) => (
                  <ItemChip key={item.type + (item.task?.id ?? item.project.id)} item={item} timeFormat={timeFormat} compact />
                ))}
                {dayItems.length > 3 && (
                  <button type="button" onClick={() => onOpenDay(key)} className="px-1.5 text-left text-[11px] font-medium text-muted-foreground hover:text-foreground">
                    +{dayItems.length - 3} more
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function WeekView({ date, items, weekStartsOn, timeFormat, onOpenDay }) {
  const days = weekDays(date, weekStartsOn);
  return (
    <Card className="scrollbar-thin overflow-x-auto">
      <div className="grid min-w-[760px] grid-cols-7 divide-x divide-border">
        {days.map((day) => {
          const key = toDateKey(day);
          const dayItems = items.get(key) ?? [];
          const allDay = dayItems.filter((i) => i.type === 'project' || i.task.allDay);
          const timed = dayItems.filter((i) => i.type === 'task' && !i.task.allDay);
          return (
            <div key={key} className={cn('flex min-h-80 flex-col', isToday(day) && 'bg-primary-soft/40')}>
              <button type="button" onClick={() => onOpenDay(key)} className="border-b border-border px-2 py-2.5 text-center hover:bg-accent" aria-current={isToday(day) ? 'date' : undefined}>
                <span className="block text-xs text-muted-foreground">{day.toLocaleDateString('en-US', { weekday: 'short' })}</span>
                <span className={cn('mx-auto mt-0.5 flex size-8 items-center justify-center rounded-full text-sm font-semibold tabular', isToday(day) ? 'bg-primary text-primary-foreground' : 'text-foreground')}>
                  {day.getDate()}
                </span>
              </button>
              <div className="flex flex-1 flex-col gap-1 p-1.5">
                {allDay.length > 0 && <span className="px-1 text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">All day</span>}
                {allDay.map((item) => (
                  <ItemChip key={item.type + (item.task?.id ?? item.project.id)} item={item} timeFormat={timeFormat} />
                ))}
                {timed.length > 0 && <span className="mt-1 px-1 text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">Scheduled</span>}
                {timed.map((item) => (
                  <ItemChip key={item.task.id} item={item} timeFormat={timeFormat} />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function DayView({ date, items, timeFormat }) {
  const key = toDateKey(date);
  const dayItems = items.get(key) ?? [];
  const allDay = dayItems.filter((i) => i.type === 'project' || i.task.allDay);
  const timed = dayItems.filter((i) => i.type === 'task' && !i.task.allDay);
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between border-b border-border px-5 py-3">
        <h2 className="text-section-title">{formatDayHeading(date)}</h2>
      </div>
      {dayItems.length === 0 ? (
        <EmptyState compact icon={CalendarDays} title="Nothing scheduled" description="Add a task for this day to plan ahead." />
      ) : (
        <div className="divide-y divide-border">
          {allDay.length > 0 && (
            <div className="flex gap-4 px-5 py-4">
              <span className="w-16 shrink-0 pt-1 text-xs font-medium text-muted-foreground">All day</span>
              <div className="flex flex-1 flex-col gap-1.5">
                {allDay.map((item) => (
                  <ItemChip key={item.type + (item.task?.id ?? item.project.id)} item={item} timeFormat={timeFormat} />
                ))}
              </div>
            </div>
          )}
          {timed.map((item) => (
            <div key={item.task.id} className="flex gap-4 px-5 py-3">
              <span className="w-16 shrink-0 pt-1 text-xs font-medium text-muted-foreground tabular">{formatTime(item.task.dueDate, timeFormat)}</span>
              <div className="flex-1">
                <ItemChip item={item} timeFormat={timeFormat} compact />
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

/** Phone layout for the month: an agenda list of days that have items. */
function AgendaView({ date, items, timeFormat }) {
  const days = monthGrid(date).filter((d) => isSameMonth(d, date));
  const withItems = days.filter((d) => items.has(toDateKey(d)));
  if (withItems.length === 0) {
    return (
      <Card>
        <EmptyState compact icon={CalendarDays} title="Nothing this month" description="Tasks with due dates in this month will appear here." />
      </Card>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      {withItems.map((d) => (
        <section key={toDateKey(d)} aria-label={formatDayHeading(d)}>
          <h2 className={cn('mb-1.5 px-1 text-sm font-semibold', isToday(d) ? 'text-primary-text' : 'text-foreground')}>
            {formatRelativeDay(d)} <span className="font-normal text-muted-foreground">· {formatDayHeading(d)}</span>
          </h2>
          <Card className="flex flex-col gap-1.5 p-2">
            {items.get(toDateKey(d)).map((item) => (
              <ItemChip key={item.type + (item.task?.id ?? item.project.id)} item={item} timeFormat={timeFormat} />
            ))}
          </Card>
        </section>
      ))}
    </div>
  );
}

function UpcomingPanel({ items, timeFormat }) {
  const now = new Date();
  const list = [];
  for (let i = 0; i < 7; i += 1) {
    const key = toDateKey(addDays(now, i));
    for (const item of items.get(key) ?? []) {
      if (item.type === 'task' && (item.task.status === 'completed' || toDate(item.task.dueDate) < now)) continue;
      if (item.type === 'project' && item.project.status === 'completed') continue;
      list.push({ key, item });
    }
  }
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <h2 className="text-section-title">Next 7 days</h2>
        <Link to="/upcoming" className="text-small font-medium text-primary-text hover:underline">
          View all
        </Link>
      </div>
      {list.length === 0 ? (
        <p className="px-4 py-8 text-center text-small text-muted-foreground">No upcoming deadlines.</p>
      ) : (
        <ul className="flex flex-col gap-1.5 p-3">
          {list.slice(0, 12).map(({ key, item }) => (
            <li key={key + item.type + (item.task?.id ?? item.project.id)}>
              <span className="mb-0.5 block px-1 text-[11px] text-muted-foreground">{formatRelativeDay(fromDateKey(key))}</span>
              <ItemChip item={item} timeFormat={timeFormat} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function CalendarPage() {
  const [params, setParams] = useSearchParams();
  const ready = useSelector(selectWorkspaceReady);
  const { weekStartsOn, timeFormat } = useSelector((s) => s.settings);
  const items = useCalendarItems();
  const isPhone = useMediaQuery('(max-width: 639.98px)');

  // View and date live in React state (updates queue correctly even on rapid clicks) and are
  // mirrored into the URL so the calendar position survives reloads and can be bookmarked.
  // Deriving them from setSearchParams' updater lost updates: React Router commits navigations
  // in a transition, so a second click could compute from stale params.
  const [nav, setNav] = useState(() => ({
    view: ['month', 'week', 'day'].includes(params.get('view')) ? params.get('view') : 'month',
    dateKey: fromDateKey(params.get('date')) ? params.get('date') : toDateKey(new Date()),
  }));
  const { view } = nav;
  const date = fromDateKey(nav.dateKey);

  useEffect(() => {
    setParams({ view: nav.view, date: nav.dateKey }, { replace: true });
  }, [nav, setParams]);

  const update = (next) =>
    setNav((s) => ({ view: next.view ?? s.view, dateKey: next.date ? toDateKey(next.date) : s.dateKey }));
  const step = (dir) =>
    setNav((s) => {
      const current = fromDateKey(s.dateKey);
      const next = s.view === 'month' ? addMonths(current, dir) : addDays(current, s.view === 'week' ? 7 * dir : dir);
      return { ...s, dateKey: toDateKey(next) };
    });
  const openDay = (key) => update({ view: 'day', date: fromDateKey(key) });

  const title =
    view === 'month'
      ? formatMonthYear(date)
      : view === 'week'
        ? `${weekDays(date, weekStartsOn)[0].toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${weekDays(date, weekStartsOn)[6].toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`
        : formatDayHeading(date);

  return (
    <>
      <PageHeader
        title="Calendar"
        description="Your tasks and project deadlines by due date."
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon" onClick={() => step(-1)} aria-label={`Previous ${view}`}>
            <ChevronLeft />
          </Button>
          <Button variant="outline" size="icon" onClick={() => step(1)} aria-label={`Next ${view}`}>
            <ChevronRight />
          </Button>
          <Button variant="outline" onClick={() => update({ date: new Date() })}>
            Today
          </Button>
        </div>
        <h2 className="text-section-title text-foreground" aria-live="polite">
          {title}
        </h2>
        <label className="sr-only" htmlFor="calendar-date">
          Jump to date
        </label>
        <input
          id="calendar-date"
          type="date"
          value={toDateKey(date)}
          onChange={(e) => e.target.value && update({ date: fromDateKey(e.target.value) })}
          className="h-9 rounded-lg border border-input bg-card px-2 text-sm text-foreground"
        />
        <SegmentedControl className="sm:ml-auto" label="Calendar view" options={VIEWS} value={view} onChange={(v) => update({ view: v })} />
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_280px]">
        <div className="min-w-0">
          {!ready ? (
            <Skeleton className="h-[560px]" />
          ) : view === 'month' ? (
            isPhone ? (
              <AgendaView date={date} items={items} timeFormat={timeFormat} />
            ) : (
              <MonthView date={date} items={items} weekStartsOn={weekStartsOn} timeFormat={timeFormat} onOpenDay={openDay} />
            )
          ) : view === 'week' ? (
            <WeekView date={date} items={items} weekStartsOn={weekStartsOn} timeFormat={timeFormat} onOpenDay={openDay} />
          ) : (
            <DayView date={date} items={items} timeFormat={timeFormat} />
          )}
        </div>
        {ready && <UpcomingPanel items={items} timeFormat={timeFormat} />}
      </div>
    </>
  );
}
