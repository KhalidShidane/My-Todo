import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { Activity, Ban, Bot, Building2, CheckCircle2, ChevronLeft, ChevronRight, ListTodo, Search, ShieldCheck, UserCheck, UserPlus, Users, UserX } from 'lucide-react';
import { Avatar, Badge, Button, Card, CardContent, CardHeader, Dialog, EmptyState, Field, Input, Select, Skeleton, Switch, Table, TBody, TD, TH, THead, TR, Textarea, fieldA11y } from '@/components/ui';
import { PageHeader } from '@/components/common/PageHeader';
import { StatCard } from '@/components/common/StatCard';
import { ChartCard } from '@/components/charts/ChartCard';
import { AccountStatusDonut, CompletedTrendArea, CreatedCompletedBars } from '@/components/charts/Charts';
import { toastShown } from '@/state/toastSlice';
import { apiClient } from '@/services/apiClient';
import { AUDIT_ACTION_LABELS } from '@/mock/admin';
import { formatDate, formatRelativeTime } from '@/lib/dates';
import { matchesQuery } from '@/lib/format';
import { cn } from '@/lib/cn';
import { loadAdminData, platformSettingsLoaded, platformSettingsSaved, userStatusChanged, adminDataReset } from './adminSlice';

function useAdminData() {
  const dispatch = useDispatch();
  const admin = useSelector((s) => s.admin);
  useEffect(() => {
    dispatch(loadAdminData());
  }, [dispatch]);
  return { ...admin, loading: admin.status !== 'ready' };
}

const fmtNumber = (n) => n.toLocaleString('en-US');

