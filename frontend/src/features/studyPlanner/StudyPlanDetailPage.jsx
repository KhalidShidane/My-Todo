import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import {
  Archive, ArchiveRestore, BarChart3, BookOpen, CalendarDays, CalendarRange, Check, CircleCheck, Clock, LayoutDashboard, ListPlus, ListTodo,
  MoreHorizontal, Pencil, Play, RefreshCw, Sparkles, Timer, Trash2, TriangleAlert, Undo2,
} from 'lucide-react';
import { Badge, Button, ButtonLink, Card, CardContent, CardHeader, DropdownMenu, EmptyState, Progress, Skeleton, TabPanel, Tabs } from '@/components/ui';
import { PageHeader } from '@/components/common/PageHeader';
import { StatCard } from '@/components/common/StatCard';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { ChartCard } from '@/components/charts/ChartCard';
import { CompletedTrendArea, DistributionBars } from '@/components/charts/Charts';
import { useToast } from '@/hooks/useUtils';
import { errorMessage } from '@/services/apiClient';
import { loadWorkspace, workspaceReset } from '@/state/workspaceSlice';
import { formatDate, formatDayHeading, formatRelativeTime, fromDateKey } from '@/lib/dates';
import { plannerApi } from './studyPlannerApi';
import { fetchAiStatus, fetchPlan, planRemoved, selectPlanBundle, selectPlanStatus, selectPlanner } from './studyPlannerSlice';
import { KNOWLEDGE_LEVELS, LEARNING_GOALS, PREFERRED_TIMES, SESSION_STATUSES, WEEKDAYS, formatMinutes, labelOf, todayKey } from './planUtils';
import { usePlanActions } from './usePlanActions';
import { AiStatusNotice, GenerationBanner, PlanStatusBadge, SessionTypeBadge, TopicStatusBadge, aiAvailable } from './components/PlannerBits';
import { ScheduleView } from './components/ScheduleView';
import { TopicsPanel } from './components/TopicsPanel';
import { SessionDialog, RescheduleDialog } from './components/SessionDialog';
import { AdjustDialog, AdjustmentPreview } from './components/AdjustPlan';
import { PlanEditDialog } from './components/PlanEditDialog';
import { DeletePlanDialog, RegenerateDialog } from './components/PlanDialogs';

const TABS = [
  { value: 'overview', label: 'Overview', icon: LayoutDashboard },
  { value: 'schedule', label: 'Daily schedule', icon: CalendarRange },
  { value: 'topics', label: 'Topics', icon: BookOpen },
  { value: 'progress', label: 'Progress', icon: BarChart3 },
];
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
/** Only send fields that actually changed, so unchanged content is not marked as user-edited. */
const changedFields = (session, body) => Object.fromEntries(Object.entries(body).filter(([k, v]) => !same(v, session[k])));

