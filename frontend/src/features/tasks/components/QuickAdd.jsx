import { useId, useState } from 'react';
import { useDispatch } from 'react-redux';
import { Plus } from 'lucide-react';
import { Button, Select } from '@/components/ui';
import { addDays, buildDueDate, toDateKey } from '@/lib/dates';
import { LIMITS, PRIORITIES, PRIORITY_LABELS } from '@/lib/constants';
import { cn } from '@/lib/cn';
import { taskAdded } from '../tasksSlice';
import { useToast } from '@/hooks/useUtils';

/**
 * One-line task capture (FR-DASH-05). Enter submits.
 * @param {{ defaultDue?: 'today'|'tomorrow'|'none', projectId?: string, placeholder?: string }} props
 */
export function QuickAdd({ defaultDue = 'none', projectId = null, placeholder = 'Add a task and press Enter…', className }) {
  const dispatch = useDispatch();
  const toast = useToast();
  const id = useId();
  const [title, setTitle] = useState('');
  const [due, setDue] = useState(defaultDue);
  const [priority, setPriority] = useState('medium');
  const [error, setError] = useState('');

  const submit = (e) => {
    e.preventDefault();
    const value = title.trim();
    if (!value) {
      setError('Type a task title first.');
      return;
    }
    if (value.length > LIMITS.title) {
      setError(`Keep the title under ${LIMITS.title} characters.`);
      return;
    }
    const dueKey = due === 'today' ? toDateKey(new Date()) : due === 'tomorrow' ? toDateKey(addDays(new Date(), 1)) : '';
    dispatch(taskAdded({ title: value, priority, projectId, ...buildDueDate(dueKey, '') }));
    toast({ title: 'Task added', description: value, variant: 'success' });
    setTitle('');
    setError('');
  };

  return (
    <form onSubmit={submit} className={cn('rounded-xl border border-border bg-card p-2 shadow-xs focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/15', className)}>
      <div className="flex items-center gap-2">
        <Plus className="ml-1.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <label htmlFor={id} className="sr-only">
          New task title
        </label>
        <input
          id={id}
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            if (error) setError('');
          }}
          placeholder={placeholder}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className="h-9 min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
          maxLength={LIMITS.title + 20}
        />
        <Button type="submit" size="sm" className="max-sm:hidden">
          Add task
        </Button>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-2 border-t border-border px-1 pt-2">
        <Select
          aria-label="Due date"
          value={due}
          onChange={(e) => setDue(e.target.value)}
          className="w-32 [&_select]:h-8 [&_select]:text-xs"
          options={[
            { value: 'none', label: 'No due date' },
            { value: 'today', label: 'Due today' },
            { value: 'tomorrow', label: 'Due tomorrow' },
          ]}
        />
        <Select
          aria-label="Priority"
          value={priority}
          onChange={(e) => setPriority(e.target.value)}
          className="w-40 [&_select]:h-8 [&_select]:text-xs"
          options={PRIORITIES.map((p) => ({ value: p, label: `${PRIORITY_LABELS[p]} priority` }))}
        />
        <Button type="submit" size="sm" className="ml-auto sm:hidden">
          Add
        </Button>
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className="px-2 pt-1.5 text-small text-destructive-text">
          {error}
        </p>
      )}
    </form>
  );
}
