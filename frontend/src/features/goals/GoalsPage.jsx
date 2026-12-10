import { useEffect, useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { CalendarClock, CircleCheck, Clock3, Pencil, Plus, Target, Trash2 } from 'lucide-react';
import { Badge, Button, Card, Dialog, Field, Input, Select, Skeleton, Textarea, fieldA11y } from '@/components/ui';
import { PageHeader } from '@/components/common/PageHeader';
import { toastShown } from '@/state/toastSlice';
import { formatDate, fromDateKey } from '@/lib/dates';
import { apiClient, errorMessage } from '@/services/apiClient';

const PERIODS = [
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'yearly', label: 'Yearly' },
  { value: 'long-term', label: 'Long-term' },
];
function GoalForm({ goal, onSave }) {
  const [values, setValues] = useState(() => ({
    title: goal?.title ?? '',
    description: goal?.description ?? '',
    period: goal?.period ?? 'weekly',
    targetDate: goal?.targetDate ?? '',
  }));
  const [error, setError] = useState('');

  const submit = (event) => {
    event.preventDefault();
    const title = values.title.trim();
    if (!title) {
      setError('Enter a goal first.');
      return;
    }
    if (title.length > 120) {
      setError('Goal names must be 120 characters or fewer.');
      return;
    }
    onSave({ ...values, title, description: values.description.trim() });
  };
  const set = (field) => (event) => {
    setValues((current) => ({ ...current, [field]: event.target.value }));
    if (field === 'title') setError('');
  };

  return (
    <form id="goal-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
      <Field id="goal-title" label="Goal" required error={error}>
        <Input {...fieldA11y('goal-title', error)} value={values.title} maxLength={120} onChange={set('title')} placeholder="What do you want to achieve?" autoFocus />
      </Field>
      <Field id="goal-description" label="Details" hint={`${values.description.length}/500`}>
        <Textarea id="goal-description" value={values.description} maxLength={500} onChange={set('description')} rows={3} placeholder="Add a few details or steps." />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="goal-period" label="Timeframe">
          <Select id="goal-period" value={values.period} onChange={set('period')} options={PERIODS} />
        </Field>
        <Field id="goal-target-date" label="Target date" hint="Optional">
          <Input id="goal-target-date" type="date" value={values.targetDate} onChange={set('targetDate')} />
        </Field>
      </div>
    </form>
  );
}

