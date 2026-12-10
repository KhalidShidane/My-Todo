import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { ArrowDown, ArrowUp, BookOpen, CalendarDays, ClipboardList, ListPlus, Plus, Sparkles, Target, Trash2, TriangleAlert, X } from 'lucide-react';
import { Button, Card, CardContent, CardHeader, Field, Input, Select, SegmentedControl, Textarea, fieldA11y } from '@/components/ui';
import { PageHeader } from '@/components/common/PageHeader';
import { useToast } from '@/hooks/useUtils';
import { errorMessage } from '@/services/apiClient';
import { formatDate, fromDateKey } from '@/lib/dates';
import { cn } from '@/lib/cn';
import { plannerApi } from './studyPlannerApi';
import { bundleReceived, fetchAiStatus, selectPlanner } from './studyPlannerSlice';
import {
  DIFFICULTIES, KNOWLEDGE_LEVELS, LEARNING_GOALS, MAX_TOPICS, PREFERRED_TIMES, WEEKDAYS, diffDays, estimatePlan, formatMinutes,
  labelOf, moveItem, toCreatePayload, todayKey, validatePlanForm,
} from './planUtils';
import { AiStatusNotice, aiAvailable } from './components/PlannerBits';

let rowId = 0;
const newTopic = (name = '') => ({ key: `t${(rowId += 1)}`, name, description: '', known: false, difficult: false });
const MINUTE_PRESETS = [30, 60, 90, 120, 180];

const toValues = (form) => ({
  ...form,
  completedTopics: form.topics.filter((t) => t.known && t.name.trim()).map((t) => t.name.trim()),
  difficultTopics: form.topics.filter((t) => t.difficult && t.name.trim()).map((t) => t.name.trim()),
});

function ChipToggle({ pressed, onClick, children, label }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={label}
      onClick={onClick}
      className={cn('h-7 rounded-md border px-2.5 text-xs font-medium transition-colors', pressed ? 'border-primary bg-primary-soft text-primary-text' : 'border-border text-muted-foreground hover:bg-accent hover:text-foreground')}
    >
      {children}
    </button>
  );
}

