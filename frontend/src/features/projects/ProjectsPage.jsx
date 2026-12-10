import { useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { FolderKanban, Plus, Search, SearchX } from 'lucide-react';
import { Button, Card, EmptyState, Input, Select, Skeleton } from '@/components/ui';
import { PageHeader } from '@/components/common/PageHeader';
import { selectWorkspaceReady } from '@/state/workspaceSlice';
import { PROJECT_STATUSES, PROJECT_STATUS_LABELS } from '@/lib/constants';
import { matchesQuery } from '@/lib/format';
import { toDate } from '@/lib/dates';
import { ProjectCard } from './ProjectCard';
import { ProjectFormDialog } from './ProjectFormDialog';

export function ProjectsPage() {
  const projects = useSelector((s) => s.projects);
  const ready = useSelector(selectWorkspaceReady);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState('-createdAt');
  const [dialog, setDialog] = useState({ open: false, project: null });

  const visible = useMemo(() => {
    const list = projects.filter(
      (p) => (status ? p.status === status : p.status !== 'archived') && (!query || matchesQuery(p.name, query)),
    );
    const dir = sort.startsWith('-') ? -1 : 1;
    const key = sort.replace('-', '');
    return [...list].sort((a, b) => {
      if (key === 'name') return a.name.localeCompare(b.name) * dir;
      if (key === 'deadline') {
        if (!a.deadline) return 1;
        if (!b.deadline) return -1;
        return (toDate(a.deadline) - toDate(b.deadline)) * dir;
      }
      return (toDate(a.createdAt) - toDate(b.createdAt)) * dir;
    });
  }, [projects, query, status, sort]);

  const openCreate = () => setDialog({ open: true, project: null });

  return (
    <>
      <PageHeader
        title="Projects"
        description="Group related tasks, set deadlines and track progress."
        actions={
          <Button onClick={openCreate}>
            <Plus /> New project
          </Button>
        }
      />
      <div className="mb-5 flex flex-col gap-2 sm:flex-row">
        <Input icon={Search} type="search" aria-label="Search projects" placeholder="Search projects…" value={query} onChange={(e) => setQuery(e.target.value)} className="sm:max-w-xs sm:flex-1" />
        <Select
          aria-label="Filter by status"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          placeholder="All (except archived)"
          options={PROJECT_STATUSES.map((s) => ({ value: s, label: PROJECT_STATUS_LABELS[s] }))}
          className="sm:w-52"
        />
        <Select
          aria-label="Sort projects"
          value={sort}
          onChange={(e) => setSort(e.target.value)}
          options={[
            { value: '-createdAt', label: 'Newest first' },
            { value: 'name', label: 'Name (A–Z)' },
            { value: 'deadline', label: 'Deadline (soonest)' },
          ]}
          className="sm:w-48"
        />
      </div>

      {!ready ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-56 rounded-xl" />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <Card>
          {projects.length === 0 ? (
            <EmptyState icon={FolderKanban} title="No projects yet" description="Create a project to group related tasks and follow their progress." action={<Button onClick={openCreate}><Plus /> New project</Button>} />
          ) : (
            <EmptyState icon={SearchX} title="No projects match" description="Try another search or status filter." />
          )}
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((p) => (
            <ProjectCard key={p.id} project={p} onEdit={(project) => setDialog({ open: true, project })} />
          ))}
        </div>
      )}

      <ProjectFormDialog open={dialog.open} project={dialog.project} onClose={() => setDialog({ open: false, project: null })} />
    </>
  );
}
