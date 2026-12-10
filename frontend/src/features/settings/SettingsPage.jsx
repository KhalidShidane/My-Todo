import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { Bell, Download, KeyRound, Laptop, LogOut, Palette, ShieldCheck, SlidersHorizontal, Smartphone, Trash2, User } from 'lucide-react';
import { Badge, Button, Card, CardContent, CardHeader, Field, Input, Select, Switch, TabPanel, Tabs } from '@/components/ui';
import { PageHeader } from '@/components/common/PageHeader';
import { ThemePicker } from '@/components/common/ThemeToggle';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { PasswordChangeForm } from '@/features/profile/ProfilePage';
import { signedOut } from '@/features/auth/authSlice';
import { settingsReset, settingsUpdated } from '@/state/settingsSlice';
import { toastShown } from '@/state/toastSlice';
import { workspaceReset } from '@/state/workspaceSlice';
import { deleteAccount, exportAccountData, getSessions, logoutAll, revokeSession } from '@/services/workspaceApi';
import { apiClient, errorMessage } from '@/services/apiClient';
import { ACCENT_COLORS, ACCENT_SWATCHES, DATE_FORMATS, LEAD_TIME_OPTIONS } from '@/lib/constants';
import { formatRelativeTime, toDateKey } from '@/lib/dates';
import { cn } from '@/lib/cn';

const TABS = [
  { value: 'appearance', label: 'Appearance', icon: Palette },
  { value: 'account', label: 'Account', icon: User },
  { value: 'notifications', label: 'Notifications', icon: Bell },
  { value: 'preferences', label: 'Preferences', icon: SlidersHorizontal },
  { value: 'privacy', label: 'Privacy', icon: ShieldCheck },
];