export function CreateStudyPlanPage() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const toast = useToast();
  const { aiStatus } = useSelector(selectPlanner);
  const dateFormat = useSelector((s) => s.settings.dateFormat);
  const today = todayKey();
  const [form, setForm] = useState(() => ({
    courseName: '', examDate: '', startDate: '', courseDifficulty: '', topics: [newTopic(), newTopic()], dailyMinutes: 90, studyDays: [1, 2, 3, 4, 5],
    preferredTime: '', breakMinutes: '', knowledgeLevel: 'beginner', goal: 'pass', customGoal: '', instructions: '',
  }));
  const [touched, setTouched] = useState(false);
  const [serverErrors, setServerErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [paste, setPaste] = useState(null);
  const formRef = useRef(null);

  useEffect(() => { dispatch(fetchAiStatus()); }, [dispatch]);

  const values = toValues(form);
  const errors = touched ? { ...validatePlanForm(values, today), ...serverErrors } : serverErrors;
  const estimate = useMemo(() => estimatePlan({ ...form, startDate: form.startDate || today }), [form, today]);
  const set = (field) => (eventOrValue) => {
    const value = eventOrValue?.target ? eventOrValue.target.value : eventOrValue;
    setForm((f) => ({ ...f, [field]: value }));
    setServerErrors((e) => ({ ...e, [field]: undefined }));
  };
  const setTopic = (index, changes) => setForm((f) => ({ ...f, topics: f.topics.map((t, i) => (i === index ? { ...t, ...changes } : t)) }));
  const toggleDay = (day) => setForm((f) => ({ ...f, studyDays: f.studyDays.includes(day) ? f.studyDays.filter((d) => d !== day) : [...f.studyDays, day] }));
  const addPasted = () => {
    const existing = new Set(form.topics.map((t) => t.name.trim().toLowerCase()).filter(Boolean));
    const names = [...new Set(paste.split(/\r?\n|;/).map((x) => x.replace(/^[\s\-*•\d.)]+/, '').trim()).filter((x) => x && !existing.has(x.toLowerCase())))];
    setForm((f) => ({ ...f, topics: [...f.topics.filter((t) => t.name.trim()), ...names.map((n) => newTopic(n.slice(0, 120)))].slice(0, MAX_TOPICS) }));
    setPaste(null);
  };

  const submit = async (e) => {
    e.preventDefault();
    setTouched(true);
    const clientErrors = validatePlanForm(values, today);
    if (Object.keys(clientErrors).length) {
      requestAnimationFrame(() => formRef.current?.querySelector('[aria-invalid="true"], [data-error="true"]')?.focus());
      return;
    }
    setSubmitting(true);
    try {
      const bundle = await plannerApi.create(toCreatePayload(values));
      dispatch(bundleReceived(bundle));
      toast({ title: 'Generating your study plan', description: 'The AI is building your schedule now.', variant: 'success' });
      navigate(`/study-planner/${bundle.plan.id}`);
    } catch (error) {
      const details = error?.response?.data?.error?.details;
      if (details?.length) setServerErrors(Object.fromEntries(details.map((d) => [d.field.split('.')[0], d.message])));
      toast({ title: 'Could not create the plan', description: errorMessage(error), variant: 'destructive' });
      dispatch(fetchAiStatus());
    } finally {
      setSubmitting(false);
    }
  };

  const canGenerate = aiAvailable(aiStatus);
  const namedTopics = form.topics.filter((t) => t.name.trim());

  return (
    <>
      <PageHeader title="Create study plan" breadcrumbs={[{ label: 'AI Study Planner', to: '/study-planner' }, { label: 'New plan' }]} description="Tell us about your course and your time. The AI turns it into a realistic, day-by-day schedule you can edit." />
      <AiStatusNotice aiStatus={aiStatus} className="mb-6" />
      <form ref={formRef} onSubmit={submit} noValidate className="grid gap-6 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-6 lg:col-span-2">
          <Card>
            <CardHeader title="Course and exam" icon={BookOpen} />
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <Field id="courseName" label="Course or subject" required error={errors.courseName} className="sm:col-span-2">
                <Input {...fieldA11y('courseName', errors.courseName)} value={form.courseName} onChange={set('courseName')} maxLength={120} placeholder="e.g. Calculus I" autoFocus />
              </Field>
              <Field id="examDate" label="Exam or target date" required error={errors.examDate}>
                <Input {...fieldA11y('examDate', errors.examDate)} type="date" min={today} value={form.examDate} onChange={set('examDate')} />
              </Field>
              <Field id="startDate" label="Start studying on" hint="Optional. Defaults to today." error={errors.startDate}>
                <Input {...fieldA11y('startDate', errors.startDate, 'hint')} type="date" min={today} max={form.examDate || undefined} value={form.startDate} onChange={set('startDate')} />
              </Field>
              <Field id="courseDifficulty" label="Course difficulty" hint="Optional">
                <Select id="courseDifficulty" value={form.courseDifficulty} onChange={set('courseDifficulty')} options={DIFFICULTIES} placeholder="Not sure" />
              </Field>
            </CardContent>
          </Card>

          <Card>
            <CardHeader
              title="Topics and chapters"
              icon={ClipboardList}
              description="Add them in any order; you can reorder them. Mark topics you already know or find difficult."
              action={<Button type="button" variant="ghost" size="sm" onClick={() => setPaste(paste === null ? '' : null)}><ListPlus /> Paste a list</Button>}
            />
            <CardContent className="flex flex-col gap-3">
              {paste !== null && (
                <div className="flex flex-col gap-2 rounded-lg border border-border bg-muted/40 p-3">
                  <Field id="pasteTopics" label="One topic per line">
                    <Textarea id="pasteTopics" rows={4} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={'Limits\nDerivatives\nIntegration'} />
                  </Field>
                  <div className="flex justify-end gap-2">
                    <Button type="button" variant="ghost" size="sm" onClick={() => setPaste(null)}>Cancel</Button>
                    <Button type="button" size="sm" onClick={addPasted} disabled={!paste.trim()}>Add topics</Button>
                  </div>
                </div>
              )}
              <ol className="flex flex-col gap-2" aria-label="Topics" data-error={errors.topics ? 'true' : undefined} tabIndex={errors.topics ? -1 : undefined}>
                {form.topics.map((topic, index) => (
                  <li key={topic.key} className="flex flex-col gap-2 rounded-lg border border-border p-2.5 sm:flex-row sm:items-center">
                    <span className="hidden w-6 shrink-0 text-center text-xs text-muted-foreground tabular sm:block">{index + 1}</span>
                    <Input aria-label={`Topic ${index + 1}`} value={topic.name} maxLength={120} onChange={(e) => setTopic(index, { name: e.target.value })} placeholder={index === 0 ? 'e.g. Limits' : 'Topic or chapter'} className="flex-1" />
                    <div className="flex items-center gap-1.5">
                      <ChipToggle pressed={topic.known} label={`Already know ${topic.name || `topic ${index + 1}`}`} onClick={() => setTopic(index, { known: !topic.known, difficult: false })}>Known</ChipToggle>
                      <ChipToggle pressed={topic.difficult} label={`Find ${topic.name || `topic ${index + 1}`} difficult`} onClick={() => setTopic(index, { difficult: !topic.difficult, known: false })}>Difficult</ChipToggle>
                      <span className="ml-auto flex items-center sm:ml-1">
                        <Button type="button" variant="subtle" size="icon-sm" aria-label={`Move ${topic.name || `topic ${index + 1}`} up`} disabled={index === 0} onClick={() => setForm((f) => ({ ...f, topics: moveItem(f.topics, index, index - 1) }))}><ArrowUp /></Button>
                        <Button type="button" variant="subtle" size="icon-sm" aria-label={`Move ${topic.name || `topic ${index + 1}`} down`} disabled={index === form.topics.length - 1} onClick={() => setForm((f) => ({ ...f, topics: moveItem(f.topics, index, index + 1) }))}><ArrowDown /></Button>
                        <Button type="button" variant="subtle" size="icon-sm" aria-label={`Remove ${topic.name || `topic ${index + 1}`}`} disabled={form.topics.length === 1} onClick={() => setForm((f) => ({ ...f, topics: f.topics.filter((_, i) => i !== index) }))}><Trash2 /></Button>
                      </span>
                    </div>
                  </li>
                ))}
              </ol>
              {errors.topics && <p role="alert" className="text-small text-destructive-text">{errors.topics}</p>}
              <div className="flex items-center justify-between gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setForm((f) => ({ ...f, topics: [...f.topics, newTopic()] }))} disabled={form.topics.length >= MAX_TOPICS}><Plus /> Add topic</Button>
                <span className="text-small text-muted-foreground">{namedTopics.length}/{MAX_TOPICS} topics</span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader title="Your study time" icon={CalendarDays} />
            <CardContent className="flex flex-col gap-5">
              <Field id="dailyMinutes" label="Available study time per day (minutes)" required error={errors.dailyMinutes}>
                <div className="flex flex-wrap items-center gap-2">
                  <Input {...fieldA11y('dailyMinutes', errors.dailyMinutes)} type="number" inputMode="numeric" min={15} max={720} step={5} value={form.dailyMinutes} onChange={(e) => set('dailyMinutes')(e.target.value === '' ? '' : Number(e.target.value))} className="w-28" />
                  {MINUTE_PRESETS.map((m) => <ChipToggle key={m} pressed={Number(form.dailyMinutes) === m} onClick={() => set('dailyMinutes')(m)}>{formatMinutes(m)}</ChipToggle>)}
                </div>
              </Field>
              <fieldset data-error={errors.studyDays ? 'true' : undefined}>
                <legend className="text-label text-foreground">Study days <span className="text-destructive-text" aria-hidden="true">*</span></legend>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {WEEKDAYS.map((d) => (
                    <button key={d.value} type="button" aria-pressed={form.studyDays.includes(d.value)} aria-label={d.label} onClick={() => toggleDay(d.value)} className={cn('h-9 w-12 rounded-lg border text-sm font-medium transition-colors', form.studyDays.includes(d.value) ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-muted-foreground hover:bg-accent')}>{d.short}</button>
                  ))}
                </div>
                {errors.studyDays && <p role="alert" className="mt-1.5 text-small text-destructive-text">{errors.studyDays}</p>}
              </fieldset>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field id="preferredTime" label="Preferred study time" hint="Optional">
                  <Select id="preferredTime" value={form.preferredTime} onChange={set('preferredTime')} options={PREFERRED_TIMES.slice(1)} placeholder="No preference" />
                </Field>
                <Field id="breakMinutes" label="Break between sessions (minutes)" hint="Optional" error={errors.breakMinutes}>
                  <Input {...fieldA11y('breakMinutes', errors.breakMinutes, 'hint')} type="number" inputMode="numeric" min={0} max={60} value={form.breakMinutes} onChange={set('breakMinutes')} />
                </Field>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader title="Level and goal" icon={Target} />
            <CardContent className="flex flex-col gap-5">
              <div className="flex flex-col gap-2">
                <span className="text-label text-foreground">Current knowledge level</span>
                <SegmentedControl label="Current knowledge level" options={KNOWLEDGE_LEVELS} value={form.knowledgeLevel} onChange={set('knowledgeLevel')} className="self-start" />
              </div>
              <fieldset>
                <legend className="text-label text-foreground">Learning goal</legend>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {LEARNING_GOALS.map((g) => (
                    <label key={g.value} className="flex cursor-pointer items-center gap-3 rounded-lg border border-border p-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary-soft/50">
                      <input type="radio" name="goal" value={g.value} checked={form.goal === g.value} onChange={set('goal')} className="accent-[var(--primary)]" />
                      {g.label}
                    </label>
                  ))}
                </div>
              </fieldset>
              {form.goal === 'custom' && (
                <Field id="customGoal" label="Describe your goal" required error={errors.customGoal}>
                  <Input {...fieldA11y('customGoal', errors.customGoal)} value={form.customGoal} maxLength={300} onChange={set('customGoal')} placeholder="e.g. Be ready for the department placement test" />
                </Field>
              )}
              <Field id="instructions" label="Additional instructions" hint={`Optional · ${form.instructions.length}/1000`} error={errors.instructions}>
                <Textarea {...fieldA11y('instructions', errors.instructions, 'hint')} rows={3} maxLength={1000} value={form.instructions} onChange={set('instructions')} placeholder="e.g. I learn best with worked examples. Keep Sundays light." />
              </Field>
            </CardContent>
          </Card>
        </div>

        <aside className="lg:sticky lg:top-20 lg:self-start" aria-label="Plan summary">
          <Card>
            <CardHeader title="Summary" icon={Sparkles} description="Check this before generating." />
            <CardContent className="flex flex-col gap-3 text-sm">
              <dl className="flex flex-col gap-2.5">
                {[
                  ['Course', form.courseName.trim() || '—'],
                  ['Goal', form.goal === 'custom' ? form.customGoal.trim() || 'Custom goal' : labelOf(LEARNING_GOALS, form.goal)],
                  ['Level', labelOf(KNOWLEDGE_LEVELS, form.knowledgeLevel)],
                  ['Exam date', form.examDate ? formatDate(fromDateKey(form.examDate), dateFormat) : '—'],
                  ['Days until exam', form.examDate && form.examDate > today ? diffDays(form.examDate, today) : '—'],
                  ['Study days', estimate.studyDayCount || '—'],
                  ['Total study time', estimate.totalMinutes ? formatMinutes(estimate.totalMinutes) : '—'],
                  ['Per topic', namedTopics.length && estimate.totalMinutes ? `≈ ${formatMinutes(estimate.minutesPerTopic)}` : '—'],
                  ['Topics', `${namedTopics.length}${values.difficultTopics.length ? ` · ${values.difficultTopics.length} difficult` : ''}${values.completedTopics.length ? ` · ${values.completedTopics.length} known` : ''}`],
                ].map(([label, value]) => (
                  <div key={label} className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="truncate text-right font-medium text-foreground tabular">{value}</dd>
                  </div>
                ))}
              </dl>
              {estimate.tight && (
                <p className="flex items-start gap-2 rounded-lg bg-warning-soft px-3 py-2 text-small text-warning-text">
                  <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  That is less than an hour per topic. The AI will prioritise the most important topics and practice.
                </p>
              )}
              {touched && Object.values(errors).some(Boolean) && (
                <p role="alert" className="flex items-start gap-2 text-small text-destructive-text"><X className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> Fix the highlighted fields to continue.</p>
              )}
              <Button type="submit" size="lg" className="mt-1 w-full" loading={submitting} disabled={!canGenerate}>
                <Sparkles /> Generate study plan
              </Button>
              <p className="text-xs text-muted-foreground">Your course details are sent to the configured AI provider to create the schedule. You can edit everything afterwards.</p>
            </CardContent>
          </Card>
        </aside>
      </form>
    </>
  );
}