function GoalsWorkspace({ userId }) {
  const dispatch = useDispatch();
  const dateFormat = useSelector((state) => state.settings.dateFormat);
  const [goals, setGoals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [dialog, setDialog] = useState({ open: false, goal: null });

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError('');
    const loadGoals = async () => {
      try {
        const { data } = await apiClient.get('/goals');
        let loaded = data.data;
        const legacyKey = `mt-goals:${userId}`;
        let legacy = [];
        try {
          const value = JSON.parse(localStorage.getItem(legacyKey) ?? '[]');
          if (Array.isArray(value)) legacy = value;
        } catch {
          // Discard malformed data from the previous local-only goals version.
        }
        const existing = new Set(loaded.map((goal) => `${goal.period}:${goal.title.trim().toLowerCase()}`));
        for (const goal of legacy) {
          if (!goal?.title?.trim() || !PERIODS.some((period) => period.value === goal.period)) continue;
          const key = `${goal.period}:${goal.title.trim().toLowerCase()}`;
          if (existing.has(key)) continue;
          const response = await apiClient.post('/goals', {
            title: goal.title.trim().slice(0, 120),
            description: typeof goal.description === 'string' ? goal.description.slice(0, 500) : '',
            period: goal.period,
            targetDate: /^\d{4}-\d{2}-\d{2}$/.test(goal.targetDate ?? '') ? goal.targetDate : '',
            status: goal.status === 'completed' ? 'completed' : 'active',
          });
          loaded = [response.data.data, ...loaded];
          existing.add(key);
        }
        try { localStorage.removeItem(legacyKey); } catch { /* The database remains the source of truth. */ }
        if (active) setGoals(loaded);
      } catch (error) {
        if (active) setLoadError(errorMessage(error));
      } finally {
        if (active) setLoading(false);
      }
    };
    loadGoals();
    return () => { active = false; };
  }, [userId, reloadKey]);

  const close = () => setDialog({ open: false, goal: null });
  const saveGoal = async (values) => {
    const existing = dialog.goal;
    try {
      const response = existing
        ? await apiClient.patch(`/goals/${existing.id}`, values)
        : await apiClient.post('/goals', values);
      const saved = response.data.data;
      setGoals((items) => existing ? items.map((item) => item.id === saved.id ? saved : item) : [saved, ...items]);
      dispatch(toastShown({ title: existing ? 'Goal updated' : 'Goal added', description: saved.title, variant: 'success' }));
      close();
    } catch (error) {
      dispatch(toastShown({ title: 'Could not save goal', description: errorMessage(error), variant: 'destructive' }));
    }
  };
  const toggleGoal = async (goal) => {
    const completed = goal.status !== 'completed';
    try {
      const { data } = await apiClient.patch(`/goals/${goal.id}`, { status: completed ? 'completed' : 'active' });
      setGoals((items) => items.map((item) => item.id === goal.id ? data.data : item));
    } catch (error) {
      dispatch(toastShown({ title: 'Could not update goal', description: errorMessage(error), variant: 'destructive' }));
    }
  };
  const deleteGoal = async (goal) => {
    if (!window.confirm(`Delete the goal “${goal.title}”?`)) return;
    try {
      await apiClient.delete(`/goals/${goal.id}`);
      setGoals((items) => items.filter((item) => item.id !== goal.id));
      dispatch(toastShown({ title: 'Goal deleted', description: goal.title }));
    } catch (error) {
      dispatch(toastShown({ title: 'Could not delete goal', description: errorMessage(error), variant: 'destructive' }));
    }
  };

  return (
    <>
      <PageHeader
        title="My Goals"
        description="Keep your weekly, monthly, yearly and long-term goals in one place."
        actions={<Button onClick={() => setDialog({ open: true, goal: null })}><Plus /> Add goal</Button>}
      />
      {loading ? <Card className="space-y-4 p-5"><Skeleton className="h-5 w-40" /><Skeleton className="h-14" /><Skeleton className="h-5 w-36" /><Skeleton className="h-14" /></Card> : loadError ? (
        <Card className="flex flex-wrap items-center justify-between gap-3 p-5">
          <p role="alert" className="text-small text-destructive-text">Could not load goals: {loadError}</p>
          <Button variant="outline" onClick={() => setReloadKey((key) => key + 1)}>Try again</Button>
        </Card>
      ) : <div className="flex flex-col gap-5">
        {PERIODS.map((period) => {
          const items = goals.filter((goal) => goal.period === period.value);
          return (
            <section key={period.value} aria-labelledby={`goals-${period.value}`}>
              <h2 id={`goals-${period.value}`} className="mb-2 flex items-center gap-2 text-section-title text-foreground">
                {period.value === 'weekly' ? <CalendarClock className="size-4 text-muted-foreground" /> : period.value === 'long-term' ? <Target className="size-4 text-muted-foreground" /> : <Clock3 className="size-4 text-muted-foreground" />}
                {period.label}
                <span className="text-small font-normal text-muted-foreground">{items.length}</span>
              </h2>
              <Card className="divide-y divide-border overflow-hidden">
                {items.length ? items.map((goal) => (
                  <article key={goal.id} className="flex flex-wrap items-center gap-3 px-4 py-4 sm:px-5">
                    <button
                      type="button"
                      onClick={() => toggleGoal(goal)}
                      aria-label={goal.status === 'completed' ? `Reopen ${goal.title}` : `Complete ${goal.title}`}
                      className={`flex size-8 shrink-0 items-center justify-center rounded-full border ${goal.status === 'completed' ? 'border-success bg-success-soft text-success-text' : 'border-border text-muted-foreground hover:border-primary hover:text-primary-text'}`}
                    >
                      <CircleCheck className="size-4" />
                    </button>
                    <div className="min-w-0 flex-1">
                      <h3 className={`font-medium text-foreground ${goal.status === 'completed' ? 'line-through opacity-60' : ''}`}>{goal.title}</h3>
                      {goal.description && <p className="mt-0.5 whitespace-pre-wrap text-small text-muted-foreground">{goal.description}</p>}
                    </div>
                    {goal.targetDate && <span className="text-small text-muted-foreground">Target: {formatDate(fromDateKey(goal.targetDate), dateFormat)}</span>}
                    {goal.status === 'completed' && <Badge variant="success">Completed</Badge>}
                    <div className="flex items-center gap-1">
                      <Button
                        variant={goal.status === 'completed' ? 'outline' : 'secondary'}
                        size="sm"
                        aria-label={goal.status === 'completed' ? `Reopen ${goal.title}` : `Mark ${goal.title} as completed`}
                        onClick={() => toggleGoal(goal)}
                      >
                        <CircleCheck /> {goal.status === 'completed' ? 'Reopen' : 'Completed'}
                      </Button>
                      <Button variant="ghost" size="sm" aria-label={`Edit ${goal.title}`} onClick={() => setDialog({ open: true, goal })}><Pencil /> Edit</Button>
                      <Button variant="ghost" size="icon-sm" aria-label={`Delete ${goal.title}`} onClick={() => deleteGoal(goal)}><Trash2 /></Button>
                    </div>
                  </article>
                )) : (
                  <p className="px-5 py-4 text-small text-muted-foreground">No {period.label.toLowerCase()} goals yet.</p>
                )}
              </Card>
            </section>
          );
        })}
      </div>}
      <Dialog
        open={dialog.open}
        onClose={close}
        size="lg"
        title={dialog.goal ? 'Edit goal' : 'Add goal'}
        description="Write down what you want to accomplish and when."
        footer={<><Button variant="outline" onClick={close}>Cancel</Button><Button type="submit" form="goal-form">{dialog.goal ? 'Save changes' : 'Add goal'}</Button></>}
      >
        {dialog.open && <GoalForm key={dialog.goal?.id ?? 'new-goal'} goal={dialog.goal} onSave={saveGoal} />}
      </Dialog>
    </>
  );
}

export function GoalsPage() {
  const userId = useSelector((state) => state.auth.user?.id);
  if (!userId) return null;
  return <GoalsWorkspace key={userId} userId={userId} />;
}