function SettingRow({ id, title, description, children }) {
  return (
    <div className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-8">
      <div className="min-w-0">
        <label htmlFor={id} className="text-sm font-medium text-foreground">
          {title}
        </label>
        {description && <p className="mt-0.5 text-small text-muted-foreground">{description}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function AppearanceTab() {
  const dispatch = useDispatch();
  const accent = useSelector((s) => s.settings.accentColor);
  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader title="Theme" description="Choose Light, Dark, or follow your device setting. Changes apply instantly." />
        <CardContent>
          <ThemePicker />
        </CardContent>
      </Card>
      <Card>
        <CardHeader title="Accent colour" description="Used for buttons, links and highlights." />
        <CardContent>
          <div role="radiogroup" aria-label="Accent colour" className="flex flex-wrap gap-3">
            {ACCENT_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={accent === c}
                onClick={() => dispatch(settingsUpdated({ accentColor: c }))}
                className={cn(
                  'flex items-center gap-2 rounded-lg border px-3 py-2 text-sm capitalize transition-colors',
                  accent === c ? 'border-primary bg-primary-soft text-foreground' : 'border-border text-muted-foreground hover:border-input hover:text-foreground',
                )}
              >
                <span className="size-4 rounded-full" style={{ backgroundColor: ACCENT_SWATCHES[c] }} aria-hidden="true" />
                {c}
              </button>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function AccountTab() {
  const user = useSelector((s) => s.auth.user);
  const dispatch = useDispatch();
  const [sessions, setSessions] = useState([]);
  const [signOutAllOpen, setSignOutAllOpen] = useState(false);
  useEffect(() => { getSessions().then(setSessions).catch(() => setSessions([])); }, []);
  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader title="Account" description="Your sign-in details." action={<Link to="/profile" className="text-small font-medium text-primary-text hover:underline">Edit profile</Link>} />
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-3">
            <div>
              <dt className="text-small text-muted-foreground">Name</dt>
              <dd className="text-sm font-medium text-foreground">{user.name}</dd>
            </div>
            <div>
              <dt className="text-small text-muted-foreground">Email</dt>
              <dd className="truncate text-sm font-medium text-foreground">{user.email}</dd>
            </div>
            <div>
              <dt className="text-small text-muted-foreground">Role</dt>
              <dd>
                <Badge variant={user.role === 'super_admin' ? 'primary' : 'neutral'}>
                  {user.role === 'super_admin' ? 'Super Admin' : 'User'}
                </Badge>
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>
      <Card>
        <CardHeader title="Password" icon={KeyRound} />
        <CardContent>
          <PasswordChangeForm />
        </CardContent>
      </Card>
      <Card>
        <CardHeader title="Active sessions" description="Devices currently signed in to your account." action={<Button variant="outline" size="sm" onClick={() => setSignOutAllOpen(true)}><LogOut /> Sign out everywhere</Button>} />
        <CardContent className="pt-3">
          <ul className="divide-y divide-border">
            {sessions.map((s) => (
              <li key={s.id} className="flex items-center gap-3 py-3">
                <span className="flex size-9 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                  {s.device.includes('iPhone') ? <Smartphone className="size-4" /> : <Laptop className="size-4" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 text-sm font-medium text-foreground">
                  {s.userAgent || 'Signed-in device'} {s.isCurrent && <Badge variant="success">This device</Badge>}
                  </p>
                  <p className="text-small text-muted-foreground">
                    {s.ipMasked || 'Unknown location'} · active {formatRelativeTime(s.lastUsedAt)}
                  </p>
                </div>
                {!s.isCurrent && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      revokeSession(s.id).then(() => { setSessions((list) => list.filter((x) => x.id !== s.id)); dispatch(toastShown({ title: 'Session revoked', description: s.userAgent })); }).catch((error) => dispatch(toastShown({ title: 'Could not revoke session', description: errorMessage(error), variant: 'destructive' })));
                    }}
                  >
                    Revoke
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
      <ConfirmDialog
        open={signOutAllOpen}
        onClose={() => setSignOutAllOpen(false)}
        title="Sign out of all devices?"
        description="Every session, including this one, will end. You will need to sign in again."
        confirmLabel="Sign out everywhere"
        onConfirm={async () => { try { await logoutAll(); dispatch(workspaceReset()); dispatch(signedOut('You were signed out of all devices.')); } catch (error) { dispatch(toastShown({ title: 'Could not sign out everywhere', description: errorMessage(error), variant: 'destructive' })); } }}
      />
    </div>
  );
}

function NotificationsTab() {
  const dispatch = useDispatch();
  const prefs = useSelector((s) => s.settings.notifications);
  const toggle = (key) => (value) => dispatch(settingsUpdated({ notifications: { [key]: value } }));
  const rows = [
    ['dueSoon', 'Due soon', 'A heads-up before a task is due.'],
    ['overdue', 'Overdue tasks', 'When an open task passes its due date.'],
    ['reminders', 'Task reminders', 'At the reminder time you set on a task.'],
    ['projectDeadlines', 'Project deadlines', 'When a project deadline is approaching.'],
  ];
  return (
    <Card>
      <CardHeader title="In-app notifications" description="Choose what appears in your notification centre." />
      <CardContent className="divide-y divide-border">
        <SettingRow id="notif-enabled" title="Notifications" description="Pause or resume all in-app task alerts.">
          <Switch id="notif-enabled" label="Enable notifications" checked={prefs.enabled} onCheckedChange={toggle('enabled')} />
        </SettingRow>
        {rows.map(([key, title, description]) => (
          <SettingRow key={key} id={`notif-${key}`} title={title} description={description}>
            <Switch id={`notif-${key}`} label={title} checked={prefs[key]} onCheckedChange={toggle(key)} />
          </SettingRow>
        ))}
        <SettingRow id="notif-lead" title="Due-soon lead time" description="How early the due-soon alert arrives.">
          <Select
            id="notif-lead"
            value={String(prefs.dueSoonLeadHours)}
            onChange={(e) => dispatch(settingsUpdated({ notifications: { dueSoonLeadHours: Number(e.target.value) } }))}
            options={LEAD_TIME_OPTIONS.map((h) => ({ value: String(h), label: h === 1 ? '1 hour before' : `${h} hours before` }))}
            className="w-44"
          />
        </SettingRow>
        <SettingRow id="notif-security" title="Security alerts" description="Password changes and other account security events. Always on.">
          <Switch id="notif-security" label="Security alerts" checked disabled onCheckedChange={() => {}} />
        </SettingRow>
      </CardContent>
    </Card>
  );
}

function PreferencesTab() {
  const dispatch = useDispatch();
  const settings = useSelector((s) => s.settings);
  return (
    <div className="flex flex-col gap-6">
      <WorkspaceSettingsCard />
      <Card>
        <CardHeader title="Date and time" description="How dates and calendars are displayed." />
        <CardContent className="divide-y divide-border">
        <SettingRow id="pref-date" title="Date format">
          <Select id="pref-date" value={settings.dateFormat} onChange={(e) => dispatch(settingsUpdated({ dateFormat: e.target.value }))} options={DATE_FORMATS} className="w-44" />
        </SettingRow>
        <SettingRow id="pref-week" title="Start of week" description="Used by the calendar and weekly analytics.">
          <Select
            id="pref-week"
            value={String(settings.weekStartsOn)}
            onChange={(e) => dispatch(settingsUpdated({ weekStartsOn: Number(e.target.value) }))}
            options={[
              { value: '1', label: 'Monday' },
              { value: '0', label: 'Sunday' },
            ]}
            className="w-44"
          />
        </SettingRow>
        <SettingRow id="pref-time" title="Time format">
          <Select
            id="pref-time"
            value={settings.timeFormat}
            onChange={(e) => dispatch(settingsUpdated({ timeFormat: e.target.value }))}
            options={[
              { value: '24h', label: '24-hour (14:30)' },
              { value: '12h', label: '12-hour (2:30 PM)' },
            ]}
            className="w-44"
          />
        </SettingRow>
        <SettingRow id="pref-priority" title="Default task priority" description="Used when you create a new task.">
          <Select id="pref-priority" value={settings.defaultPriority} onChange={(e) => dispatch(settingsUpdated({ defaultPriority: e.target.value }))} options={[{ value: 'low', label: 'Low' }, { value: 'medium', label: 'Medium' }, { value: 'high', label: 'High' }, { value: 'urgent', label: 'Urgent' }]} className="w-44" />
        </SettingRow>
        <SettingRow id="pref-task-view" title="Default task view" description="Choose the first list shown when you open My Tasks.">
          <Select id="pref-task-view" value={settings.defaultTaskView} onChange={(e) => dispatch(settingsUpdated({ defaultTaskView: e.target.value }))} options={[{ value: 'all', label: 'All tasks' }, { value: 'open', label: 'Open tasks' }, { value: 'today', label: 'Due today' }, { value: 'overdue', label: 'Overdue' }, { value: 'upcoming', label: 'Upcoming' }, { value: 'completed', label: 'Completed' }]} className="w-44" />
        </SettingRow>
        </CardContent>
      </Card>
    </div>
  );
}

function WorkspaceSettingsCard() {
  const dispatch = useDispatch();
  const [workspace, setWorkspace] = useState(null);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    apiClient.get('/workspace').then(({ data }) => { setWorkspace(data.data); setName(data.data.name); }).catch((e) => setError(errorMessage(e)));
  }, []);
  const save = async (event) => {
    event.preventDefault();
    if (name.trim().length < 2 || name.trim().length > 100) { setError('Workspace name must be between 2 and 100 characters.'); return; }
    setSaving(true); setError('');
    try {
      const { data } = await apiClient.patch('/workspace', { name: name.trim() });
      setWorkspace(data.data); setName(data.data.name);
      dispatch(toastShown({ title: 'Workspace saved', variant: 'success' }));
    } catch (e) { setError(errorMessage(e)); }
    finally { setSaving(false); }
  };
  return (
    <Card>
      <CardHeader title="Personal workspace" description="A private workspace for your tasks, projects and goals." />
      <CardContent>
        <form onSubmit={save} className="flex flex-col gap-4">
          <Field id="workspace-name" label="Workspace name" error={error}>
            <Input id="workspace-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={100} disabled={!workspace || saving} />
          </Field>
          {workspace && <p className="text-xs text-muted-foreground">Workspace ID: {workspace.slug} · {workspace.status}</p>}
          <div><Button type="submit" disabled={!workspace || saving || name.trim() === workspace?.name}>{saving ? 'Saving…' : 'Save workspace'}</Button></div>
        </form>
      </CardContent>
    </Card>
  );
}

function PrivacyTab() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [deleteOpen, setDeleteOpen] = useState(false);

  const exportData = () => {
    exportAccountData().then((data) => {
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = url; a.download = `taskly-export-${toDateKey(new Date())}.json`; a.click(); URL.revokeObjectURL(url);
      dispatch(toastShown({ title: 'Export downloaded', description: 'Your account data was saved as JSON.', variant: 'success' }));
    }).catch((error) => dispatch(toastShown({ title: 'Could not export data', description: errorMessage(error), variant: 'destructive' })));
  };

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader title="Your data" description="What Taskly stores and who can see it." />
        <CardContent className="space-y-3 text-body text-muted-foreground">
          <p>Your tasks, projects and notifications are private to you. Administrators can see account details and totals, never the content of your workspace.</p>
          <p>Notifications are kept for 90 days. Security records are kept for 180 days.</p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader title="Export your data" description="Download everything in your workspace as a JSON file." />
        <CardContent>
          <Button variant="outline" onClick={exportData}>
            <Download /> Download my data
          </Button>
        </CardContent>
      </Card>
      <Card className="border-destructive/40">
        <CardHeader title="Delete account" description="Permanently delete your account and all workspace data. This cannot be undone." />
        <CardContent>
          <Button variant="destructive" onClick={() => setDeleteOpen(true)}>
            <Trash2 /> Delete account
          </Button>
        </CardContent>
      </Card>
      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Delete your account?"
        description="This permanently deletes your account and workspace data. Type DELETE and enter your current password to continue."
        requireText="DELETE"
        requirePassword
        confirmLabel="Delete account"
        onConfirm={async (_choice, password) => { try { await deleteAccount(password); dispatch(workspaceReset()); dispatch(settingsReset()); dispatch(signedOut('Your account was deleted.')); navigate('/', { replace: true }); } catch (error) { dispatch(toastShown({ title: 'Could not delete account', description: errorMessage(error), variant: 'destructive' })); } }}
      />
    </div>
  );
}

export function SettingsPage() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.some((t) => t.value === params.get('tab')) ? params.get('tab') : 'appearance';
  const label = TABS.find((t) => t.value === tab).label;
  return (
    <>
      <PageHeader title="Settings" description="Personalise Taskly. Preferences are saved to your account." />
      <Tabs label="Settings sections" tabs={TABS} value={tab} onValueChange={(v) => setParams({ tab: v }, { replace: true })} className="mb-6" />
      <TabPanel label={label} className="max-w-3xl">
        {tab === 'appearance' && <AppearanceTab />}
        {tab === 'account' && <AccountTab />}
        {tab === 'notifications' && <NotificationsTab />}
        {tab === 'preferences' && <PreferencesTab />}
        {tab === 'privacy' && <PrivacyTab />}
      </TabPanel>
    </>
  );
}
