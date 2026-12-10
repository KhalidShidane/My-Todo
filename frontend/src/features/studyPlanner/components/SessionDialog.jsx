import { useState } from 'react';
import { Button, Dialog, Field, Input, Select, Textarea, fieldA11y } from '@/components/ui';
import { PRIORITIES, SESSION_TYPES, formatMinutes } from '../planUtils';

const lines = (text) => text.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 6);

function SessionForm({ session, topics, plan, defaultDate, onSubmit }) {
  const [v, setV] = useState(() => ({
    title: session?.title ?? '',
    topicId: session?.topicId ?? '',
    date: session?.date ?? defaultDate ?? plan.inputs.startDate,
    durationMinutes: session?.durationMinutes ?? 45,
    type: session?.type ?? 'learning',
    priority: session?.priority ?? 'medium',
    description: session?.description ?? '',
    objectives: (session?.objectives ?? []).join('\n'),
    activities: (session?.activities ?? []).join('\n'),
    notes: session?.notes ?? '',
    actualMinutes: session?.actualMinutes ?? '',
  }));
  const [errors, setErrors] = useState({});
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e.target.value }));

  const submit = (e) => {
    e.preventDefault();
    const next = {};
    if (!v.title.trim()) next.title = 'Enter a title.';
    const d = Number(v.durationMinutes);
    if (!Number.isInteger(d) || d < 5 || d > 300) next.durationMinutes = 'Enter 5 to 300 minutes.';
    if (!v.date || v.date < plan.inputs.startDate || v.date > plan.inputs.examDate) next.date = `Choose a date between ${plan.inputs.startDate} and ${plan.inputs.examDate}.`;
    const actual = v.actualMinutes === '' ? null : Number(v.actualMinutes);
    if (actual !== null && (!Number.isInteger(actual) || actual < 0 || actual > 1440)) next.actualMinutes = 'Enter 0 to 1440 minutes.';
    setErrors(next);
    if (Object.keys(next).length) return;
    const body = { title: v.title.trim(), topicId: v.topicId || null, date: v.date, durationMinutes: d, type: v.type, priority: v.priority, description: v.description.trim(), objectives: lines(v.objectives), activities: lines(v.activities), notes: v.notes.trim() };
    if (session) body.actualMinutes = actual;
    else if (actual !== null) body.actualMinutes = actual;
    onSubmit(body);
  };

  return (
    <form id="session-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
      {session?.userEdited && session.origin === 'ai' && session.aiOriginal?.title && (
        <p className="rounded-lg bg-muted/60 px-3 py-2 text-small text-muted-foreground">AI original: “{session.aiOriginal.title}” on {session.aiOriginal.date}, {formatMinutes(session.aiOriginal.durationMinutes)}.</p>
      )}
      <Field id="s-title" label="Title" required error={errors.title}>
        <Input {...fieldA11y('s-title', errors.title)} value={v.title} maxLength={200} onChange={set('title')} autoFocus />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="s-topic" label="Topic">
          <Select id="s-topic" value={v.topicId} onChange={set('topicId')} options={topics.map((t) => ({ value: t.id, label: t.name }))} placeholder="General / mixed" />
        </Field>
        <Field id="s-date" label="Date" required error={errors.date}>
          <Input {...fieldA11y('s-date', errors.date)} type="date" min={plan.inputs.startDate} max={plan.inputs.examDate} value={v.date} onChange={set('date')} />
        </Field>
        <Field id="s-duration" label="Duration (minutes)" required error={errors.durationMinutes}>
          <Input {...fieldA11y('s-duration', errors.durationMinutes)} type="number" inputMode="numeric" min={5} max={300} step={5} value={v.durationMinutes} onChange={set('durationMinutes')} />
        </Field>
        <Field id="s-type" label="Session type">
          <Select id="s-type" value={v.type} onChange={set('type')} options={SESSION_TYPES} />
        </Field>
        <Field id="s-priority" label="Priority">
          <Select id="s-priority" value={v.priority} onChange={set('priority')} options={PRIORITIES} />
        </Field>
        <Field id="s-actual" label="Time actually spent (minutes)" hint="Optional" error={errors.actualMinutes}>
          <Input {...fieldA11y('s-actual', errors.actualMinutes, 'hint')} type="number" inputMode="numeric" min={0} max={1440} value={v.actualMinutes} onChange={set('actualMinutes')} />
        </Field>
      </div>
      <Field id="s-description" label="Description">
        <Textarea id="s-description" rows={2} maxLength={1000} value={v.description} onChange={set('description')} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="s-objectives" label="Learning objectives" hint="One per line">
          <Textarea id="s-objectives" aria-describedby="s-objectives-hint" rows={3} value={v.objectives} onChange={set('objectives')} />
        </Field>
        <Field id="s-activities" label="Activities" hint="One per line">
          <Textarea id="s-activities" aria-describedby="s-activities-hint" rows={3} value={v.activities} onChange={set('activities')} />
        </Field>
      </div>
      <Field id="s-notes" label="Personal notes" hint={`${v.notes.length}/4000`}>
        <Textarea id="s-notes" rows={3} maxLength={4000} value={v.notes} onChange={set('notes')} placeholder="What worked, what to revisit…" />
      </Field>
    </form>
  );
}

/** Add or edit a session. `session` null means a new session. */
export function SessionDialog({ open, session, topics, plan, defaultDate, onClose, onSubmit, saving }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title={session ? 'Edit session' : 'Add session'}
      description={session ? 'Your changes are kept when the plan is regenerated.' : 'Add your own session to this plan.'}
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" form="session-form" loading={saving}>{session ? 'Save changes' : 'Add session'}</Button></>}
    >
      {open && <SessionForm key={session?.id ?? 'new'} session={session} topics={topics} plan={plan} defaultDate={defaultDate} onSubmit={onSubmit} />}
    </Dialog>
  );
}

/** Small dialog for "Change date". */
export function RescheduleDialog({ session, plan, onClose, onSubmit }) {
  const [date, setDate] = useState(session?.date ?? '');
  const invalid = !date || date < plan.inputs.startDate || date > plan.inputs.examDate;
  return (
    <Dialog
      open={Boolean(session)}
      onClose={onClose}
      size="sm"
      title="Change session date"
      description={session?.title}
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={invalid} onClick={() => onSubmit(date)}>Move session</Button></>}
    >
      <Field id="r-date" label="New date" hint={`Between ${plan.inputs.startDate} and ${plan.inputs.examDate}`}>
        <Input id="r-date" aria-describedby="r-date-hint" type="date" min={plan.inputs.startDate} max={plan.inputs.examDate} value={date} onChange={(e) => setDate(e.target.value)} />
      </Field>
    </Dialog>
  );
}
