import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { X } from 'lucide-react';
import { Button, Dialog, Field, Input, Select, Textarea, fieldA11y } from '@/components/ui';
import { LIMITS, PRIORITIES, PRIORITY_LABELS, STATUS_LABELS, TASK_STATUSES } from '@/lib/constants';
import { buildDueDate, toDateKey, toTimeValue } from '@/lib/dates';
import { isValid, validateRequiredText } from '@/lib/validation';
import { taskDialogClosed } from '@/state/uiSlice';
import { toastShown } from '@/state/toastSlice';
import { apiClient, errorMessage } from '@/services/apiClient';
import { taskServerAdded, taskUpdated } from '../tasksSlice';


function initialValues(task, defaults) {
  if (task) {
    return {
      title: task.title,
      description: task.description ?? '',
      reminderAt: task.reminderAt ? new Date(new Date(task.reminderAt).getTime() - new Date(task.reminderAt).getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : '',
      recurrence: task.recurrence?.frequency ?? '',
      recurrenceInterval: task.recurrence?.interval ?? 1,
      status: task.status,
      priority: task.priority,
      dueDateKey: task.dueDate ? toDateKey(task.dueDate) : '',
      dueTime: task.dueDate && !task.allDay ? toTimeValue(task.dueDate) : '',
    };
  }
  return {
    title: '',
    description: '',
    reminderAt: '', recurrence: '', recurrenceInterval: 1,
    status: 'todo',
    priority: defaults?.priority ?? 'medium',
    dueDateKey: defaults?.dueDateKey ?? '',
    dueTime: defaults?.time ?? '',
  };
}

function validate(values) {
  return {
    title: validateRequiredText(values.title, 'Title', LIMITS.title),
    recurrenceInterval: values.recurrence && (!Number.isInteger(Number(values.recurrenceInterval)) || Number(values.recurrenceInterval) < 1 || Number(values.recurrenceInterval) > 365) ? 'Use an interval from 1 to 365.' : '',
    dueTime: values.dueTime && !values.dueDateKey ? 'Pick a date for this time.' : '',
  };
}

function TaskForm({ task, defaults, onDone, onSavingChange }) {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const settings = useSelector((s) => s.settings);
  const [values, setValues] = useState(() => initialValues(task, { ...defaults, priority: defaults?.priority ?? settings.defaultPriority }));
  const [errors, setErrors] = useState({});
  const [submitted, setSubmitted] = useState(false);

  const set = (field) => (e) => {
    const next = { ...values, [field]: e.target.value };
    setValues(next);
    if (submitted) setErrors(validate(next));
  };

  const submit = async (e) => {
    e.preventDefault();
    setSubmitted(true);
    const result = validate(values);
    setErrors(result);
    if (!isValid(result)) {
      const firstInvalid = Object.keys(result).find((k) => result[k]);
      document.getElementById(`task-${firstInvalid}`)?.focus();
      return;
    }
    onSavingChange(true);
    const payload = {
      title: values.title.trim(),
      description: values.description.trim(),
      reminderAt: values.reminderAt ? new Date(values.reminderAt).toISOString() : null,
      recurrence: values.recurrence ? { frequency: values.recurrence, interval: Number(values.recurrenceInterval) } : null,
      status: values.status,
      priority: values.priority,
      ...buildDueDate(values.dueDateKey, values.dueTime),
    };
    if (task) {
      dispatch(taskUpdated({ id: task.id, changes: payload }));
      dispatch(toastShown({ title: 'Task updated', description: payload.title, variant: 'success' }));
    } else {
      try {
        const { data } = await apiClient.post('/tasks', payload);
        dispatch(taskServerAdded(data.data));
        dispatch(toastShown({ title: 'Task created', description: payload.title, variant: 'success' }));
      } catch (error) {
        const details = error.response?.data?.error?.details;
        const detailMessage = Array.isArray(details) && details.length
          ? details.map(({ field, message }) => `${field}: ${message}`).join(' ')
          : '';
        dispatch(toastShown({ title: 'Could not create task', description: detailMessage || errorMessage(error), variant: 'destructive' }));
        onSavingChange(false);
        return;
      }
    }
    onDone();
    if (!task) navigate('/tasks', { replace: true });
  };

  return (
    <form id="task-form" onSubmit={submit} noValidate className="flex flex-col gap-5">
      <Field id="task-title" label="Title" required error={errors.title}>
        <Input {...fieldA11y('task-title', errors.title)} value={values.title} onChange={set('title')} placeholder="What needs to be done?" autoFocus />
      </Field>

      <Field id="task-description" label="Description" hint={`${values.description.length}/${LIMITS.description}`}>
        <Textarea
          {...fieldA11y('task-description', null, true)}
          value={values.description}
          maxLength={LIMITS.description}
          onChange={set('description')}
          rows={3}
          placeholder="Add more detailsâ€¦"
        />
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field id="task-status" label="Status">
          <Select id="task-status" value={values.status} onChange={set('status')} options={TASK_STATUSES.map((s) => ({ value: s, label: STATUS_LABELS[s] }))} />
        </Field>
        <Field id="task-priority" label="Priority">
          <Select id="task-priority" value={values.priority} onChange={set('priority')} options={PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABELS[p] }))} />
        </Field>
        <Field id="task-dueDateKey" label="Due date" hint="Leave the time empty for an all-day task.">
          <Input {...fieldA11y('task-dueDateKey', null, true)} type="date" value={values.dueDateKey} onChange={set('dueDateKey')} />
        </Field>
        <Field id="task-dueTime" label="Time (optional)" error={errors.dueTime}>
          <div className="flex gap-2">
            <Input {...fieldA11y('task-dueTime', errors.dueTime)} type="time" value={values.dueTime} onChange={set('dueTime')} className="flex-1" />
            {(values.dueDateKey || values.dueTime) && (
              <Button variant="ghost" size="icon" aria-label="Clear due date" onClick={() => setValues((v) => ({ ...v, dueDateKey: '', dueTime: '' }))}>
                <X />
              </Button>
            )}
          </div>
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="task-reminderAt" label="Reminder">
          <Input id="task-reminderAt" type="datetime-local" value={values.reminderAt} onChange={set('reminderAt')} />
        </Field>
        <div className="grid grid-cols-[1fr_100px] gap-2">
          <Field id="task-recurrence" label="Repeat">
            <Select id="task-recurrence" value={values.recurrence} onChange={set('recurrence')} placeholder="Does not repeat" options={['daily','weekly','monthly','yearly','custom'].map((v) => ({ value: v, label: v[0].toUpperCase() + v.slice(1) }))} />
          </Field>
          <Field id="task-recurrenceInterval" label="Every">
            <Input id="task-recurrenceInterval" type="number" min="1" max="365" value={values.recurrenceInterval} onChange={set('recurrenceInterval')} disabled={!values.recurrence} aria-invalid={errors.recurrenceInterval ? true : undefined} />
            {errors.recurrenceInterval && <p role="alert" className="text-small text-destructive-text">{errors.recurrenceInterval}</p>}
          </Field>
        </div>
      </div>
    </form>
  );
}

/** Global create/edit dialog driven by ui.taskDialog. */
export function TaskFormDialog() {
  const dispatch = useDispatch();
  const { open, taskId, defaults } = useSelector((s) => s.ui.taskDialog);
  const task = useSelector((s) => (taskId ? s.tasks.find((t) => t.id === taskId) : null));
  const [saving, setSaving] = useState(false);
  const close = () => { setSaving(false); dispatch(taskDialogClosed()); };
  const editing = Boolean(task);

  return (
    <Dialog
      open={open}
      onClose={close}
      size="lg"
      title={editing ? 'Edit task' : 'Add task'}
      description={editing ? 'Update the details of this task.' : 'Capture what needs doing. Only the title is required.'}
      footer={
        <>
          <Button variant="outline" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" form="task-form" disabled={saving}>
            {saving ? 'Savingâ€¦' : editing ? 'Save changes' : 'Add task'}
          </Button>
        </>
      }
    >
      {open && <TaskForm key={taskId ?? 'new'} task={task} defaults={defaults} onDone={close} onSavingChange={setSaving} />}
    </Dialog>
  );
}