function Overview({ bundle, today, dateFormat, onStatus, onOpenSession }) {
  const { plan, progress, topics } = bundle;
  const next = bundle.sessions.find((s) => s.id === bundle.nextSessionId);
  const upcoming = bundle.days.filter((d) => d.date >= today).slice(0, 3);
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="flex min-w-0 flex-col gap-6 lg:col-span-2">
        <Card>
          <CardHeader title="Next session" icon={Play} />
          <CardContent>
            {next ? (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">{formatDayHeading(fromDateKey(next.date))}</p>
                  <p className="font-medium text-foreground">{next.title}</p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2"><SessionTypeBadge type={next.type} /><span className="text-xs text-muted-foreground">{formatMinutes(next.durationMinutes)}</span></div>
                </div>
                <div className="flex shrink-0 gap-2">
                  {next.status === 'pending' && <Button variant="outline" onClick={() => onStatus(next, 'in_progress')}><Play /> Start</Button>}
                  <Button onClick={() => onStatus(next, 'completed')}><Check /> Mark done</Button>
                  <Button variant="ghost" onClick={() => onOpenSession(next.id)}>Details</Button>
                </div>
              </div>
            ) : <p className="text-small text-muted-foreground">{progress.totalSessions ? 'No upcoming sessions. You are all caught up.' : 'No sessions yet.'}</p>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader title="AI recommendations" icon={Sparkles} description={plan.ai?.generatedAt ? `Generated ${formatRelativeTime(plan.ai.generatedAt)}` : undefined} />
          <CardContent className="flex flex-col gap-3">
            {plan.overview?.summary ? <p className="text-body whitespace-pre-wrap text-foreground">{plan.overview.summary}</p> : <p className="text-small text-muted-foreground">The plan summary appears here once the AI has generated your schedule.</p>}
            {plan.overview?.recommendations?.length > 0 && (
              <ul className="flex flex-col gap-2">
                {plan.overview.recommendations.map((r) => <li key={r} className="flex gap-2 text-sm text-foreground"><Check className="mt-0.5 size-4 shrink-0 text-primary-text" aria-hidden="true" />{r}</li>)}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader title="Coming up" icon={CalendarDays} />
          <CardContent>
            {upcoming.length ? (
              <ul className="flex flex-col divide-y divide-border">
                {upcoming.map((d) => (
                  <li key={d.date} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground">Day {d.dayNumber} · {formatDayHeading(fromDateKey(d.date))}</p>
                      <p className="truncate text-small text-muted-foreground">{d.goal || d.topics.join(', ')}</p>
                    </div>
                    <span className="shrink-0 text-small text-muted-foreground tabular">{d.completedCount}/{d.sessionCount} · {formatMinutes(d.totalMinutes)}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-small text-muted-foreground">No upcoming study days.</p>}
          </CardContent>
        </Card>
      </div>
      <div className="flex min-w-0 flex-col gap-6">
        <Card>
          <CardHeader title="Topics" icon={BookOpen} />
          <CardContent className="flex flex-col gap-3">
            {topics.slice(0, 8).map((t) => (
              <div key={t.id}>
                <div className="mb-1 flex items-center justify-between gap-2 text-sm"><span className="truncate text-foreground">{t.name}</span><span className="text-xs text-muted-foreground tabular">{t.progress}%</span></div>
                <Progress value={t.progress} label={`${t.name} progress`} size="sm" color={t.status === 'completed' ? 'var(--success)' : undefined} />
              </div>
            ))}
            {topics.length > 8 && <p className="text-small text-muted-foreground">+{topics.length - 8} more topics</p>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader title="Plan details" />
          <CardContent>
            <dl className="flex flex-col gap-2 text-sm">
              {[
                ['Goal', plan.inputs.goal === 'custom' ? plan.inputs.customGoal : labelOf(LEARNING_GOALS, plan.inputs.goal)],
                ['Level', labelOf(KNOWLEDGE_LEVELS, plan.inputs.knowledgeLevel)],
                ['Start date', formatDate(fromDateKey(plan.inputs.startDate), dateFormat)],
                ['Exam date', formatDate(fromDateKey(plan.inputs.examDate), dateFormat)],
                ['Daily time', formatMinutes(plan.inputs.dailyMinutes)],
                ['Study days', WEEKDAYS.filter((d) => plan.inputs.studyDays.includes(d.value)).map((d) => d.short).join(', ')],
                plan.inputs.preferredTime && ['Preferred time', labelOf(PREFERRED_TIMES, plan.inputs.preferredTime)],
                plan.inputs.difficultTopics?.length > 0 && ['Difficult', plan.inputs.difficultTopics.join(', ')],
                plan.ai?.model && ['AI model', plan.ai.model],
              ].filter(Boolean).map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="shrink-0 text-muted-foreground">{k}</dt><dd className="text-right text-foreground">{v}</dd></div>)}
            </dl>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function ProgressTab({ bundle }) {
  const { progress, topics, days, sessions } = bundle;
  let cumulative = 0;
  const series = days.map((d) => { cumulative += d.completedMinutes; return { label: `D${d.dayNumber}`, completed: cumulative }; });
  const byTopic = topics.map((t) => ({ name: t.name.length > 18 ? `${t.name.slice(0, 17)}…` : t.name, count: t.estimatedMinutes }));
  const statusCounts = SESSION_STATUSES.map((s) => ({ ...s, count: sessions.filter((x) => x.status === s.value).length }));
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Card className="lg:col-span-3">
        <CardContent className="flex flex-col gap-4">
          <div className="flex items-baseline justify-between gap-3"><h3 className="text-section-title">Overall progress</h3><span className="text-2xl font-semibold tabular">{progress.percent}%</span></div>
          <Progress value={progress.percent} label="Overall plan progress" />
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[['Planned', formatMinutes(progress.totalMinutes)], ['Completed', formatMinutes(progress.completedMinutes)], ['Remaining', formatMinutes(progress.remainingMinutes)], ['Time logged', formatMinutes(progress.actualMinutes)]].map(([k, v]) => (
              <div key={k} className="rounded-lg bg-muted/60 px-3 py-2"><dt className="text-xs text-muted-foreground">{k}</dt><dd className="text-sm font-semibold text-foreground tabular">{v}</dd></div>
            ))}
          </dl>
          <div className="flex flex-wrap gap-2">{statusCounts.map((s) => <Badge key={s.value} variant={s.value === 'completed' ? 'success' : s.value === 'in_progress' ? 'primary' : 'neutral'}>{s.label}: {s.count}</Badge>)}<Badge variant="outline">Topics completed: {progress.completedTopics}/{progress.totalTopics}</Badge></div>
        </CardContent>
      </Card>
      <ChartCard className="lg:col-span-2" title="Completed study time" description="Cumulative minutes completed across the plan's study days" summary={`${formatMinutes(progress.completedMinutes)} of ${formatMinutes(progress.totalMinutes)} completed.`} table={{ columns: ['Day', 'Completed (cumulative min)'], rows: series.map((d) => [d.label, d.completed]) }}>
        {series.length ? <CompletedTrendArea data={series} dataKey="completed" name="Completed minutes" unit=" min" /> : <EmptyState compact title="No sessions yet" />}
      </ChartCard>
      <ChartCard title="Planned time per topic" description="Minutes scheduled for each topic" summary={byTopic.map((t) => `${t.name}: ${t.count} min`).join(', ')} table={{ columns: ['Topic', 'Minutes'], rows: byTopic.map((t) => [t.name, t.count]) }}>
        {byTopic.length ? <DistributionBars data={byTopic} seriesName="Minutes" /> : <EmptyState compact title="No topics" />}
      </ChartCard>
      <Card className="lg:col-span-3">
        <CardHeader title="Topic progress" />
        <CardContent>
          <ul className="flex flex-col gap-3">
            {topics.map((t) => (
              <li key={t.id} className="grid items-center gap-2 sm:grid-cols-[minmax(0,14rem)_1fr_auto]">
                <span className="flex min-w-0 items-center gap-2"><span className="truncate text-sm text-foreground">{t.name}</span><TopicStatusBadge status={t.status} /></span>
                <Progress value={t.progress} label={`${t.name} progress`} size="sm" color={t.status === 'completed' ? 'var(--success)' : undefined} />
                <span className="text-xs text-muted-foreground tabular">{formatMinutes(t.completedMinutes)} / {formatMinutes(t.estimatedMinutes)}</span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}

export function StudyPlanDetailPage() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const toast = useToast();
  const bundle = useSelector(selectPlanBundle(id));
  const { status, error } = useSelector(selectPlanStatus(id));
  const { aiStatus } = useSelector(selectPlanner);
  const dateFormat = useSelector((s) => s.settings.dateFormat);
  const actions = usePlanActions(id);
  const { run } = actions;
  const today = bundle?.today ?? todayKey();
  const tab = TABS.some((t) => t.value === params.get('tab')) ? params.get('tab') : 'overview';
  const highlightId = params.get('session');

  const [dialog, setDialog] = useState(null); // { type: 'edit'|'session'|'reschedule'|'adjust'|'regenerate'|'delete'|'deleteSession', ... }
  const [busy, setBusy] = useState(false);
  const previousState = useRef(null);

  useEffect(() => { dispatch(fetchPlan(id)); dispatch(fetchAiStatus()); }, [dispatch, id]);
  useEffect(() => { if (params.get('edit') === '1' && bundle) { setDialog({ type: 'edit' }); setParams((p) => { p.delete('edit'); return p; }, { replace: true }); } }, [params, bundle, setParams]);

  // Poll while the AI works in the background, and announce the result once.
  const generation = bundle?.plan.generation;
  useEffect(() => {
    const prev = previousState.current;
    previousState.current = generation?.state;
    if (prev === 'running' && generation?.state === 'idle') {
      toast(generation.kind === 'study_plan_adjust' ? { title: 'Your adjustment is ready to review', variant: 'success' } : { title: 'Your study plan is ready', variant: 'success' });
      dispatch(fetchAiStatus());
    }
    if (prev === 'running' && generation?.state === 'failed') dispatch(fetchAiStatus());
    if (generation?.state !== 'running') return undefined;
    const timer = setTimeout(() => dispatch(fetchPlan(id)), 3000);
    return () => clearTimeout(timer);
  }, [generation, bundle, dispatch, id, toast]);

  const missedCount = useMemo(() => bundle?.sessions.filter((s) => s.status === 'pending' && s.date < today).length ?? 0, [bundle, today]);

  if (!bundle) {
    if (status === 'error') {
      return (
        <Card className="mx-auto mt-10 max-w-lg">
          <EmptyState icon={TriangleAlert} title="Study plan not available" description={error} action={<div className="flex gap-2"><Button variant="outline" onClick={() => dispatch(fetchPlan(id))}>Try again</Button><ButtonLink to="/study-planner">Back to planner</ButtonLink></div>} />
        </Card>
      );
    }
    return <div className="flex flex-col gap-4"><Skeleton className="h-8 w-64" /><Skeleton className="h-4 w-96" /><div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28" />)}</div><Skeleton className="h-64" /></div>;
  }

  const { plan, progress } = bundle;
  const generating = generation?.state === 'running';
  const canUseAi = aiAvailable(aiStatus) && !generating && plan.status !== 'archived';
  const close = () => setDialog(null);
  const setTab = (value) => setParams((p) => { p.set('tab', value); p.delete('session'); return p; }, { replace: true });
  const openSession = (sessionId) => setParams((p) => { p.set('tab', 'schedule'); p.set('session', sessionId); return p; }, { replace: true });
  const withBusy = async (fn) => { setBusy(true); try { return await fn(); } finally { setBusy(false); } };

  const handlers = {
    onStatus: (s, next) => actions.setSessionStatus(s, next),
    onEdit: (s) => setDialog({ type: 'session', session: s }),
    onAddSession: (date) => setDialog({ type: 'session', session: null, date }),
    onReschedule: (s) => setDialog({ type: 'reschedule', session: s }),
    onAddTask: (s) => actions.addSessionTask(s.id),
    onMove: (date, all, index, delta) => {
      const ids = all.map((x) => x.id);
      const [moved] = ids.splice(index, 1);
      ids.splice(index + delta, 0, moved);
      run(() => plannerApi.reorderSessions(id, date, ids), { failure: 'Could not reorder sessions' });
    },
    onDelete: (s) => setDialog({ type: 'deleteSession', session: s }),
    onSaveGoal: (date, goal) => run(() => plannerApi.update(id, { dayGoals: [{ date, goal }] }), { success: 'Day goal saved', failure: 'Could not save the goal' }),
  };

  const saveSession = (body) => withBusy(async () => {
    const s = dialog.session;
    if (s) {
      const diff = changedFields({ ...s, topicId: s.topicId ?? null }, body);
      if (!Object.keys(diff).length) { close(); return; }
      if (await actions.updateSession(s.id, diff)) close();
    } else if (await run(() => plannerApi.createSession(id, body), { success: 'Session added', failure: 'Could not add the session' })) close();
  });
  const savePlan = (body) => withBusy(async () => {
    if (!Object.keys(body).length) { close(); return; }
    const result = await run(() => plannerApi.update(id, body), { success: 'Study plan saved', failure: 'Could not save the plan' });
    if (!result) return;
    close();
    if (result.warnings?.sessionsAfterExam) toast({ title: `${result.warnings.sessionsAfterExam} session(s) are now on or after the exam date`, description: 'Use “Adjust plan” to fit them before the exam.', variant: 'destructive' });
  });
  const regenerate = async (preserveEdits) => {
    const ok = await run(() => plannerApi.regenerate(id, preserveEdits), { success: 'Regenerating your plan', failure: 'Could not regenerate the plan' });
    if (ok) { close(); setTab('overview'); }
  };
  const adjust = (body) => withBusy(async () => {
    if (await run(() => plannerApi.adjust(id, body), { success: 'The AI is preparing your adjustment', failure: 'Could not adjust the plan' })) close();
  });
  const removePlan = async (taskStrategy) => {
    close();
    try {
      await plannerApi.remove(id, taskStrategy);
      dispatch(planRemoved(id));
      if (taskStrategy === 'delete') { dispatch(workspaceReset()); dispatch(loadWorkspace()); }
      toast({ title: 'Study plan deleted', variant: 'success' });
      navigate('/study-planner');
    } catch (e) { toast({ title: 'Could not delete the plan', description: errorMessage(e), variant: 'destructive' }); }
  };

  const daysLeft = plan.daysRemaining;
  const menuItems = [
    { label: 'Edit plan', icon: Pencil, onSelect: () => setDialog({ type: 'edit' }), disabled: generating },
    { label: 'Regenerate plan', icon: RefreshCw, onSelect: () => setDialog({ type: 'regenerate' }), disabled: !canUseAi },
    { label: 'Reschedule missed sessions', icon: Undo2, onSelect: () => run(() => plannerApi.rescheduleMissed(id), { success: (r) => `${r.rescheduled.moved} session(s) moved${r.rescheduled.overflow ? `, ${r.rescheduled.overflow} over your daily time` : ''}`, failure: 'Could not reschedule' }), disabled: !missedCount || generating },
    plan.status === 'archived'
      ? { label: 'Restore plan', icon: ArchiveRestore, onSelect: () => run(() => plannerApi.update(id, { status: 'active' }), { success: 'Plan restored' }) }
      : { label: 'Archive plan', icon: Archive, onSelect: () => run(() => plannerApi.update(id, { status: 'archived' }), { success: 'Plan archived' }), disabled: generating },
    { separator: true },
    { label: 'Delete plan', icon: Trash2, destructive: true, onSelect: () => setDialog({ type: 'delete' }), disabled: generating },
  ];

  return (
    <>
      <PageHeader
        title={plan.title}
        breadcrumbs={[{ label: 'AI Study Planner', to: '/study-planner' }, { label: plan.courseName }]}
        description={<span className="flex flex-wrap items-center gap-2"><PlanStatusBadge status={plan.status} /><span>{plan.courseName}</span><span aria-hidden="true">·</span><span>Exam {formatDate(fromDateKey(plan.inputs.examDate), dateFormat)}</span>{plan.status !== 'completed' && daysLeft >= 0 && <><span aria-hidden="true">·</span><span className={daysLeft <= 3 ? 'font-medium text-destructive-text' : ''}>{daysLeft === 0 ? 'Exam today' : `${daysLeft} days left`}</span></>}</span>}
        actions={
          <>
            <Button variant="outline" onClick={() => actions.addAllTasks()} disabled={!progress.totalSessions || generating}><ListPlus /> Add study plan to My Tasks</Button>
            <Button onClick={() => setDialog({ type: 'adjust' })} disabled={!canUseAi || !progress.totalSessions}><Sparkles /> Adjust plan</Button>
            <DropdownMenu widthClass="w-60" items={menuItems} trigger={(props) => <Button variant="outline" size="icon" {...props} aria-label="More plan actions"><MoreHorizontal /></Button>} />
          </>
        }
      />
      <AiStatusNotice aiStatus={aiStatus} className="mb-6" />
      <GenerationBanner generation={generation} retrying={busy} onRetry={canUseAi || generation?.state === 'failed' ? () => (generation.kind === 'study_plan_adjust' ? setDialog({ type: 'adjust' }) : setDialog({ type: 'regenerate' })) : null} />
      {plan.pendingAdjustment && !generating && (
        <AdjustmentPreview
          proposal={plan.pendingAdjustment}
          dateFormat={dateFormat}
          busy={busy}
          onApply={() => withBusy(() => run(() => plannerApi.applyAdjustment(id, plan.pendingAdjustment.id), { success: 'Adjustment applied', failure: 'Could not apply the adjustment' }))}
          onDiscard={() => withBusy(() => run(() => plannerApi.discardAdjustment(id), { success: 'Adjustment discarded' }))}
        />
      )}
      {missedCount > 0 && !generating && plan.status === 'active' && (
        <Card className="mb-6 flex flex-wrap items-center gap-3 border-warning/40 bg-warning-soft/50 p-4">
          <TriangleAlert className="size-5 shrink-0 text-warning-text" aria-hidden="true" />
          <p className="min-w-0 flex-1 text-sm text-foreground">You have {missedCount} missed session{missedCount === 1 ? '' : 's'}. Move them to your next free study days, or ask the AI to rework the rest of the plan.</p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={menuItems[2].onSelect}><Undo2 /> Reschedule missed</Button>
            {canUseAi && <Button variant="ghost" size="sm" onClick={() => setDialog({ type: 'adjust' })}><Sparkles /> Adjust with AI</Button>}
          </div>
        </Card>
      )}

      {progress.totalSessions === 0 && generating ? null : (
        <>
          <section aria-label="Plan statistics" className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <StatCard label="Progress" value={`${progress.percent}%`} icon={CircleCheck} tone="success" hint={`${progress.completedTopics}/${progress.totalTopics} topics completed`} />
            <StatCard label="Sessions" value={`${progress.completedSessions}/${progress.totalSessions}`} icon={ListTodo} tone="primary" hint={progress.inProgressSessions ? `${progress.inProgressSessions} in progress` : `${progress.pendingSessions} pending`} />
            <StatCard label="Study time" value={formatMinutes(progress.completedMinutes)} icon={Timer} hint={`of ${formatMinutes(progress.totalMinutes)} planned`} />
            <StatCard label="Days until exam" value={daysLeft < 0 ? '—' : daysLeft} icon={Clock} tone={daysLeft <= 3 && daysLeft >= 0 ? 'destructive' : 'neutral'} hint={`${bundle.days.filter((d) => d.date >= today).length} study days left`} />
          </section>
          <Tabs tabs={TABS} value={tab} onValueChange={setTab} label="Study plan sections" className="mb-5" />
          <TabPanel label={TABS.find((t) => t.value === tab).label}>
            {tab === 'overview' && <Overview bundle={bundle} today={today} dateFormat={dateFormat} onStatus={handlers.onStatus} onOpenSession={openSession} />}
            {tab === 'schedule' && (bundle.sessions.length ? <ScheduleView bundle={bundle} today={today} highlightId={highlightId} {...handlers} /> : <Card><EmptyState icon={CalendarRange} title="No sessions yet" description={generation?.state === 'failed' ? 'Generation failed. Try again, or add sessions yourself.' : 'Add your own sessions or generate the plan with AI.'} action={<Button variant="outline" onClick={() => handlers.onAddSession(null)}>Add session</Button>} /></Card>)}
            {tab === 'topics' && (
              <TopicsPanel
                topics={bundle.topics}
                onCreate={(body) => run(() => plannerApi.createTopic(id, body), { success: 'Topic added', failure: 'Could not add the topic' })}
                onUpdate={(topicId, body, success = 'Topic saved') => run(() => plannerApi.updateTopic(id, topicId, body), { success, failure: 'Could not save the topic' })}
                onDelete={(topicId) => run(() => plannerApi.removeTopic(id, topicId), { success: 'Topic deleted', failure: 'Could not delete the topic' })}
              />
            )}
            {tab === 'progress' && <ProgressTab bundle={bundle} />}
          </TabPanel>
        </>
      )}

      <SessionDialog open={dialog?.type === 'session'} session={dialog?.session ?? null} defaultDate={dialog?.date ?? (today >= plan.inputs.startDate && today <= plan.inputs.examDate ? today : plan.inputs.startDate)} topics={bundle.topics} plan={plan} saving={busy} onClose={close} onSubmit={saveSession} />
      {dialog?.type === 'reschedule' && <RescheduleDialog key={dialog.session.id} session={dialog.session} plan={plan} onClose={close} onSubmit={async (date) => { if (await actions.rescheduleSession(dialog.session.id, date)) close(); }} />}
      <PlanEditDialog open={dialog?.type === 'edit'} bundle={bundle} saving={busy} onClose={close} onSubmit={savePlan} />
      <AdjustDialog open={dialog?.type === 'adjust'} plan={plan} submitting={busy} onClose={close} onSubmit={adjust} />
      {dialog?.type === 'regenerate' && <RegenerateDialog plan={plan} onClose={close} onConfirm={regenerate} />}
      <DeletePlanDialog plan={dialog?.type === 'delete' ? plan : null} onClose={close} onConfirm={removePlan} />
      <ConfirmDialog
        open={dialog?.type === 'deleteSession'}
        onClose={close}
        onConfirm={async () => { const s = dialog.session; close(); await run(() => plannerApi.removeSession(id, s.id), { success: 'Session deleted', failure: 'Could not delete the session' }); }}
        title="Delete this session?"
        description={dialog?.session?.taskId ? 'The session is removed from the plan. Its task stays in My Tasks.' : 'The session is removed from the plan.'}
        confirmLabel="Delete session"
      />
    </>
  );
}
