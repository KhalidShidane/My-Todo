// Demo identities. No real accounts exist in Phase 02 — see services/mockAuth.js.

export const DEMO_USER = {
  id: 'usr_demo_amina',
  name: 'Amina Yusuf',
  email: 'amina@mytodo.demo',
  role: 'super_admin', // the demo account can explore the admin area too
  status: 'active',
  avatarUrl: null,
  jobTitle: 'Product Designer',
  bio: 'Designing calm tools for busy people. Runner, tea enthusiast.',
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
  createdAt: '2026-03-14T09:12:00.000Z',
  lastLoginAt: new Date().toISOString(),
};

export const DEFAULT_SETTINGS = {
  theme: 'system',
  accentColor: 'purple',
  weekStartsOn: 1,
  timeFormat: '24h',
  dateFormat: 'medium',
  defaultPriority: 'medium',
  defaultTaskView: 'all',
  notifications: {
    enabled: true,
    dueSoon: true,
    overdue: true,
    reminders: true,
    projectDeadlines: true,
    dueSoonLeadHours: 24,
  },
};

export function createMockSessions(now = new Date()) {
  const hoursAgo = (h) => new Date(now.getTime() - h * 3_600_000).toISOString();
  return [
    { id: 'ses_1', device: 'Chrome on Windows', ipMasked: '203.0.113.xxx', createdAt: hoursAgo(30), lastUsedAt: hoursAgo(0), isCurrent: true },
    { id: 'ses_2', device: 'Safari on iPhone', ipMasked: '198.51.100.xxx', createdAt: hoursAgo(120), lastUsedAt: hoursAgo(5), isCurrent: false },
    { id: 'ses_3', device: 'Firefox on macOS', ipMasked: '192.0.2.xxx', createdAt: hoursAgo(300), lastUsedAt: hoursAgo(52), isCurrent: false },
  ];
}
