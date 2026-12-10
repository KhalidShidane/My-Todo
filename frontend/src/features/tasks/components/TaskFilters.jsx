import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import { Button, Input, Select } from '@/components/ui';
import { LIMITS, PRIORITIES, PRIORITY_LABELS, STATUS_LABELS, TASK_SORT_OPTIONS, TASK_STATUSES } from '@/lib/constants';
import { useDebouncedValue } from '@/hooks/useUtils';
import { cn } from '@/lib/cn';

/** Toggle chips for multi-select filters (OR within a field — FR-SRCH-10). */
function ChipGroup({ label, options, selected, onChange }) {
  return (
    <fieldset className="flex flex-wrap items-center gap-1.5">
      <legend className="sr-only">{label}</legend>
      {options.map((o) => {
        const active = selected.includes(o.value);
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(active ? selected.filter((v) => v !== o.value) : [...selected, o.value])}
            className={cn(
              'h-7 rounded-full border px-2.5 text-xs font-medium transition-colors',
              active ? 'border-primary bg-primary-soft text-primary-text' : 'border-border text-muted-foreground hover:border-input hover:text-foreground',
            )}
          >
            {o.label}
          </button>
        );
      })}
    </fieldset>
  );
}

/**
 * Search, filter and sort toolbar. State lives in the URL (FR-SRCH-11) via the `params`/`setParams` pair.
 * @param {{ params: object, setParam: (key: string, value: any) => void, clearAll: () => void,
 *   hide?: string[], resultCount: number }} props
 */
export function TaskFilters({ params, setParam, clearAll, hide = [], resultCount }) {
  const projects = useSelector((s) => s.projects);
  const [query, setQuery] = useState(params.q);
  const debounced = useDebouncedValue(query, 300);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (debounced !== params.q) setParam('q', debounced);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);

  useEffect(() => {
    setQuery(params.q);
  }, [params.q]);

  const activeCount =
    params.status.length + params.priority.length + (params.projectId ? 1 : 0) + (params.due ? 1 : 0);
  const hasAny = activeCount > 0 || params.q;

  return (
    <div className="mb-4 flex flex-col gap-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Input
          icon={Search}
          type="search"
          aria-label="Search tasks by title or description"
          placeholder="Search tasks…"
          value={query}
          maxLength={LIMITS.searchQuery}
          onChange={(e) => setQuery(e.target.value)}
          className="sm:max-w-xs sm:flex-1"
        />
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
            aria-controls="task-filter-panel"
            className="flex-1 sm:flex-none"
          >
            <SlidersHorizontal /> Filters
            {activeCount > 0 && <span className="rounded-full bg-primary px-1.5 text-[11px] text-primary-foreground tabular">{activeCount}</span>}
          </Button>
          {!hide.includes('sort') && (
            <Select
              aria-label="Sort tasks"
              value={params.sort}
              onChange={(e) => setParam('sort', e.target.value)}
              className="flex-1 sm:w-48 sm:flex-none"
              placeholder="Default order"
              options={TASK_SORT_OPTIONS}
            />
          )}
        </div>
        <p className="text-small text-muted-foreground sm:ml-auto" aria-live="polite">
          {resultCount} {resultCount === 1 ? 'task' : 'tasks'}
        </p>
      </div>

      {expanded && (
        <div id="task-filter-panel" className="grid animate-fade-in gap-4 rounded-xl border border-border bg-card p-4 md:grid-cols-2">
          {!hide.includes('status') && (
            <div className="flex flex-col gap-2">
              <span className="text-overline text-muted-foreground">Status</span>
              <ChipGroup label="Status" selected={params.status} onChange={(v) => setParam('status', v)} options={TASK_STATUSES.map((s) => ({ value: s, label: STATUS_LABELS[s] }))} />
            </div>
          )}
          <div className="flex flex-col gap-2">
            <span className="text-overline text-muted-foreground">Priority</span>
            <ChipGroup label="Priority" selected={params.priority} onChange={(v) => setParam('priority', v)} options={PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABELS[p] }))} />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 md:col-span-2">
            {!hide.includes('project') && (
              <Select
                aria-label="Filter by project"
                value={params.projectId}
                onChange={(e) => setParam('projectId', e.target.value)}
                placeholder="All projects"
                options={[{ value: 'none', label: 'No project' }, ...projects.map((p) => ({ value: p.id, label: p.name }))]}
              />
            )}
            {!hide.includes('due') && (
              <Select
                aria-label="Filter by due date"
                value={params.due}
                onChange={(e) => setParam('due', e.target.value)}
                placeholder="Any due date"
                options={[
                  { value: 'overdue', label: 'Overdue' },
                  { value: 'today', label: 'Due today' },
                  { value: 'week', label: 'This week' },
                  { value: 'next7', label: 'Next 7 days' },
                  { value: 'none', label: 'No due date' },
                ]}
              />
            )}
          </div>
        </div>
      )}

      {hasAny && (
        <div>
          <Button variant="link" size="sm" onClick={clearAll} className="text-sm">
            <X /> Clear search and filters
          </Button>
        </div>
      )}
    </div>
  );
}
