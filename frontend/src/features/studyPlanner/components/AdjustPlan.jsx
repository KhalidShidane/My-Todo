import { useState } from 'react';
import { Check, Sparkles, X } from 'lucide-react';
import { Badge, Button, Card, Checkbox, Dialog, Field, Input, Textarea, fieldA11y } from '@/components/ui';
import { formatDate, fromDateKey } from '@/lib/dates';
import { cn } from '@/lib/cn';
import { WEEKDAYS, formatMinutes, todayKey } from '../planUtils';

const EXAMPLES = ['I missed three study days.', 'My exam was moved earlier.', 'I only have one hour per day now.', 'I am struggling with one of the topics.', 'I finished two topics ahead of schedule.'];

function AdjustForm({ plan, onSubmit }) {
  const [request, setRequest] = useState('');
  const [examDate, setExamDate] = useState(plan.inputs.examDate);
  const [dailyMinutes, setDailyMinutes] = useState(plan.inputs.dailyMinutes);
  const [studyDays, setStudyDays] = useState(plan.inputs.studyDays);
  const [preserveEdits, setPreserveEdits] = useState(true);
  const [errors, setErrors] = useState({});
  const today = todayKey();

  const submit = (e) => {
    e.preventDefault();
    const next = {};
    if (request.trim().length < 3) next.request = 'Describe what changed.';
    if (!examDate || examDate <= today) next.examDate = 'The exam date must be after today.';
    const minutes = Number(dailyMinutes);
    if (!Number.isInteger(minutes) || minutes < 15 || minutes > 720) next.dailyMinutes = 'Enter 15 to 720 minutes.';
    if (!studyDays.length) next.studyDays = 'Choose at least one day.';
    setErrors(next);
    if (Object.keys(next).length) return;
    const body = { request: request.trim(), preserveEdits };
    if (examDate !== plan.inputs.examDate) body.examDate = examDate;
    if (minutes !== plan.inputs.dailyMinutes) body.dailyMinutes = minutes;
    if ([...studyDays].sort().join() !== [...plan.inputs.studyDays].sort().join()) body.studyDays = studyDays;
    onSubmit(body);
  };

  return (
    <form id="adjust-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
      <Field id="adj-request" label="What changed?" required error={errors.request} hint="The AI only reworks unfinished sessions. You will review the changes before anything is applied.">
        <Textarea {...fieldA11y('adj-request', errors.request, 'hint')} rows={3} maxLength={1000} value={request} onChange={(e) => setRequest(e.target.value)} placeholder="e.g. I missed three study days and I am struggling with derivatives." autoFocus />
      </Field>
      <div className="flex flex-wrap gap-1.5">
        {EXAMPLES.map((x) => <button key={x} type="button" onClick={() => setRequest(x)} className="rounded-full border border-border px-2.5 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground">{x}</button>)}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="adj-exam" label="Exam date" error={errors.examDate}>
          <Input {...fieldA11y('adj-exam', errors.examDate)} type="date" min={today} value={examDate} onChange={(e) => setExamDate(e.target.value)} />
        </Field>
        <Field id="adj-minutes" label="Study time per day (minutes)" error={errors.dailyMinutes}>
          <Input {...fieldA11y('adj-minutes', errors.dailyMinutes)} type="number" inputMode="numeric" min={15} max={720} value={dailyMinutes} onChange={(e) => setDailyMinutes(e.target.value === '' ? '' : Number(e.target.value))} />
        </Field>
      </div>
      <fieldset>
        <legend className="text-label text-foreground">Study days</legend>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {WEEKDAYS.map((d) => (
            <button key={d.value} type="button" aria-pressed={studyDays.includes(d.value)} aria-label={d.label} onClick={() => setStudyDays((s) => (s.includes(d.value) ? s.filter((x) => x !== d.value) : [...s, d.value]))} className={cn('h-8 w-11 rounded-lg border text-xs font-medium', studyDays.includes(d.value) ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-muted-foreground hover:bg-accent')}>{d.short}</button>
          ))}
        </div>
        {errors.studyDays && <p role="alert" className="mt-1 text-small text-destructive-text">{errors.studyDays}</p>}
      </fieldset>
      <Checkbox id="adj-preserve" checked={preserveEdits} onChange={(e) => setPreserveEdits(e.target.checked)} label={<span className="text-sm font-medium text-foreground">Keep sessions I edited, added or wrote notes on</span>} />
    </form>
  );
}

export function AdjustDialog({ open, plan, onClose, onSubmit, submitting }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title="Adjust my study plan"
      description="Tell the AI what changed. Completed sessions and sessions in My Tasks are never touched."
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" form="adjust-form" loading={submitting}><Sparkles /> Propose changes</Button></>}
    >
      {open && <AdjustForm plan={plan} onSubmit={onSubmit} />}
    </Dialog>
  );
}

/** Review card for a pending AI adjustment: nothing changes until the user applies it. */
export function AdjustmentPreview({ proposal, dateFormat, onApply, onDiscard, busy }) {
  const { diff } = proposal;
  const changedDays = diff.byDate.filter((d) => d.beforeMinutes !== d.afterMinutes || d.beforeCount !== d.afterCount);
  const patch = proposal.inputsPatch ?? {};
  return (
    <Card className="mb-6 border-primary/40 p-5" aria-label="Proposed adjustment">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-section-title text-foreground"><Sparkles className="size-4 text-primary-text" aria-hidden="true" /> Review the proposed changes</p>
          <p className="mt-1 text-small text-muted-foreground">You asked: “{proposal.request}”</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={onDiscard} disabled={busy}><X /> Discard</Button>
          <Button onClick={onApply} loading={busy}><Check /> Apply changes</Button>
        </div>
      </div>
      {proposal.changeSummary && <p className="mt-3 text-body text-foreground">{proposal.changeSummary}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <Badge variant="destructive">{diff.removedCount} sessions replaced · {formatMinutes(diff.removedMinutes)}</Badge>
        <Badge variant="success">{diff.addedCount} new sessions · {formatMinutes(diff.addedMinutes)}</Badge>
        <Badge variant="outline">{diff.keptCount} kept unchanged</Badge>
        {patch.examDate && <Badge variant="warning">Exam date → {formatDate(fromDateKey(patch.examDate), dateFormat)}</Badge>}
        {patch.dailyMinutes && <Badge variant="warning">Daily time → {formatMinutes(patch.dailyMinutes)}</Badge>}
        {patch.studyDays && <Badge variant="warning">Study days → {WEEKDAYS.filter((d) => patch.studyDays.includes(d.value)).map((d) => d.short).join(', ')}</Badge>}
      </div>
      {changedDays.length > 0 && (
        <div className="scrollbar-thin mt-4 max-h-64 overflow-y-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <caption className="sr-only">Study time per day before and after the adjustment</caption>
            <thead className="sticky top-0 bg-muted text-xs text-muted-foreground">
              <tr><th scope="col" className="px-3 py-2 text-left font-medium">Day</th><th scope="col" className="px-3 py-2 text-right font-medium">Before</th><th scope="col" className="px-3 py-2 text-right font-medium">After</th></tr>
            </thead>
            <tbody className="divide-y divide-border">
              {changedDays.map((d) => (
                <tr key={d.date}>
                  <td className="px-3 py-1.5 text-foreground">{formatDate(fromDateKey(d.date), dateFormat)}</td>
                  <td className="px-3 py-1.5 text-right text-muted-foreground tabular">{d.beforeCount ? `${d.beforeCount} · ${formatMinutes(d.beforeMinutes)}` : '—'}</td>
                  <td className={cn('px-3 py-1.5 text-right tabular', d.afterMinutes > d.beforeMinutes ? 'text-success-text' : d.afterMinutes < d.beforeMinutes ? 'text-warning-text' : 'text-foreground')}>{d.afterCount ? `${d.afterCount} · ${formatMinutes(d.afterMinutes)}` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
