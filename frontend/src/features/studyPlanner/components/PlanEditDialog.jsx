import { useState } from 'react';
import { Button, Dialog, Field, Input, Select, Textarea, fieldA11y } from '@/components/ui';
import { cn } from '@/lib/cn';
import { DIFFICULTIES, KNOWLEDGE_LEVELS, LEARNING_GOALS, PREFERRED_TIMES, WEEKDAYS } from '../planUtils';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function PlanEditForm({ bundle, onSubmit }) {
  const { plan, topics } = bundle;
  const initial = {
    title: plan.title, courseName: plan.courseName, summary: plan.overview?.summary ?? '', examDate: plan.inputs.examDate, startDate: plan.inputs.startDate,
    dailyMinutes: plan.inputs.dailyMinutes, studyDays: plan.inputs.studyDays, knowledgeLevel: plan.inputs.knowledgeLevel, goal: plan.inputs.goal,
    customGoal: plan.inputs.customGoal ?? '', preferredTime: plan.inputs.preferredTime ?? '', breakMinutes: plan.inputs.breakMinutes ?? '',
    courseDifficulty: plan.inputs.courseDifficulty ?? '', instructions: plan.inputs.instructions ?? '', difficultTopics: plan.inputs.difficultTopics ?? [],
  };
  const [v, setV] = useState(initial);
  const [errors, setErrors] = useState({});
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));
  const toggle = (k, value) => setV((x) => ({ ...x, [k]: x[k].includes(value) ? x[k].filter((y) => y !== value) : [...x[k], value] }));

  const submit = (e) => {
    e.preventDefault();
    const next = {};
    if (!v.title.trim()) next.title = 'Enter a title.';
    if (v.courseName.trim().length < 2) next.courseName = 'Use at least 2 characters.';
    if (!v.examDate || v.examDate <= v.startDate) next.examDate = 'The exam date must be after the start date.';
    const daily = Number(v.dailyMinutes);
    if (!Number.isInteger(daily) || daily < 15 || daily > 720) next.dailyMinutes = 'Enter 15 to 720 minutes.';
    if (!v.studyDays.length) next.studyDays = 'Choose at least one day.';
    if (v.goal === 'custom' && !v.customGoal.trim()) next.customGoal = 'Describe your goal.';
    const brk = v.breakMinutes === '' ? null : Number(v.breakMinutes);
    if (brk !== null && (!Number.isInteger(brk) || brk < 0 || brk > 60)) next.breakMinutes = 'Enter 0 to 60 minutes.';
    setErrors(next);
    if (Object.keys(next).length) return;
    const normalized = { ...v, title: v.title.trim(), courseName: v.courseName.trim(), summary: v.summary.trim(), customGoal: v.goal === 'custom' ? v.customGoal.trim() : '', instructions: v.instructions.trim(), dailyMinutes: daily, breakMinutes: brk, preferredTime: v.preferredTime || null, courseDifficulty: v.courseDifficulty || null };
    const base = { ...initial, breakMinutes: initial.breakMinutes === '' ? null : initial.breakMinutes, preferredTime: initial.preferredTime || null, courseDifficulty: initial.courseDifficulty || null };
    const body = Object.fromEntries(Object.entries(normalized).filter(([k, value]) => !same(value, base[k])));
    onSubmit(body);
  };

  return (
    <form id="plan-edit-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="pe-title" label="Plan title" required error={errors.title}><Input {...fieldA11y('pe-title', errors.title)} value={v.title} maxLength={160} onChange={set('title')} /></Field>
        <Field id="pe-course" label="Course name" required error={errors.courseName}><Input {...fieldA11y('pe-course', errors.courseName)} value={v.courseName} maxLength={120} onChange={set('courseName')} /></Field>
        <Field id="pe-start" label="Start date"><Input id="pe-start" type="date" value={v.startDate} onChange={set('startDate')} /></Field>
        <Field id="pe-exam" label="Exam date" required error={errors.examDate}><Input {...fieldA11y('pe-exam', errors.examDate)} type="date" value={v.examDate} onChange={set('examDate')} /></Field>
        <Field id="pe-daily" label="Study minutes per day" error={errors.dailyMinutes}><Input {...fieldA11y('pe-daily', errors.dailyMinutes)} type="number" min={15} max={720} value={v.dailyMinutes} onChange={set('dailyMinutes')} /></Field>
        <Field id="pe-break" label="Break minutes" hint="Optional" error={errors.breakMinutes}><Input {...fieldA11y('pe-break', errors.breakMinutes, 'hint')} type="number" min={0} max={60} value={v.breakMinutes} onChange={set('breakMinutes')} /></Field>
        <Field id="pe-level" label="Knowledge level"><Select id="pe-level" value={v.knowledgeLevel} onChange={set('knowledgeLevel')} options={KNOWLEDGE_LEVELS} /></Field>
        <Field id="pe-goal" label="Learning goal"><Select id="pe-goal" value={v.goal} onChange={set('goal')} options={LEARNING_GOALS} /></Field>
        {v.goal === 'custom' && <Field id="pe-custom" label="Custom goal" required error={errors.customGoal} className="sm:col-span-2"><Input {...fieldA11y('pe-custom', errors.customGoal)} value={v.customGoal} maxLength={300} onChange={set('customGoal')} /></Field>}
        <Field id="pe-time" label="Preferred study time"><Select id="pe-time" value={v.preferredTime} onChange={set('preferredTime')} options={PREFERRED_TIMES.slice(1)} placeholder="No preference" /></Field>
        <Field id="pe-diff" label="Course difficulty"><Select id="pe-diff" value={v.courseDifficulty} onChange={set('courseDifficulty')} options={DIFFICULTIES} placeholder="Not specified" /></Field>
      </div>
      <fieldset>
        <legend className="text-label text-foreground">Study days</legend>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {WEEKDAYS.map((d) => <button key={d.value} type="button" aria-pressed={v.studyDays.includes(d.value)} aria-label={d.label} onClick={() => toggle('studyDays', d.value)} className={cn('h-8 w-11 rounded-lg border text-xs font-medium', v.studyDays.includes(d.value) ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-muted-foreground hover:bg-accent')}>{d.short}</button>)}
        </div>
        {errors.studyDays && <p role="alert" className="mt-1 text-small text-destructive-text">{errors.studyDays}</p>}
      </fieldset>
      {topics.length > 0 && (
        <fieldset>
          <legend className="text-label text-foreground">Difficult topics</legend>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {topics.map((t) => <button key={t.id} type="button" aria-pressed={v.difficultTopics.includes(t.name)} onClick={() => toggle('difficultTopics', t.name)} className={cn('h-7 rounded-md border px-2.5 text-xs font-medium', v.difficultTopics.includes(t.name) ? 'border-primary bg-primary-soft text-primary-text' : 'border-border text-muted-foreground hover:bg-accent')}>{t.name}</button>)}
          </div>
        </fieldset>
      )}
      <Field id="pe-summary" label="Plan summary"><Textarea id="pe-summary" rows={3} maxLength={2000} value={v.summary} onChange={set('summary')} /></Field>
      <Field id="pe-instr" label="Instructions for the AI" hint="Used next time you regenerate or adjust."><Textarea id="pe-instr" aria-describedby="pe-instr-hint" rows={2} maxLength={1000} value={v.instructions} onChange={set('instructions')} /></Field>
      <p className="text-small text-muted-foreground">Changing dates, study days or time does not move existing sessions. Use “Adjust plan” or “Regenerate” to update the schedule.</p>
    </form>
  );
}

export function PlanEditDialog({ open, bundle, onClose, onSubmit, saving }) {
  return (
    <Dialog open={open} onClose={onClose} size="xl" title="Edit study plan" footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" form="plan-edit-form" loading={saving}>Save changes</Button></>}>
      {open && bundle && <PlanEditForm bundle={bundle} onSubmit={onSubmit} />}
    </Dialog>
  );
}
