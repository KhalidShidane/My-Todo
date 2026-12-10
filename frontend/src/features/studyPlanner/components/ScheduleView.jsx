import { useMemo, useState } from 'react';
import { CalendarCheck, Check, Pencil, Plus } from 'lucide-react';
import { Badge, Button, Card, EmptyState, Input, SegmentedControl } from '@/components/ui';
import { formatDayHeading, fromDateKey } from '@/lib/dates';
import { cn } from '@/lib/cn';
import { formatMinutes } from '../planUtils';
import { SessionCard } from './SessionCard';

const FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'missed', label: 'Missed' },
  { value: 'completed', label: 'Done' },
];

function DayGoal({ day, onSave }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(day.goal);
  if (editing) {
    return (
      <form className="mt-1 flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (await onSave(day.date, value.trim())) setEditing(false); }}>
        <Input aria-label={`Goal for day ${day.dayNumber}`} value={value} maxLength={300} onChange={(e) => setValue(e.target.value)} autoFocus className="flex-1" />
        <Button type="submit" size="sm">Save</Button>
        <Button variant="ghost" size="sm" onClick={() => { setValue(day.goal); setEditing(false); }}>Cancel</Button>
      </form>
    );
  }
  return (
    <p className="mt-0.5 flex items-start gap-1.5 text-small text-muted-foreground">
      <span>{day.goal || 'No goal set for this day.'}</span>
      <button type="button" onClick={() => setEditing(true)} aria-label={`Edit goal for day ${day.dayNumber}`} className="shrink-0 rounded p-0.5 hover:bg-accent hover:text-foreground"><Pencil className="size-3.5" /></button>
    </p>
  );
}

/** Daily schedule: a calendar strip for navigation plus one section per study day. */
export function ScheduleView({ bundle, today, highlightId, onStatus, onEdit, onReschedule, onAddTask, onMove, onDelete, onAddSession, onSaveGoal }) {
  const [filter, setFilter] = useState('all');
  const topicNames = useMemo(() => new Map(bundle.topics.map((t) => [t.id, t.name])), [bundle.topics]);
  const byDate = useMemo(() => {
    const map = new Map();
    for (const s of bundle.sessions) (map.get(s.date) ?? map.set(s.date, []).get(s.date)).push(s);
    for (const list of map.values()) list.sort((a, b) => a.order - b.order);
    return map;
  }, [bundle.sessions]);
  const keep = (s) => filter === 'all' || (filter === 'completed' ? s.status === 'completed' : filter === 'missed' ? s.status === 'pending' && s.date < today : s.status !== 'completed' && s.date >= today);
  const days = bundle.days.map((d) => ({ ...d, sessions: (byDate.get(d.date) ?? []).filter(keep) })).filter((d) => d.sessions.length || filter === 'all');

  const jump = (date) => document.getElementById(`day-${date}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  return (
    <div className="flex flex-col gap-4">
      <nav aria-label="Study days" className="scrollbar-thin -mx-1 flex gap-2 overflow-x-auto px-1 pb-2">
        {bundle.days.map((d) => {
          const pct = d.totalMinutes ? Math.round((d.completedMinutes / d.totalMinutes) * 100) : 0;
          const date = fromDateKey(d.date);
          const isToday = d.date === today;
          const missed = d.date < today && d.completedCount < d.sessionCount;
          return (
            <button key={d.date} type="button" onClick={() => jump(d.date)} aria-label={`Day ${d.dayNumber}, ${formatDayHeading(date)}, ${d.completedCount} of ${d.sessionCount} sessions done`} className={cn('flex w-16 shrink-0 flex-col items-center gap-1 rounded-xl border px-2 py-2 transition-colors hover:border-input hover:bg-accent', isToday ? 'border-primary bg-primary-soft/50' : 'border-border bg-card')}>
              <span className="text-[11px] text-muted-foreground">{date.toLocaleDateString('en-US', { weekday: 'short' })}</span>
              <span className={cn('text-base font-semibold tabular', isToday ? 'text-primary-text' : 'text-foreground')}>{date.getDate()}</span>
              <span className="h-1 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true"><span className={cn('block h-full rounded-full', missed ? 'bg-warning' : 'bg-success')} style={{ width: `${missed && !pct ? 100 : pct}%` }} /></span>
              <span className="text-[10px] text-muted-foreground tabular">{pct === 100 ? <Check className="size-3 text-success-text" /> : `D${d.dayNumber}`}</span>
            </button>
          );
        })}
      </nav>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl label="Filter sessions" options={FILTERS} value={filter} onChange={setFilter} />
        <Button variant="outline" size="sm" onClick={() => onAddSession(null)}><Plus /> Add session</Button>
      </div>

      {days.length === 0 ? (
        <Card><EmptyState compact icon={CalendarCheck} title={filter === 'missed' ? 'No missed sessions' : 'Nothing here'} description={filter === 'missed' ? 'You are on track.' : 'Try another filter.'} /></Card>
      ) : days.map((d) => {
        const all = byDate.get(d.date) ?? [];
        return (
          <section key={d.date} id={`day-${d.date}`} aria-labelledby={`day-h-${d.date}`} className="scroll-mt-20">
            <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <h3 id={`day-h-${d.date}`} className="flex flex-wrap items-center gap-2 text-section-title text-foreground">
                  <span className="text-muted-foreground">Day {d.dayNumber}</span>
                  {formatDayHeading(fromDateKey(d.date))}
                  {d.date === today && <Badge variant="primary">Today</Badge>}
                </h3>
                <DayGoal key={`${d.date}:${d.goal}`} day={d} onSave={onSaveGoal} />
                {d.topics.length > 0 && <p className="mt-0.5 text-xs text-muted-foreground">Topics: {d.topics.join(', ')}</p>}
              </div>
              <span className="shrink-0 text-small text-muted-foreground tabular">{formatMinutes(d.completedMinutes)} / {formatMinutes(d.totalMinutes)}</span>
            </div>
            <div className="flex flex-col gap-2">
              {d.sessions.map((s) => {
                const index = all.findIndex((x) => x.id === s.id);
                return (
                  <SessionCard
                    key={s.id}
                    session={s}
                    topicName={s.topicId ? topicNames.get(s.topicId) : null}
                    missed={s.status === 'pending' && s.date < today}
                    highlighted={s.id === highlightId}
                    onStatus={(status) => onStatus(s, status)}
                    onEdit={() => onEdit(s)}
                    onReschedule={() => onReschedule(s)}
                    onAddTask={() => onAddTask(s)}
                    onMove={(delta) => onMove(d.date, all, index, delta)}
                    onDelete={() => onDelete(s)}
                    canMoveUp={index > 0}
                    canMoveDown={index < all.length - 1}
                  />
                );
              })}
              {filter === 'all' && d.sessions.length === 0 && <p className="text-small text-muted-foreground">No sessions on this day.</p>}
            </div>
          </section>
        );
      })}
    </div>
  );
}
