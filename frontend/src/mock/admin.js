// Mock platform data for the admin area. Aggregates only — the admin never sees workspace content
// (docs BR-14).

import { addDays } from '@/lib/dates';

const FIRST = ['Liam', 'Sofia', 'Noah', 'Hana', 'Omar', 'Maya', 'Lucas', 'Zara', 'Ethan', 'Leila', 'Mateo', 'Aisha', 'Daniel', 'Nora', 'Samuel', 'Ines', 'Kofi', 'Elena', 'Yusuf', 'Clara', 'Ravi', 'Freya', 'Tariq'];
const LAST = ['Okafor', 'Silva', 'Haddad', 'Tanaka', 'Mensah', 'Kowalski', 'Ndlovu', 'Rossi', 'Farah', 'Larsen', 'Moreau', 'Ali', 'Novak', 'Ibrahim', 'Costa', 'Weber', 'Asante', 'Petrov', 'Diallo', 'Berg', 'Sharma', 'Jensen', 'Hassan'];

export function createMockAdminUsers(now = new Date()) {
  const users = FIRST.map((first, i) => {
    const last = LAST[i];
    const created = addDays(now, -(5 + i * 9));
    const suspended = i === 4 || i === 15;
    return {
      id: `usr_${String(i + 1).padStart(3, '0')}`,
      name: `${first} ${last}`,
      email: `${first}.${last}@example.com`.toLowerCase(),
      role: i === 0 ? 'super_admin' : 'user',
      status: suspended ? 'suspended' : 'active',
      createdAt: created.toISOString(),
      lastLoginAt: addDays(now, -((i * 3) % 17)).toISOString(),
      lastActiveAt: addDays(now, -((i * 3) % 17)).toISOString(),
      taskCount: 12 + ((i * 37) % 180),
      counts: { completedTasks: 6 + ((i * 23) % 120), projects: 1 + (i % 6) },
      activeSessionCount: suspended ? 0 : 1 + (i % 3),
      suspension: suspended
        ? { reason: i === 4 ? 'Automated spam reports from multiple users.' : 'Payment dispute under review by support.', suspendedAt: addDays(now, -2).toISOString(), suspendedBy: 'Amina Yusuf' }
        : null,
    };
  });
  return users;
}

export function createMockActivity(now = new Date()) {
  const minutesAgo = (m) => new Date(now.getTime() - m * 60_000).toISOString();
  const rows = [
    ['auth.login', 'Amina Yusuf', null, 3],
    ['auth.register', 'Freya Jensen', null, 18],
    ['auth.login_failed', null, 'Omar Mensah', 41],
    ['admin.settings_updated', 'Amina Yusuf', null, 75, { changedKeys: ['announcement'] }],
    ['auth.password_reset_requested', 'Clara Berg', null, 130],
    ['auth.password_reset_completed', 'Clara Berg', null, 142],
    ['admin.user_suspended', 'Amina Yusuf', 'Omar Mensah', 60 * 26, { reason: 'Automated spam reports from multiple users.' }],
    ['auth.lockout', null, 'Omar Mensah', 60 * 27],
    ['auth.refresh_reuse_detected', 'Kofi Asante', null, 60 * 30],
    ['user.password_changed', 'Hana Tanaka', null, 60 * 33],
    ['auth.logout_all', 'Hana Tanaka', null, 60 * 33 + 2],
    ['admin.user_activated', 'Amina Yusuf', 'Lucas Ndlovu', 60 * 50],
    ['auth.register', 'Tariq Hassan', null, 60 * 52],
    ['user.account_deleted', 'Former user', null, 60 * 70],
  ];
  return rows.map(([action, actor, target, mins, metadata = {}], i) => ({
    id: `act_${i + 1}`,
    action,
    actor,
    targetUser: target,
    ipMasked: `198.51.100.xxx`,
    metadata,
    createdAt: minutesAgo(mins),
  }));
}

export function createMockPlatformSeries(days = 30, now = new Date()) {
  return Array.from({ length: days }, (_, i) => {
    const date = addDays(now, -(days - 1 - i));
    const weekend = [0, 6].includes(date.getDay());
    return {
      label: date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      registrations: Math.round((weekend ? 22 : 40) + ((i * 17) % 19)),
      tasksCreated: Math.round((weekend ? 3900 : 6400) + ((i * 431) % 1300)),
    };
  });
}

export const MOCK_PLATFORM_STATS = {
  users: { total: 10234, activeAccounts: 10180, suspended: 54, admins: 2, newLast7Days: 312, newLast30Days: 1240, activeLast7Days: 2410, activeLast30Days: 5320 },
  content: { totalTasks: 2034112, completedTasks: 1220450, platformCompletionRate: 60, tasksCreatedLast7Days: 48210, totalProjects: 50211 },
};

export const DEFAULT_PLATFORM_SETTINGS = {
  registrationEnabled: true,
  maintenance: { enabled: false, message: '' },
  announcement: { enabled: false, message: '', variant: 'info' },
  limits: { maxTasksPerUser: 10000, maxProjectsPerUser: 200 },
  ai: { enabled: true, dailyRequestsPerUser: 30 },
};

export const AUDIT_ACTION_LABELS = {
  'auth.register': 'Registered',
  'auth.login': 'Signed in',
  'auth.login_failed': 'Failed sign-in',
  'auth.logout': 'Signed out',
  'auth.logout_all': 'Signed out everywhere',
  'auth.lockout': 'Account locked',
  'auth.password_reset_requested': 'Password reset requested',
  'auth.password_reset_completed': 'Password reset completed',
  'auth.refresh_reuse_detected': 'Token reuse detected',
  'user.password_changed': 'Password changed',
  'user.account_deleted': 'Account deleted',
  'admin.user_suspended': 'User suspended',
  'admin.user_activated': 'User activated',
  'admin.settings_updated': 'Settings updated',
};