function AdminNav() {
  const links = [
    { to: '/admin', label: 'Overview', end: true },
    { to: '/admin/users', label: 'Users' },
    { to: '/admin/tenants', label: 'Tenants' },
    { to: '/admin/activity', label: 'Activity' },
    { to: '/admin/ai', label: 'AI usage' },
    { to: '/admin/settings', label: 'Settings' },
  ];
  return (
    <nav aria-label="Admin" className="scrollbar-thin mb-6 flex gap-1 overflow-x-auto border-b border-border">
      {links.map((l) => (
        <NavLink
          key={l.to}
          to={l.to}
          end={l.end}
          className={({ isActive }) =>
            cn('-mb-px shrink-0 border-b-2 px-3 py-2.5 text-sm font-medium', isActive ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground')
          }
        >
          {l.label}
        </NavLink>
      ))}
    </nav>
  );
}

export function AdminHeader(props) {
  return (
    <>
      <PageHeader {...props} breadcrumbs={[{ label: 'Admin', to: '/admin' }, { label: props.crumb }]} />
      <AdminNav />
    </>
  );
}

function ActivityList({ items, compact = false }) {
  return (
    <ul className="divide-y divide-border">
      {items.map((a) => {
        const tone = a.action.includes('suspend') || a.action.includes('failed') || a.action.includes('reuse') || a.action.includes('lockout') ? 'destructive' : a.action.startsWith('admin') ? 'primary' : 'neutral';
        return (
          <li key={a.id} className={cn('flex flex-wrap items-center gap-x-3 gap-y-1', compact ? 'px-5 py-3' : 'px-4 py-3 sm:px-5')}>
            <Badge variant={tone}>{AUDIT_ACTION_LABELS[a.action] ?? a.action}</Badge>
            <span className="text-sm text-foreground">
              {a.actor ?? <span className="text-muted-foreground">Unknown user</span>}
              {a.targetUser && (
                <>
                  <span className="text-muted-foreground"> → </span>
                  {a.targetUser}
                </>
              )}
            </span>
            {!compact && a.metadata?.reason && <span className="w-full text-small text-muted-foreground sm:w-auto">“{a.metadata.reason}”</span>}
            <span className="ml-auto text-xs text-muted-foreground">
              {!compact && <span className="mr-2 font-mono">{a.ipMasked}</span>}
              {formatRelativeTime(a.createdAt)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

// ---------------------------------------------------------------- Dashboard
export function AdminDashboardPage() {
  const { stats, series, activity, loading } = useAdminData();
  return (
    <>
      <AdminHeader title="Admin dashboard" crumb="Overview" description="Platform health calculated from registered users, tasks, projects and security events." />
      <section aria-label="Platform statistics" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
        <StatCard label="Registered users" value={stats && fmtNumber(stats.users.total)} icon={Users} tone="primary" loading={loading} hint={stats && `+${fmtNumber(stats.users.newLast7Days)} this week`} to="/admin/users" />
        <StatCard label="Tenants" value={stats && fmtNumber(stats.tenants.total)} icon={Building2} tone="primary" loading={loading} hint={stats && `${fmtNumber(stats.tenants.active)} active`} to="/admin/tenants" />
        <StatCard label="Active accounts" value={stats && fmtNumber(stats.users.activeAccounts)} icon={UserCheck} tone="success" loading={loading} hint="Accounts able to sign in" />
        <StatCard label="Suspended" value={stats && fmtNumber(stats.users.suspended)} icon={UserX} tone="destructive" loading={loading} hint="View suspended accounts" to="/admin/users?status=suspended" />
        <StatCard label="Total tasks" value={stats && fmtNumber(stats.content.totalTasks)} icon={ListTodo} loading={loading} hint={stats && `${stats.content.platformCompletionRate}% completed`} />
      </section>
      <div className="mt-6 grid gap-6 lg:grid-cols-5">
        <ChartCard
          className="lg:col-span-3"
          title="New registrations"
          description="Daily sign-ups, last 30 days"
          loading={loading}
          summary={series.length ? `${series.reduce((n, d) => n + d.registrations, 0)} registrations in the last 30 days.` : ''}
          table={{ columns: ['Day', 'Registrations', 'Tasks created'], rows: series.map((d) => [d.label, d.registrations, fmtNumber(d.tasksCreated)]) }}
        >
          <CompletedTrendArea data={series} dataKey="registrations" name="Registrations" />
        </ChartCard>
        <ChartCard title="New workspaces" description="Daily tenant creation, last 30 days" loading={loading} summary={series.length ? `${series.reduce((n, d) => n + d.tenants, 0)} workspaces created in the displayed period.` : ''} table={{ columns: ['Day', 'Workspaces'], rows: series.map((d) => [d.label, d.tenants]) }}>
          <CompletedTrendArea data={series} dataKey="tenants" name="Workspaces" />
        </ChartCard>
        <ChartCard className="lg:col-span-2" title="Latest user activity" description="Users grouped by their last recorded API activity date" loading={loading} summary={`${series.reduce((n, d) => n + d.activeUsers, 0)} users have a last-activity date in the displayed series.`} table={{ columns: ['Day', 'Users'], rows: series.map((d) => [d.label, d.activeUsers]) }}>
          <CompletedTrendArea data={series} dataKey="activeUsers" name="Active accounts" />
        </ChartCard>
        <ChartCard title="Tasks created and completed" description="System activity by day, up to the last 30 recorded days" loading={loading} summary={`${series.reduce((n, d) => n + d.created, 0)} created and ${series.reduce((n, d) => n + d.completed, 0)} completed.`} table={{ columns: ['Day', 'Created', 'Completed'], rows: series.map((d) => [d.label, d.created, d.completed]) }}>
          <CreatedCompletedBars data={series} />
        </ChartCard>
        <ChartCard title="Account status" description="Active and suspended user accounts" loading={loading} summary={stats ? `${stats.users.activeAccounts} active and ${stats.users.suspended} suspended accounts.` : ''} table={{ columns: ['Status', 'Accounts'], rows: stats?.accountStatus.map((row) => [row.name, row.value]) ?? [] }}>
          <AccountStatusDonut data={stats?.accountStatus ?? []} />
        </ChartCard>
        <Card className="overflow-hidden lg:col-span-2">
          <div className="flex items-center justify-between border-b border-border px-5 py-3">
            <h2 className="flex items-center gap-2 text-section-title">
              <Activity className="size-4 text-muted-foreground" aria-hidden="true" /> Recent activity
            </h2>
            <Link to="/admin/activity" className="text-small font-medium text-primary-text hover:underline">
              View all
            </Link>
          </div>
          {loading ? <Skeleton className="m-5 h-56" /> : <ActivityList items={activity.slice(0, 8)} compact />}
        </Card>
      </div>
      {stats && (
        <Card className="mt-6 p-5">
          <h2 className="text-section-title">Platform content</h2>
          <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
            {[
              ['Completed tasks', stats.content.completedTasks],
              ['Tasks created (7d)', stats.content.tasksCreatedLast7Days],
              ['Projects', stats.content.totalProjects],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-small text-muted-foreground">{label}</dt>
                <dd className="text-lg font-semibold text-foreground tabular">{fmtNumber(value)}</dd>
              </div>
            ))}
          </dl>
        </Card>
      )}
    </>
  );
}

// ---------------------------------------------------------------- Users
const PAGE = 10;

function UserDetailDialog({ user, onClose }) {
  const dispatch = useDispatch();
  const me = useSelector((s) => s.auth.user);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [userActivity, setUserActivity] = useState([]);
  useEffect(() => { apiClient.get(`/admin/users/${user.id}/activity`, { params: { limit: 5 } }).then(({ data }) => setUserActivity(data.data)).catch(() => setUserActivity([])); }, [user.id]);
  if (!user) return null;
  const isSelf = user.email === me.email;
  const blocked = isSelf ? 'You cannot change your own status.' : user.role === 'super_admin' ? 'The Super Admin account cannot be changed here.' : '';

  const apply = (status) => {
    if (status === 'suspended') {
      const r = reason.trim();
      if (r.length < 10 || r.length > 500) {
        setError('Give a reason between 10 and 500 characters.');
        return;
      }
    }
    apiClient.patch(`/admin/users/${user.id}/status`, { status, ...(status === 'suspended' ? { reason: reason.trim() } : {}) }).then(() => {
      dispatch(userStatusChanged({ userId: user.id, status }));
      dispatch(toastShown({ title: status === 'suspended' ? 'User suspended' : 'User activated', description: user.name, variant: status === 'suspended' ? 'warning' : 'success' }));
      onClose();
      dispatch(adminDataReset()); dispatch(loadAdminData());
    }).catch((e) => setError(e.response?.data?.error?.message ?? 'Could not update this account.'));
  };

  return (
    <Dialog open onClose={onClose} title={user.name} description={user.email} size="md">
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap gap-2">
          <Badge variant={user.status === 'active' ? 'success' : 'destructive'} className="capitalize">{user.status}</Badge>
          <Badge variant={user.role === 'super_admin' ? 'primary' : 'neutral'}>{user.role === 'super_admin' ? 'Super Admin' : 'User'}</Badge>
        </div>
        <dl className="grid grid-cols-2 gap-4 text-sm">
          {[
            ['Registered', formatDate(user.createdAt)],
            ['Last active', formatRelativeTime(user.lastActiveAt)],
            ['Tasks', user.taskCount],
            ['Completed tasks', user.counts.completedTasks],
            ['Projects', user.counts.projects],
            ['Active sessions', user.activeSessionCount],
            ['Workspace', user.tenant?.name ?? 'Not assigned'],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-small text-muted-foreground">{label}</dt>
              <dd className="font-medium text-foreground tabular">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="rounded-lg bg-muted px-3 py-2 text-small text-muted-foreground">Admins see account details and totals only — never task or project content.</p>
        {user.suspension && (
          <div className="rounded-lg border border-destructive/30 bg-destructive-soft p-3 text-small text-destructive-text">
            Suspended {formatRelativeTime(user.suspension.suspendedAt)} by {user.suspension.suspendedBy}: “{user.suspension.reason}”
          </div>
        )}
        {userActivity.length > 0 && <div className="border-t border-border pt-3"><h3 className="text-sm font-medium">Recent account activity</h3><ul className="mt-2 space-y-1">{userActivity.map((event) => <li key={event._id} className="flex justify-between gap-2 text-xs text-muted-foreground"><span>{AUDIT_ACTION_LABELS[event.action] ?? event.action}</span><span>{formatRelativeTime(event.createdAt)}</span></li>)}</ul></div>}
        {!isSelf && user.role !== 'super_admin' && <div className="flex flex-wrap gap-2 border-t border-border pt-4">
          <Button variant="destructive" size="sm" onClick={async () => { if (!window.confirm(`Permanently delete ${user.name} and their workspace?`)) return; try { await apiClient.delete(`/admin/users/${user.id}`); dispatch(toastShown({ title: 'User deleted', description: user.name, variant: 'success' })); onClose(); dispatch(adminDataReset()); dispatch(loadAdminData()); } catch (e) { setError(e.response?.data?.error?.message ?? 'Could not delete user.'); } }}>Delete user</Button>
        </div>}
        {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}
        {blocked ? (
          <p className="text-small text-muted-foreground">{blocked}</p>
        ) : user.status === 'active' ? (
          <div className="flex flex-col gap-3 border-t border-border pt-4">
            <Field id="suspend-reason" label="Reason for suspension" required error={error} hint="10–500 characters. Recorded in the activity log.">
              <Textarea {...fieldA11y('suspend-reason', error, true)} rows={3} value={reason} onChange={(e) => { setReason(e.target.value); setError(''); }} />
            </Field>
            <div>
              <Button variant="destructive" onClick={() => apply('suspended')}>
                <Ban /> Suspend account
              </Button>
            </div>
          </div>
        ) : (
          <div className="border-t border-border pt-4">
            <Button onClick={() => apply('active')}>
              <CheckCircle2 /> Activate account
            </Button>
          </div>
        )}
      </div>
    </Dialog>
  );
}

export function AdminUsersPage() {
  const { users, loading } = useAdminData();
  const initialStatus = new URLSearchParams(window.location.search).get('status') ?? '';
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState(initialStatus);
  const [role, setRole] = useState('');
  const [sort, setSort] = useState('-createdAt');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState(null);

  const filtered = useMemo(() => {
    const list = users.filter((u) => (!query || matchesQuery(u.name, query) || matchesQuery(u.email, query)) && (!status || u.status === status) && (!role || u.role === role));
    const dir = sort.startsWith('-') ? -1 : 1;
    const key = sort.replace('-', '');
    return [...list].sort((a, b) => (key === 'name' ? a.name.localeCompare(b.name) : String(a[key]).localeCompare(String(b[key]))) * dir);
  }, [users, query, status, role, sort]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const current = Math.min(page, pages);
  const rows = filtered.slice((current - 1) * PAGE, current * PAGE);
  const selected = users.find((u) => u.id === selectedId) ?? null;

  return (
    <>
      <AdminHeader title="User management" crumb="Users" description="Search accounts, review activity and manage account status." />
      <div className="mb-4 flex flex-col gap-2 lg:flex-row">
        <Input icon={Search} type="search" aria-label="Search users by name or email" placeholder="Search name or email…" value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} className="lg:max-w-xs lg:flex-1" />
        <div className="grid grid-cols-3 gap-2 lg:flex">
          <Select aria-label="Filter by status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} placeholder="All statuses" options={[{ value: 'active', label: 'Active' }, { value: 'suspended', label: 'Suspended' }]} className="lg:w-40" />
          <Select aria-label="Filter by role" value={role} onChange={(e) => { setRole(e.target.value); setPage(1); }} placeholder="All roles" options={[{ value: 'user', label: 'User' }, { value: 'super_admin', label: 'Super Admin' }]} className="lg:w-36" />
          <Select aria-label="Sort users" value={sort} onChange={(e) => setSort(e.target.value)} options={[{ value: '-createdAt', label: 'Newest' }, { value: 'createdAt', label: 'Oldest' }, { value: 'name', label: 'Name' }, { value: '-lastActiveAt', label: 'Last active' }]} className="lg:w-40" />
        </div>
      </div>
      <Card className="overflow-hidden">
        {loading ? (
          <div className="space-y-3 p-5">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-10" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <EmptyState icon={Users} title="No users found" description="Try another search or filter." />
        ) : (
          <>
            {/* Cards on phones, table from md (NFR-RESP-04) */}
            <ul className="divide-y divide-border md:hidden">
              {rows.map((u) => (
                <li key={u.id}>
                  <button type="button" onClick={() => setSelectedId(u.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted/50">
                    <Avatar name={u.name} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-foreground">{u.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">{u.email}</span>
                    </span>
                    <Badge variant={u.status === 'active' ? 'success' : 'destructive'} className="capitalize">{u.status}</Badge>
                  </button>
                </li>
              ))}
            </ul>
            <div className="hidden md:block">
              <Table caption="Registered users">
                <THead>
                  <tr>
                    <TH>User</TH>
                    <TH>Role</TH>
                    <TH>Status</TH>
                    <TH>Registered</TH>
                    <TH>Last active</TH>
                    <TH className="text-right">Tasks</TH>
                    <TH>
                      <span className="sr-only">Actions</span>
                    </TH>
                  </tr>
                </THead>
                <TBody>
                  {rows.map((u) => (
                    <TR key={u.id}>
                      <TD>
                        <div className="flex items-center gap-3">
                          <Avatar name={u.name} size="sm" />
                          <div className="min-w-0">
                            <p className="truncate font-medium text-foreground">{u.name}</p>
                            <p className="truncate text-xs text-muted-foreground">{u.email}</p>
                          </div>
                        </div>
                      </TD>
                      <TD>
                        <Badge variant={u.role === 'super_admin' ? 'primary' : 'neutral'} icon={u.role === 'super_admin' ? ShieldCheck : undefined}>{u.role === 'super_admin' ? 'Super Admin' : 'User'}</Badge>
                      </TD>
                      <TD>
                        <Badge variant={u.status === 'active' ? 'success' : 'destructive'} className="capitalize">{u.status}</Badge>
                      </TD>
                      <TD className="whitespace-nowrap text-muted-foreground">{formatDate(u.createdAt)}</TD>
                      <TD className="whitespace-nowrap text-muted-foreground">{formatRelativeTime(u.lastActiveAt)}</TD>
                      <TD className="text-right tabular">{u.taskCount}</TD>
                      <TD className="text-right">
                        <Button variant="ghost" size="sm" onClick={() => setSelectedId(u.id)}>
                          Manage
                        </Button>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </div>
            <div className="flex items-center justify-between border-t border-border px-4 py-3 text-small text-muted-foreground">
              <span>
                {filtered.length} users · page {current} of {pages}
              </span>
              <div className="flex gap-1">
                <Button variant="outline" size="icon-sm" aria-label="Previous page" disabled={current === 1} onClick={() => setPage(current - 1)}>
                  <ChevronLeft />
                </Button>
                <Button variant="outline" size="icon-sm" aria-label="Next page" disabled={current === pages} onClick={() => setPage(current + 1)}>
                  <ChevronRight />
                </Button>
              </div>
            </div>
          </>
        )}
      </Card>
      {selected && <UserDetailDialog user={selected} onClose={() => setSelectedId(null)} />}
    </>
  );
}

// ---------------------------------------------------------------- Tenants
function TenantDetailDialog({ tenantId, onClose, onChanged }) {
  const [tenant, setTenant] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    apiClient.get(`/admin/tenants/${tenantId}`).then(({ data }) => { if (active) setTenant(data.data); }).catch((e) => { if (active) setError(e.response?.data?.error?.message ?? 'Could not load workspace details.'); });
    return () => { active = false; };
  }, [tenantId]);
  return (
    <Dialog open onClose={onClose} title={tenant?.name ?? 'Workspace details'} description={tenant?.slug} size="md">
      {!tenant && !error ? <Skeleton className="h-48" /> : error ? <p role="alert" className="text-small text-destructive-text">{error}</p> : (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-2"><Badge variant={tenant.status === 'active' ? 'success' : 'destructive'} className="capitalize">{tenant.status}</Badge><Badge variant="neutral" className="capitalize">{tenant.plan} plan</Badge></div>
          <dl className="grid grid-cols-2 gap-4 text-sm">
            {[
              ['Owner', tenant.owner?.name ?? 'Unassigned'], ['Email', tenant.owner?.email ?? '—'],
              ['Created', formatDate(tenant.createdAt)], ['Users', tenant.counts.users], ['Tasks', tenant.counts.tasks],
              ['Completed tasks', tenant.counts.completedTasks], ['Pending tasks', tenant.counts.pendingTasks], ['Projects', tenant.counts.projects],
            ].map(([label, value]) => <div key={label}><dt className="text-small text-muted-foreground">{label}</dt><dd className="font-medium text-foreground">{value}</dd></div>)}
          </dl>
          {tenant.owner?.role === 'super_admin' && <p className="rounded-lg bg-muted px-3 py-2 text-small text-muted-foreground">This is the protected Super Admin workspace.</p>}
          {tenant.owner?.role !== 'super_admin' && <Button variant={tenant.status === 'active' ? 'outline' : 'primary'} onClick={() => onChanged(tenant, tenant.status === 'active' ? 'suspended' : 'active')}>
            {tenant.status === 'active' ? 'Suspend workspace' : 'Reactivate workspace'}
          </Button>}
        </div>
      )}
    </Dialog>
  );
}

export function AdminTenantsPage() {
  const dispatch = useDispatch();
  const [items, setItems] = useState([]);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const { data } = await apiClient.get('/admin/tenants', { params: { page, limit: PAGE, ...(query.trim() ? { q: query.trim() } : {}), ...(status ? { status } : {}) } });
      setItems(data.data); setTotal(data.meta.totalItems); setTotalPages(data.meta.totalPages);
    } catch (e) { setError(e.response?.data?.error?.message ?? 'Could not load workspaces.'); }
    finally { setLoading(false); }
  }, [page, query, status]);
  useEffect(() => { load(); }, [load]);
  const changeTenantStatus = async (tenant, nextStatus) => {
    if (nextStatus === 'suspended' && !window.confirm(`Suspend the ${tenant.name} workspace?`)) return;
    try {
      await apiClient.patch(`/admin/tenants/${tenant.id}/status`, { status: nextStatus });
      dispatch(toastShown({ title: nextStatus === 'suspended' ? 'Workspace suspended' : 'Workspace activated', description: tenant.name, variant: nextStatus === 'suspended' ? 'warning' : 'success' }));
      await load();
      if (selectedId) setSelectedId(null);
    } catch (e) { setError(e.response?.data?.error?.message ?? 'Could not update workspace status.'); }
  };
  return (
    <>
      <AdminHeader title="Tenant management" crumb="Tenants" description="Review workspace owners, usage and status across the platform." />
      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        <Input icon={Search} type="search" aria-label="Search workspaces" placeholder="Search name or slug…" value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} className="sm:max-w-sm sm:flex-1" />
        <Select aria-label="Filter workspaces by status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} placeholder="All statuses" options={[{ value: 'active', label: 'Active' }, { value: 'suspended', label: 'Suspended' }]} className="sm:w-44" />
      </div>
      {error && <p role="alert" className="mb-3 text-small text-destructive-text">{error}</p>}
      <Card className="overflow-hidden">
        {loading ? <div className="space-y-3 p-5"><Skeleton className="h-10" /><Skeleton className="h-10" /><Skeleton className="h-10" /></div> : items.length === 0 ? <EmptyState icon={Building2} title="No workspaces found" description="Try another search or status filter." /> : (
          <Table caption="Tenant workspaces">
            <THead><tr><TH>Workspace</TH><TH>Owner</TH><TH>Status</TH><TH className="text-right">Users</TH><TH className="text-right">Tasks</TH><TH className="text-right">Projects</TH><TH>Created</TH><TH><span className="sr-only">Actions</span></TH></tr></THead>
            <TBody>{items.map((tenant) => <TR key={tenant.id}>
              <TD><button type="button" className="text-left font-medium text-foreground hover:underline" onClick={() => setSelectedId(tenant.id)}>{tenant.name}<span className="block text-xs text-muted-foreground">{tenant.slug}</span></button></TD>
              <TD>{tenant.owner?.name ?? 'Unassigned'}<span className="block text-xs text-muted-foreground">{tenant.owner?.email ?? ''}</span></TD>
              <TD><Badge variant={tenant.status === 'active' ? 'success' : 'destructive'} className="capitalize">{tenant.status}</Badge></TD>
              <TD className="text-right tabular">{tenant.counts.users}</TD><TD className="text-right tabular">{tenant.counts.tasks}</TD><TD className="text-right tabular">{tenant.counts.projects}</TD><TD className="whitespace-nowrap text-muted-foreground">{formatDate(tenant.createdAt)}</TD>
              <TD className="text-right"><Button variant="ghost" size="sm" onClick={() => setSelectedId(tenant.id)}>Details</Button></TD>
            </TR>)}</TBody>
          </Table>
        )}
        <div className="flex items-center justify-between border-t border-border px-4 py-3 text-small text-muted-foreground"><span>{total} workspaces · page {Math.min(page, totalPages)} of {totalPages}</span><div className="flex gap-1"><Button variant="outline" size="icon-sm" aria-label="Previous page" disabled={page <= 1 || loading} onClick={() => setPage((x) => x - 1)}><ChevronLeft /></Button><Button variant="outline" size="icon-sm" aria-label="Next page" disabled={page >= totalPages || loading} onClick={() => setPage((x) => x + 1)}><ChevronRight /></Button></div></div>
      </Card>
      {selectedId && <TenantDetailDialog tenantId={selectedId} onClose={() => setSelectedId(null)} onChanged={changeTenantStatus} />}
    </>
  );
}

// ---------------------------------------------------------------- Activity
export function AdminActivityPage() {
  const { activity, loading } = useAdminData();
  const [action, setAction] = useState('');
  const [query, setQuery] = useState('');
  const items = activity.filter((a) => (!action || a.action === action) && (!query || matchesQuery(a.actor, query) || matchesQuery(a.targetUser, query)));
  return (
    <>
      <AdminHeader title="Platform activity" crumb="Activity" description="Security and administrative events (audit log). IP addresses are masked." />
      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        <Input icon={Search} type="search" aria-label="Filter by user" placeholder="Filter by user…" value={query} onChange={(e) => setQuery(e.target.value)} className="sm:max-w-xs sm:flex-1" />
        <Select aria-label="Filter by event type" value={action} onChange={(e) => setAction(e.target.value)} placeholder="All events" options={Object.entries(AUDIT_ACTION_LABELS).map(([value, label]) => ({ value, label }))} className="sm:w-60" />
      </div>
      <Card className="overflow-hidden">
        {loading ? <Skeleton className="m-5 h-72" /> : items.length === 0 ? <EmptyState icon={Activity} title="No matching events" /> : <ActivityList items={items} />}
      </Card>
    </>
  );
}

// ---------------------------------------------------------------- Settings
export function AdminSettingsPage() {
  const dispatch = useDispatch();
  const saved = useSelector((s) => s.admin.platformSettings);
  const [values, setValues] = useState(saved);
  const [errors, setErrors] = useState({});
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    apiClient.get('/admin/settings').then(({ data }) => {
      const value = Object.fromEntries(Object.entries(data.data).filter(([key]) => !['_id', 'createdAt', 'updatedAt', '__v'].includes(key)));
      dispatch(platformSettingsLoaded(value)); setValues(value); setLoaded(true);
    }).catch(() => dispatch(toastShown({ title: 'Could not load platform settings', variant: 'destructive' })));
  }, [dispatch]);
  const dirty = JSON.stringify(values) !== JSON.stringify(saved);

  const setNested = (group, key, value) => setValues((v) => ({ ...v, [group]: { ...v[group], [key]: value } }));
  const save = (e) => {
    e.preventDefault();
    const limitRange = { maxTasksPerUser: [100, 50000], maxProjectsPerUser: [10, 1000] };
    const aiLimit = Number(values.ai?.dailyRequestsPerUser);
    const next = {
      announcement: values.announcement.enabled && !values.announcement.message.trim() ? 'Write a message before enabling the announcement.' : values.announcement.message.length > 300 ? 'Keep it under 300 characters.' : '',
      maintenance: values.maintenance.message.length > 300 ? 'Keep it under 300 characters.' : '',
      ...Object.fromEntries(
        Object.entries(limitRange).map(([k, [min, max]]) => {
          const n = Number(values.limits[k]);
          return [k, Number.isInteger(n) && n >= min && n <= max ? '' : `Enter a whole number between ${min} and ${max}.`];
        }),
      ),
      aiDaily: Number.isInteger(aiLimit) && aiLimit >= 1 && aiLimit <= 1000 ? '' : 'Enter a whole number between 1 and 1000.',
    };
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;
    const normalized = { ...values, limits: Object.fromEntries(Object.entries(values.limits).map(([k, v]) => [k, Number(v)])), ai: { enabled: values.ai?.enabled !== false, dailyRequestsPerUser: aiLimit } };
    const changedKeys = Object.keys(normalized).filter((k) => JSON.stringify(normalized[k]) !== JSON.stringify(saved[k]));
    apiClient.patch('/admin/settings', normalized).then(({ data }) => {
      const value = Object.fromEntries(Object.entries(data.data).filter(([key]) => !['_id', 'createdAt', 'updatedAt', '__v'].includes(key)));
      dispatch(platformSettingsSaved(value)); setValues(value);
      dispatch(toastShown({ title: 'Platform settings saved', description: `${changedKeys.length} setting group${changedKeys.length === 1 ? '' : 's'} updated.`, variant: 'success' }));
    }).catch((error) => dispatch(toastShown({ title: 'Could not save platform settings', description: error.response?.data?.error?.message ?? 'Please try again.', variant: 'destructive' })));
  };

  return (
    <>
      <AdminHeader title="Platform settings" crumb="Settings" description="Controls that apply to every account on the platform." />
      <form onSubmit={save} noValidate className="flex max-w-3xl flex-col gap-6">
        <Card>
          <CardHeader title="Registration" icon={UserPlus} description="Close sign-ups temporarily, e.g. during a spam wave. Sign-up never requires approval." />
          <CardContent className="flex items-center justify-between gap-4">
            <label htmlFor="reg-enabled" className="text-sm font-medium text-foreground">Allow new registrations</label>
            <Switch id="reg-enabled" label="Allow new registrations" checked={values.registrationEnabled} onCheckedChange={(v) => setValues((s) => ({ ...s, registrationEnabled: v }))} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader title="Announcement banner" description="Shown at the top of the app for every signed-in user." />
          <CardContent className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-4">
              <label htmlFor="ann-enabled" className="text-sm font-medium text-foreground">Show announcement</label>
              <Switch id="ann-enabled" label="Show announcement" checked={values.announcement.enabled} onCheckedChange={(v) => setNested('announcement', 'enabled', v)} />
            </div>
            <div className="grid gap-4 sm:grid-cols-[1fr_160px]">
              <Field id="ann-message" label="Message" error={errors.announcement}>
                <Input {...fieldA11y('ann-message', errors.announcement)} value={values.announcement.message} onChange={(e) => setNested('announcement', 'message', e.target.value)} placeholder="e.g. New calendar views are live!" />
              </Field>
              <Field id="ann-variant" label="Style">
                <Select id="ann-variant" value={values.announcement.variant} onChange={(e) => setNested('announcement', 'variant', e.target.value)} options={[{ value: 'info', label: 'Info' }, { value: 'warning', label: 'Warning' }, { value: 'success', label: 'Success' }]} />
              </Field>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader title="Maintenance mode" description="Non-admin API access is paused while this setting is enabled; administrators retain access." />
          <CardContent className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-4">
              <label htmlFor="mnt-enabled" className="text-sm font-medium text-foreground">Enable maintenance mode</label>
              <Switch id="mnt-enabled" label="Enable maintenance mode" checked={values.maintenance.enabled} onCheckedChange={(v) => setNested('maintenance', 'enabled', v)} />
            </div>
            <Field id="mnt-message" label="Maintenance message" error={errors.maintenance}>
              <Input {...fieldA11y('mnt-message', errors.maintenance)} value={values.maintenance.message} onChange={(e) => setNested('maintenance', 'message', e.target.value)} placeholder="We’ll be back shortly." />
            </Field>
          </CardContent>
        </Card>
        <Card>
          <CardHeader title="Per-user limits" description="Lowering a limit never deletes data; it only blocks new items above it." />
          <CardContent className="grid gap-4 sm:grid-cols-2">
            {[
              ['maxTasksPerUser', 'Max tasks'],
              ['maxProjectsPerUser', 'Max projects'],
            ].map(([key, label]) => (
              <Field key={key} id={`limit-${key}`} label={label} error={errors[key]}>
                <Input {...fieldA11y(`limit-${key}`, errors[key])} type="number" inputMode="numeric" value={values.limits[key]} onChange={(e) => setNested('limits', key, e.target.value)} />
              </Field>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader title="AI features" icon={Bot} description="Controls for the AI Study Planner. Provider credentials stay in the server environment and are never shown here." />
          <CardContent className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-4">
              <label htmlFor="ai-enabled" className="text-sm font-medium text-foreground">Allow AI plan generation</label>
              <Switch id="ai-enabled" label="Allow AI plan generation" checked={values.ai?.enabled !== false} onCheckedChange={(v) => setNested('ai', 'enabled', v)} />
            </div>
            <Field id="ai-daily" label="AI requests per user per 24 hours" error={errors.aiDaily} hint="Each plan generation, regeneration or adjustment counts as one request.">
              <Input {...fieldA11y('ai-daily', errors.aiDaily, 'hint')} type="number" inputMode="numeric" min={1} max={1000} value={values.ai?.dailyRequestsPerUser ?? 30} onChange={(e) => setNested('ai', 'dailyRequestsPerUser', e.target.value)} className="sm:max-w-40" />
            </Field>
          </CardContent>
        </Card>
        <div className="flex gap-2">
          <Button type="submit" disabled={!dirty || !loaded}>
            Save settings
          </Button>
          <Button variant="ghost" disabled={!dirty} onClick={() => { setValues(saved); setErrors({}); }}>
            Discard changes
          </Button>
        </div>
      </form>
    </>
  );
}
