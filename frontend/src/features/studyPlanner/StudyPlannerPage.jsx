import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { CalendarClock, CircleCheck, Flame, GraduationCap, Plus, Timer } from 'lucide-react';
import { Button, ButtonLink, Card, CardContent, CardHeader, EmptyState, Skeleton, Tabs } from '@/components/ui';
import { PageHeader } from '@/components/common/PageHeader';
import { StatCard } from '@/components/common/StatCard';
import { ChartCard } from '@/components/charts/ChartCard';
import { CompletedTrendArea, DistributionBars } from '@/components/charts/Charts';
import { workspaceReset, loadWorkspace } from '@/state/workspaceSlice';
import { formatDate, fromDateKey } from '@/lib/dates';
import { plannerApi } from './studyPlannerApi';
import { fetchAiStatus, fetchPlans, fetchStats, planRemoved, selectPlanner } from './studyPlannerSlice';
import { formatMinutes, labelOf, SESSION_TYPES } from './planUtils';
import { usePlanActions } from './usePlanActions';
import { PlanCard } from './components/PlanCard';
import { AiStatusNotice, aiAvailable } from './components/PlannerBits';
import { DeletePlanDialog, RegenerateDialog } from './components/PlanDialogs';

const TABS = [
  { value: 'active', label: 'Active' },
  { value: 'completed', label: 'Completed' },
  { value: 'all', label: 'All plans' },
];

