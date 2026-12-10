import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { CircleCheck, Flame, Gauge, Timer, Trophy } from 'lucide-react';
import { Input, SegmentedControl, Select } from '@/components/ui';
import { PageHeader } from '@/components/common/PageHeader';
import { StatCard } from '@/components/common/StatCard';
import { ChartCard } from '@/components/charts/ChartCard';
import { CompletedTrendArea, CreatedCompletedBars, DistributionBars, PriorityDonut } from '@/components/charts/Charts';
import { completionInsights, currentStreak, priorityDistribution, productivitySeries, statusDistribution, taskStats } from '@/features/tasks/taskQueries';
import { selectWorkspaceReady } from '@/state/workspaceSlice';
import { PRIORITY_LABELS, STATUS_LABELS } from '@/lib/constants';
import { pluralize } from '@/lib/format';
import { startOfMonth, startOfWeek, toDate, toDateKey } from '@/lib/dates';

const GRANULARITY = {
  day: { label: 'Daily', count: 30, noun: 'day', caption: 'last 30 days' },
  week: { label: 'Weekly', count: 12, noun: 'week', caption: 'last 12 weeks' },
  month: { label: 'Monthly', count: 12, noun: 'month', caption: 'last 12 months' },
};

export function AnalyticsPage() {
  const [params, setParams] = useSearchParams();
  const tasks = useSelector((s) => s.tasks);
  const projects = useSelector((s) => s.projects);
  const { weekStartsOn } = useSelector((s) => s.settings);
  const ready = useSelector(selectWorkspaceReady);
  const loading = !ready;

  const granularity = GRANULARITY[params.get('granularity')] ? params.get('granularity') : 'day';
  const g = GRANULARITY[granularity];
  const range = params.get('range') ?? '30d';
  const today = toDateKey(new Date());
  const dateBefore = (key, days) => { const date = new Date(`${key}T00:00:00`); date.setDate(date.getDate() - days); return toDateKey(date); };
  const thisMonth = `${today.slice(0, 7)}-01`;
  const previousMonthDate = new Date(`${thisMonth}T00:00:00`); previousMonthDate.setMonth(previousMonthDate.getMonth() - 1);
  const previousMonthEnd = new Date(previousMonthDate.getFullYear(), previousMonthDate.getMonth() + 1, 0);
  const customFrom = params.get('from'), customTo = params.get('to');
  const previousFrom = toDateKey(previousMonthDate), previousTo = toDateKey(previousMonthEnd);
  const selectedRange = useMemo(() => range === 'custom' ? { from: customFrom ?? today, to: customTo ?? today }
    : range === 'month' ? { from: thisMonth, to: today }
      : range === 'previous' ? { from: previousFrom, to: previousTo }
        : { from: dateBefore(today, range === '7d' ? 6 : range === '90d' ? 89 : 29), to: today }, [range, customFrom, customTo, today, thisMonth, previousFrom, previousTo]);
  const fromDate = new Date(`${selectedRange.from}T00:00:00`); const endDate = new Date(`${selectedRange.to}T23:59:59.999`);
  const rangeTasks = tasks.filter((task) => (task.createdAt && new Date(task.createdAt) <= endDate && new Date(task.createdAt) >= fromDate) || (task.completedAt && new Date(task.completedAt) <= endDate && new Date(task.completedAt) >= fromDate));
  const completedInRange = tasks.filter((task) => task.completedAt && toDate(task.completedAt) >= fromDate && toDate(task.completedAt) <= endDate);
  const completedToday = completedInRange.filter((task) => toDateKey(task.completedAt) === today).length;
  const completedThisWeek = completedInRange.filter((task) => toDate(task.completedAt) >= startOfWeek(new Date())).length;
  const completedThisMonth = completedInRange.filter((task) => toDate(task.completedAt) >= startOfMonth(new Date())).length;

  const series = useMemo(() => productivitySeries(tasks, granularity, g.count, weekStartsOn, new Date(), selectedRange), [tasks, granularity, g.count, weekStartsOn, selectedRange]);
  const totals = series.reduce((acc, p) => ({ created: acc.created + p.created, completed: acc.completed + p.completed }), { created: 0, completed: 0 });
  const best = series.reduce((a, b) => (b.completed > a.completed ? b : a), series[0]);
  const stats = useMemo(() => taskStats(rangeTasks), [rangeTasks]);
  const streak = useMemo(() => currentStreak(rangeTasks), [rangeTasks]);
  const insights = useMemo(() => completionInsights(rangeTasks), [rangeTasks]);
  const priorities = useMemo(() => priorityDistribution(rangeTasks), [rangeTasks]);
  const statuses = useMemo(() => statusDistribution(rangeTasks), [rangeTasks]);
  const byProject = useMemo(
    () => [
      ...projects.map((p) => ({ name: p.name, color: p.color, count: rangeTasks.filter((t) => t.projectId === p.id).length })),
      { name: 'No project', color: 'var(--input)', count: rangeTasks.filter((t) => !t.projectId).length },
    ].filter((x) => x.count > 0).sort((a, b) => b.count - a.count),
    [rangeTasks, projects],
  );
  const projectProgress = useMemo(() => projects.map((project) => {
    const scoped = rangeTasks.filter((task) => task.projectId === project.id);
    const completed = scoped.filter((task) => task.status === 'completed').length;
    return { name: project.name, color: project.color, count: scoped.length ? Math.round(completed * 100 / scoped.length) : 0, completed, total: scoped.length };
  }).filter((item) => item.total > 0), [rangeTasks, projects]);
  const topProject = [...projectProgress].sort((a, b) => b.count - a.count)[0];

  return (
    <>
      <PageHeader
        title="Analytics"
        description="Trends and distributions are calculated from your saved tasks."
        actions={
          <div className="flex flex-wrap items-center gap-2">
          <Select aria-label="Analytics date range" value={range} onChange={(e) => { const next = new URLSearchParams(params); next.set('range', e.target.value); setParams(next, { replace: true }); }} options={[{ value: '7d', label: 'Last 7 days' }, { value: '30d', label: 'Last 30 days' }, { value: '90d', label: 'Last 90 days' }, { value: 'month', label: 'This month' }, { value: 'previous', label: 'Previous month' }, { value: 'custom', label: 'Custom range' }]} />
          <SegmentedControl
            label="Time granularity"
            value={granularity}
            onChange={(v) => setParams({ granularity: v }, { replace: true })}
            options={Object.entries(GRANULARITY).map(([value, x]) => ({ value, label: x.label }))}
          />
          </div>
        }
      />
      {range === 'custom' && <div className="mb-5 flex flex-wrap items-center gap-3"><label className="text-small text-muted-foreground">From <Input aria-label="Analytics from date" type="date" value={selectedRange.from} max={selectedRange.to} onChange={(e) => { const next = new URLSearchParams(params); next.set('from', e.target.value); next.set('range', 'custom'); setParams(next, { replace: true }); }} className="ml-2 inline-flex w-auto" /></label><label className="text-small text-muted-foreground">To <Input aria-label="Analytics to date" type="date" value={selectedRange.to} min={selectedRange.from} max={today} onChange={(e) => { const next = new URLSearchParams(params); next.set('to', e.target.value); next.set('range', 'custom'); setParams(next, { replace: true }); }} className="ml-2 inline-flex w-auto" /></label></div>}

      <section aria-label="Completion statistics" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard label="Completion rate" value={`${stats.completionRate}%`} icon={Gauge} tone="primary" loading={loading} hint={`${stats.completed} of ${stats.total} tasks`} />
        <StatCard label="On-time rate" value={insights.onTimeRate == null ? '—' : `${insights.onTimeRate}%`} icon={CircleCheck} tone="success" loading={loading} hint="Completed by the due date" />
        <StatCard label="Avg. time to complete" value={insights.avgCompletionHours == null ? '—' : `${(insights.avgCompletionHours / 24).toFixed(1)}d`} icon={Timer} loading={loading} hint="From creation to completion" />
        <StatCard label="Current streak" value={pluralize(streak, 'day')} icon={Flame} tone="warning" loading={loading} hint={`Longest: ${insights.longestStreakDays} days`} />
      </section>
      <section aria-label="Completion counts" className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label="Completed today" value={completedToday} icon={CircleCheck} loading={loading} />
        <StatCard label="Completed this week" value={completedThisWeek} icon={CircleCheck} loading={loading} />
        <StatCard label="Completed this month" value={completedThisMonth} icon={CircleCheck} loading={loading} />
        <StatCard label="Overdue tasks" value={`${stats.overdueRate}%`} icon={Timer} tone="warning" loading={loading} hint={`${stats.overdue} open tasks`} />
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <ChartCard
          className="lg:col-span-2"
          title="Tasks completed over time"
          description={`${g.label} completions, ${g.caption}`}
          loading={loading}
          height={280}
          summary={`${totals.completed} tasks completed in the ${g.caption}. Best ${g.noun}: ${best?.label} with ${best?.completed}.`}
          table={{ columns: [g.noun[0].toUpperCase() + g.noun.slice(1), 'Completed'], rows: series.map((p) => [p.label, p.completed]) }}
        >
          <CompletedTrendArea data={series} />
        </ChartCard>

        <ChartCard
          title={`${g.label} trend: created vs completed`}
          description={g.caption[0].toUpperCase() + g.caption.slice(1)}
          loading={loading}
          summary={`${totals.created} created and ${totals.completed} completed.`}
          table={{ columns: ['Period', 'Completed', 'Created'], rows: series.map((p) => [p.label, p.completed, p.created]) }}
        >
          <CreatedCompletedBars data={granularity === 'day' ? series.slice(-14) : series} />
        </ChartCard>

        <ChartCard
          title="Priority distribution"
          description="All tasks by priority"
          loading={loading}
          summary={priorities.map((p) => `${PRIORITY_LABELS[p.key]} ${p.count}`).join(', ')}
          table={{ columns: ['Priority', 'Tasks'], rows: priorities.map((p) => [PRIORITY_LABELS[p.key], p.count]) }}
        >
          <PriorityDonut data={priorities} />
        </ChartCard>

        <ChartCard
          title="Tasks by project"
          loading={loading}
          height={Math.max(160, byProject.length * 40)}
          summary={byProject.length ? `Largest group: ${byProject[0].name} (${byProject[0].count}).` : 'No tasks yet.'}
          table={{ columns: ['Project', 'Tasks'], rows: byProject.map((p) => [p.name, p.count]) }}
        >
          <DistributionBars data={byProject} />
        </ChartCard>

        <ChartCard title="Project completion" description="Completed share of tasks created or completed in the selected date range" height={Math.max(160, projectProgress.length * 40)} summary={topProject ? `Highest progress: ${topProject.name} (${topProject.count}%).` : 'No project task activity in this date range.'} table={{ columns: ['Project', 'Completed', 'Total', 'Progress'], rows: projectProgress.map((p) => [p.name, p.completed, p.total, `${p.count}%`]) }}>
          <DistributionBars data={projectProgress} />
        </ChartCard>

        <section aria-label="Task status distribution" className="grid grid-cols-3 gap-3 lg:col-span-2">
          {statuses.map((s) => (
            <StatCard key={s.key} label={STATUS_LABELS[s.key]} value={s.count} icon={s.key === 'completed' ? Trophy : s.key === 'in_progress' ? Timer : Gauge} loading={loading} />
          ))}
        </section>
      </div>
    </>
  );
}
