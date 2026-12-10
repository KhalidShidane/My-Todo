import { useState } from 'react';
import { CheckCircle2, Circle, Pencil, Plus, Trash2 } from 'lucide-react';
import { Badge, Button, Card, Dialog, EmptyState, Field, Input, Progress, Select, Textarea, fieldA11y } from '@/components/ui';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { DIFFICULTIES, PRIORITIES, formatMinutes, labelOf } from '../planUtils';
import { TopicStatusBadge } from './PlannerBits';

function TopicForm({ topic, onSubmit }) {
  const [v, setV] = useState({ name: topic?.name ?? '', description: topic?.description ?? '', difficulty: topic?.difficulty ?? 'medium', priority: topic?.priority ?? 'medium' });
  const [error, setError] = useState('');
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e.target.value }));
  return (
    <form id="topic-form" noValidate className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); if (!v.name.trim()) { setError('Enter a topic name.'); return; } onSubmit({ ...v, name: v.name.trim(), description: v.description.trim() }); }}>
      <Field id="tp-name" label="Topic" required error={error}><Input {...fieldA11y('tp-name', error)} value={v.name} maxLength={120} onChange={set('name')} autoFocus /></Field>
      <Field id="tp-desc" label="Description"><Textarea id="tp-desc" rows={2} maxLength={600} value={v.description} onChange={set('description')} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="tp-diff" label="Difficulty"><Select id="tp-diff" value={v.difficulty} onChange={set('difficulty')} options={DIFFICULTIES} /></Field>
        <Field id="tp-prio" label="Priority"><Select id="tp-prio" value={v.priority} onChange={set('priority')} options={PRIORITIES} /></Field>
      </div>
    </form>
  );
}

/** Topics tab: derived progress per topic, manual completion, add/edit/delete. */
export function TopicsPanel({ topics, onCreate, onUpdate, onDelete }) {
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const close = () => setEditing(null);
  const save = async (body) => {
    const ok = editing === 'new' ? await onCreate(body) : await onUpdate(editing.id, body);
    if (ok) close();
  };
  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="text-small text-muted-foreground">{topics.filter((t) => t.status === 'completed').length} of {topics.length} topics completed</p>
        <Button variant="outline" size="sm" onClick={() => setEditing('new')}><Plus /> Add topic</Button>
      </div>
      {topics.length ? (
        <Card as="ul" className="divide-y divide-border overflow-hidden">
          {topics.map((t) => (
            <li key={t.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:gap-4 sm:px-5">
              <button type="button" onClick={() => onUpdate(t.id, { completed: !t.manuallyCompleted }, t.manuallyCompleted ? 'Topic reopened' : 'Topic marked completed')} aria-pressed={t.manuallyCompleted} aria-label={t.manuallyCompleted ? `Unmark ${t.name} as completed` : `Mark ${t.name} as completed`} className="hidden shrink-0 text-muted-foreground hover:text-primary-text sm:block">
                {t.status === 'completed' ? <CheckCircle2 className="size-5 text-success-text" /> : <Circle className="size-5" />}
              </button>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-medium text-foreground">{t.name}</h3>
                  <TopicStatusBadge status={t.status} />
                  <Badge variant="outline">{labelOf(DIFFICULTIES, t.difficulty)}</Badge>
                  {t.priority === 'high' && <Badge variant="warning">High priority</Badge>}
                  {t.alreadyKnown && <Badge variant="neutral">Already known</Badge>}
                </div>
                {t.description && <p className="mt-1 text-small text-muted-foreground">{t.description}</p>}
                <div className="mt-2 flex items-center gap-3">
                  <Progress value={t.progress} label={`${t.name} progress`} size="sm" className="max-w-xs" color={t.status === 'completed' ? 'var(--success)' : undefined} />
                  <span className="shrink-0 text-xs text-muted-foreground tabular">{t.progress}% · {formatMinutes(t.completedMinutes)} of {formatMinutes(t.estimatedMinutes)} · {t.completedSessionCount}/{t.sessionCount} sessions</span>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Button variant="ghost" size="sm" className="sm:hidden" onClick={() => onUpdate(t.id, { completed: !t.manuallyCompleted })}>{t.manuallyCompleted ? 'Reopen' : 'Mark done'}</Button>
                <Button variant="ghost" size="icon-sm" aria-label={`Edit ${t.name}`} onClick={() => setEditing(t)}><Pencil /></Button>
                <Button variant="ghost" size="icon-sm" aria-label={`Delete ${t.name}`} onClick={() => setDeleting(t)}><Trash2 /></Button>
              </div>
            </li>
          ))}
        </Card>
      ) : <Card><EmptyState compact title="No topics" description="Add the chapters or subjects you need to cover." /></Card>}
      <Dialog open={Boolean(editing)} onClose={close} title={editing === 'new' ? 'Add topic' : 'Edit topic'} footer={<><Button variant="outline" onClick={close}>Cancel</Button><Button type="submit" form="topic-form">{editing === 'new' ? 'Add topic' : 'Save'}</Button></>}>
        {editing && <TopicForm key={editing === 'new' ? 'new' : editing.id} topic={editing === 'new' ? null : editing} onSubmit={save} />}
      </Dialog>
      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={async () => { const t = deleting; setDeleting(null); await onDelete(t.id); }}
        title="Delete this topic?"
        description={<>“{deleting?.name}” will be removed. Its sessions stay in the plan as general sessions.</>}
        confirmLabel="Delete topic"
      />
    </>
  );
}