export function StudyPlannerPage() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { aiStatus, list, stats } = useSelector(selectPlanner);
  const dateFormat = useSelector((s) => s.settings.dateFormat);
  const [tab, setTab] = useState('active');
  const [regenerating, setRegenerating] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const { run } = usePlanActions(regenerating?.id ?? deleting?.id ?? null);

  useEffect(() => {
    dispatch(fetchAiStatus());
    dispatch(fetchPlans());
    dispatch(fetchStats());
  }, [dispatch]);

  // Keep cards fresh while any plan is still generating in the background.
  const generating = list.items.some((p) => p.generation?.state === 'running');
  useEffect(() => {
    if (!generating) return undefined;
    const id = setTimeout(() => { dispatch(fetchPlans()); dispatch(fetchStats()); }, 4000);
    return () => clearTimeout(id);
  }, [generating, list.items, dispatch]);

  const plans = useMemo(() => list.items.filter((p) => (tab === 'all' ? true : tab === 'active' ? ['active', 'draft'].includes(p.status) : p.status === 'completed')), [list.items, tab]);
  const loading = list.status === 'loading' || list.status === 'idle';
  const s = stats.data;
  const daily = (s?.daily ?? []).map((d) => ({ ...d, label: fromDateKey(d.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) }));
  const byType = (s?.byType ?? []).map((t) => ({ name: labelOf(SESSION_TYPES, t.type), count: t.count }));
  const refresh = () => { dispatch(fetchPlans()); dispatch(fetchStats()); dispatch(fetchAiStatus()); };

  const regenerate = async (preserveEdits) => {
    const plan = regenerating;
    const ok = await run(() => plannerApi.regenerate(plan.id, preserveEdits), { success: 'Regenerating your plan', failure: 'Could not regenerate the plan' });
    setRegenerating(null);
    if (ok) refresh();
  };
  const remove = async (taskStrategy) => {
    const plan = deleting;
    setDeleting(null);
    const ok = await run(() => plannerApi.remove(plan.id, taskStrategy), { success: 'Study plan deleted', failure: 'Could not delete the plan' });
    if (!ok) return;
    dispatch(planRemoved(plan.id));
    dispatch(fetchStats());
    if (taskStrategy === 'delete') { dispatch(workspaceReset()); dispatch(loadWorkspace()); }
  };

  return (
    <>
      <PageHeader
        title="AI Study Planner"
        description="Turn your courses, exam dates and available time into a personalised study schedule, then track every session."
        actions={<Button onClick={() => navigate('/study-planner/new')}><Plus /> Create study plan</Button>}
      />
      <AiStatusNotice aiStatus={aiStatus} className="mb-6" />

      <section aria-label="Study statistics" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard label="Active plans" value={s?.plans.active} icon={GraduationCap} tone="primary" loading={!s} hint={s && `${s.plans.completed} completed · ${s.plans.total} total`} />
        <StatCard label="Sessions done" value={s && `${s.sessions.completed}/${s.sessions.total}`} icon={CircleCheck} tone="success" loading={!s} hint={s && (s.sessions.overdue ? `${s.sessions.overdue} missed` : `${s.completionPercent}% of study time`)} />
        <StatCard label="Study time" value={s && formatMinutes(s.time.completedMinutes)} icon={Timer} loading={!s} hint={s && `of ${formatMinutes(s.time.estimatedMinutes)} planned${s.time.actualMinutes ? ` · ${formatMinutes(s.time.actualMinutes)} logged` : ''}`} />
        <StatCard label="Consistency" value={s && (s.consistency.percent === null ? '—' : `${s.consistency.percent}%`)} icon={Flame} tone={s?.consistency.percent >= 70 ? 'success' : 'neutral'} loading={!s} hint={s && `${s.consistency.onTrackDays}/${s.consistency.scheduledDays} study days on track (14 days)`} />
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Tabs tabs={TABS} value={tab} onValueChange={setTab} label="Study plan filter" variant="pill" />
          </div>
          {list.status === 'error' ? (
            <Card className="flex flex-wrap items-center justify-between gap-3 p-5">
              <p role="alert" className="text-small text-destructive-text">Could not load study plans: {list.error}</p>
              <Button variant="outline" onClick={refresh}>Try again</Button>
            </Card>
          ) : loading ? (
            <div className="grid gap-4 md:grid-cols-2">{[0, 1].map((i) => <Card key={i} className="space-y-3 p-5"><Skeleton className="h-4 w-24" /><Skeleton className="h-5 w-48" /><Skeleton className="h-2" /><Skeleton className="h-16" /></Card>)}</div>
          ) : plans.length ? (
            <div className="grid gap-4 md:grid-cols-2">
              {plans.map((plan) => <PlanCard key={plan.id} plan={plan} dateFormat={dateFormat} onRegenerate={setRegenerating} onDelete={setDeleting} />)}
            </div>
          ) : (
            <Card>
              <EmptyState
                icon={GraduationCap}
                title={tab === 'completed' ? 'No completed plans yet' : 'Create your first study plan'}
                description={tab === 'completed' ? 'Plans move here once every session is done.' : 'Tell the AI what you are studying and when your exam is. It builds a realistic day-by-day schedule you can edit.'}
                action={tab !== 'completed' && <ButtonLink to="/study-planner/new" variant={aiAvailable(aiStatus) ? 'primary' : 'outline'}><Plus /> Create study plan</ButtonLink>}
              />
            </Card>
          )}
          <ChartCard
            title="Daily study time"
            description="Minutes of completed sessions, last 14 days"
            loading={!s}
            summary={s ? `${formatMinutes(daily.reduce((n, d) => n + d.minutes, 0))} of study completed in the last 14 days.` : ''}
            table={{ columns: ['Day', 'Sessions', 'Minutes'], rows: daily.map((d) => [d.label, d.sessions, d.minutes]) }}
          >
            <CompletedTrendArea data={daily} dataKey="minutes" name="Minutes studied" unit=" min" />
          </ChartCard>
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <Card>
            <CardHeader title="Upcoming exams" icon={CalendarClock} />
            <CardContent>
              {!s ? <Skeleton className="h-24" /> : s.upcomingExams.length ? (
                <ul className="flex flex-col gap-3">
                  {s.upcomingExams.map((exam) => (
                    <li key={exam.id}>
                      <Link to={`/study-planner/${exam.id}`} className="flex items-center justify-between gap-3 rounded-lg p-2 -m-2 hover:bg-accent">
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium text-foreground">{exam.courseName}</span>
                          <span className="block text-xs text-muted-foreground">{formatDate(fromDateKey(exam.examDate), dateFormat)}</span>
                        </span>
                        <span className={`shrink-0 text-sm font-semibold tabular ${exam.daysRemaining <= 3 ? 'text-destructive-text' : 'text-foreground'}`}>{exam.daysRemaining === 0 ? 'Today' : `${exam.daysRemaining} d`}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-small text-muted-foreground">No upcoming exams in active plans.</p>}
            </CardContent>
          </Card>
          <Card>
            <CardHeader title="Study progress" icon={CircleCheck} />
            <CardContent className="flex flex-col gap-3 text-sm">
              {!s ? <Skeleton className="h-20" /> : (
                <>
                  <div className="flex justify-between"><span className="text-muted-foreground">Overall completion</span><span className="font-medium tabular">{s.completionPercent}%</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Topics completed</span><span className="font-medium tabular">{s.topics.completed}/{s.topics.total}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Remaining sessions</span><span className="font-medium tabular">{s.sessions.remaining}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Remaining study time</span><span className="font-medium tabular">{formatMinutes(s.time.remainingMinutes)}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Study days active (14 d)</span><span className="font-medium tabular">{s.consistency.activeDays}</span></div>
                </>
              )}
            </CardContent>
          </Card>
          <ChartCard title="Session types" description="All sessions across your plans" loading={!s} height={200} summary={byType.length ? byType.map((t) => `${t.name}: ${t.count}`).join(', ') : 'No sessions yet.'} table={{ columns: ['Type', 'Sessions'], rows: byType.map((t) => [t.name, t.count]) }}>
            {byType.length ? <DistributionBars data={byType} seriesName="Sessions" /> : <EmptyState compact title="No sessions yet" />}
          </ChartCard>
        </div>
      </div>

      {regenerating && <RegenerateDialog plan={regenerating} onClose={() => setRegenerating(null)} onConfirm={regenerate} />}
      <DeletePlanDialog plan={deleting} onClose={() => setDeleting(null)} onConfirm={remove} />
    </>
  );
}
