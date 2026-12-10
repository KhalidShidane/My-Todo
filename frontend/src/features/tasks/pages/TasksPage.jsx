import { useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { CalendarDays, ListTodo, Plus, SearchX } from 'lucide-react';
import { Button, Input, Select, Tabs } from '@/components/ui';
import { apiClient } from '@/services/apiClient';
import { PageHeader } from '@/components/common/PageHeader';
import { selectWorkspaceReady } from '@/state/workspaceSlice';
import { TaskFilters } from '../components/TaskFilters';
import { TaskList } from '../components/TaskList';
import { queryTasks } from '../taskQueries';
import { useTaskActions } from '../useTaskActions';
import { useTaskUrlParams } from '../useTaskUrlParams';
import { toastShown } from '@/state/toastSlice';
import { useDispatch } from 'react-redux';
import { loadWorkspace, workspaceReset } from '@/state/workspaceSlice';
import { toDateKey } from '@/lib/dates';

const PAGE_SIZE = 20;

export function TasksPage() {
  const dispatch = useDispatch();
  const tasks = useSelector((s) => s.tasks);
  const projects = useSelector((s) => s.projects);
  const ready = useSelector(selectWorkspaceReady);
  const { params: urlParams, setParam, clearAll } = useTaskUrlParams({ defaultDate: true });
  // This page has one status view: All. Keep date, search, priority and project filters intact.
  const params = useMemo(() => ({ ...urlParams, status: [] }), [urlParams]);
  const { create } = useTaskActions();
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [savedViews, setSavedViews] = useState([]);
  const [selectedViewId, setSelectedViewId] = useState('');
  const [viewName, setViewName] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);
  useEffect(() => { apiClient.get('/saved-views').then(({ data }) => setSavedViews(data.data)).catch(() => {}); }, []);
  const defaultView = useSelector((s) => s.settings.defaultTaskView);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).size) return;
    if (['today', 'overdue'].includes(defaultView)) setParam('due', defaultView);
    else if (defaultView === 'upcoming') setParam('due', 'next7');
  }, [defaultView, setParam]);

  const results = useMemo(() => queryTasks(tasks, params, new Date(), { projects }), [tasks, params, projects]);
  const hasAdditionalFilters = params.q || params.status.length || params.priority.length || params.projectId || params.due;
  const filterValues = Object.fromEntries(Object.entries(params).filter(([, value]) => Array.isArray(value) ? value.length > 0 : Boolean(value)));
  const applySavedView = (id) => {
    setSelectedViewId(id);
    const view = savedViews.find((item) => item.id === id);
    if (!view) return;
    for (const key of Object.keys(params)) setParam(key, view.filters[key] ?? (Array.isArray(params[key]) ? [] : ''));
  };
  const applyBulk = async (action, value) => {
    if (!selectedIds.length || selectedIds.length > 100) return;
    if (action === 'delete' && !window.confirm(`Delete ${selectedIds.length} selected tasks?`)) return;
    try {
      await apiClient.post('/tasks/bulk', { taskIds: selectedIds, action, ...(value === undefined ? {} : { value }) });
      setSelectedIds([]); dispatch(workspaceReset()); await dispatch(loadWorkspace()).unwrap();
      dispatch(toastShown({ title: action === 'delete' ? 'Tasks deleted' : 'Tasks updated', description: `${selectedIds.length} selected task${selectedIds.length === 1 ? '' : 's'}.`, variant: 'success' }));
    } catch (error) { dispatch(toastShown({ title: 'Bulk action failed', description: error.response?.data?.error?.message ?? 'Please try again.', variant: 'destructive' })); }
  };
  const saveView = async (update = false) => {
    const current = savedViews.find((item) => item.id === selectedViewId);
    const name = (update ? (current?.name ?? '') : viewName).trim();
    if (!name) return;
    try {
      const response = update ? await apiClient.patch(`/saved-views/${selectedViewId}`, { filters: filterValues }) : await apiClient.post('/saved-views', { name, filters: filterValues });
      const saved = response.data.data;
      setSavedViews((items) => update ? items.map((item) => item.id === saved.id ? saved : item) : [...items, saved]);
      setSelectedViewId(saved.id); setViewName(''); dispatch(toastShown({ title: update ? 'Saved view updated' : 'Saved view created', variant: 'success' }));
    } catch (error) { dispatch(toastShown({ title: 'Could not save this view', description: error.response?.data?.error?.message ?? 'Try a different view name.', variant: 'destructive' })); }
  };

  return (
    <>
      <PageHeader
        title="My Tasks"
        description="Everything on your plate, in one searchable list."
        actions={
          <Button onClick={() => create({ dueDateKey: params.date })}>
            <Plus /> New task
          </Button>
        }
      />
      <Tabs
        label="Task status"
        className="mb-4"
        value="all"
        onValueChange={() => {}}
        tabs={[{ value: 'all', label: 'All' }]}
      />
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center">
        <label className="flex items-center gap-2 text-sm font-medium text-foreground">
          <CalendarDays className="size-4 text-muted-foreground" aria-hidden="true" />
          <span>Tasks for</span>
          <Input aria-label="Show tasks for date" type="date" value={params.date} onChange={(e) => setParam('date', e.target.value)} className="sm:w-44" />
        </label>
        <Select aria-label="Saved task views" value={selectedViewId} onChange={(e) => applySavedView(e.target.value)} placeholder="Saved views" options={savedViews.map((view) => ({ value: view.id, label: view.name }))} className="sm:w-56" />
        {selectedViewId && <>
          <Button variant="outline" size="sm" onClick={() => saveView(true)}>Update view</Button>
          <Button variant="ghost" size="sm" onClick={async () => { try { await apiClient.delete(`/saved-views/${selectedViewId}`); setSavedViews((items) => items.filter((v) => v.id !== selectedViewId)); setSelectedViewId(''); dispatch(toastShown({ title: 'Saved view deleted', variant: 'success' })); } catch { dispatch(toastShown({ title: 'Could not delete view', variant: 'destructive' })); } }}>Delete</Button>
        </>}
        <div className="flex gap-2 sm:ml-auto"><Input aria-label="New saved view name" value={viewName} maxLength={60} onChange={(e) => setViewName(e.target.value)} placeholder="Name current filters" className="sm:w-52" /><Button variant="outline" size="sm" disabled={!viewName.trim()} onClick={() => saveView(false)}>Save view</Button></div>
      </div>
      <TaskFilters params={params} setParam={(k, v) => { setVisible(PAGE_SIZE); setParam(k, v); }} clearAll={clearAll} resultCount={results.length} hide={['status']} />
      {selectedIds.length > 0 && <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-3">
        <span className="mr-1 text-sm font-medium">{selectedIds.length} selected</span>
        <Select aria-label="Set selected task status" value="" onChange={(e) => e.target.value && applyBulk('status', e.target.value)} placeholder="Set status" options={[{ value: 'todo', label: 'Todo' }, { value: 'in_progress', label: 'In progress' }, { value: 'completed', label: 'Completed' }]} className="w-36" />
        <Select aria-label="Set selected task priority" value="" onChange={(e) => e.target.value && applyBulk('priority', e.target.value)} placeholder="Set priority" options={['low','medium','high','urgent'].map((value) => ({ value, label: value }))} className="w-36" />
        <Select aria-label="Assign selected tasks to project" value="" onChange={(e) => e.target.value && applyBulk('project', e.target.value === 'none' ? null : e.target.value)} placeholder="Assign project" options={[{ value: 'none', label: 'No project' }, ...projects.map((p) => ({ value: p.id, label: p.name }))]} className="w-40" />
        <Button variant="destructive" size="sm" onClick={() => applyBulk('delete')} className="ml-auto">Delete selected</Button>
        <Button variant="ghost" size="sm" onClick={() => setSelectedIds([])}>Clear</Button>
      </div>}
      <TaskList
        tasks={results.slice(0, visible)}
        loading={!ready}
        label="Tasks"
        selectable
        selectedIds={selectedIds}
        onSelect={(id) => setSelectedIds((list) => list.includes(id) ? list.filter((item) => item !== id) : list.length < 100 ? [...list, id] : list)}
        empty={
          hasAdditionalFilters
            ? { icon: SearchX, title: 'No tasks match your filters', description: 'Try a different search term or clear the filters.', action: <Button variant="outline" onClick={clearAll}>Clear filters</Button> }
            : {
              icon: ListTodo,
              title: params.date === toDateKey(new Date()) ? 'No tasks for today' : 'No tasks for this date',
              description: 'Add a task for this day and it will appear here.',
              action: <Button onClick={() => create({ dueDateKey: params.date })}><Plus /> Add task</Button>,
            }
        }
      />
      {ready && results.length > visible && (
        <div className="mt-4 flex justify-center">
          <Button variant="outline" onClick={() => setVisible((v) => v + PAGE_SIZE)}>
            Load more ({results.length - visible} remaining)
          </Button>
        </div>
      )}
    </>
  );
}
