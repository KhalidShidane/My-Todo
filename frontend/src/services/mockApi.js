// Mock service layer. Phase 02 has NO backend: these functions return demo data after a short
// simulated latency so loading states can be designed and tested. In a later phase they are
// replaced by RTK Query endpoints calling /api/v1 (docs/FRONTEND-ARCHITECTURE.md §7–8).

import { DEMO_USER } from '@/mock/user';
import { createMockNotifications, createMockProjects, createMockTasks } from '@/mock/workspace';
import { createMockActivity, createMockAdminUsers, createMockPlatformSeries, MOCK_PLATFORM_STATS } from '@/mock/admin';

const LATENCY_MS = 450;
const delay = (ms = LATENCY_MS) => new Promise((resolve) => setTimeout(resolve, ms));

export async function fetchDemoWorkspace() {
  await delay();
  const now = new Date();
  return {
    tasks: createMockTasks(now),
    projects: createMockProjects(now),
    notifications: createMockNotifications(now),
  };
}

export async function fetchAdminData() {
  await delay(550);
  const now = new Date();
  return {
    users: createMockAdminUsers(now),
    activity: createMockActivity(now),
    series: createMockPlatformSeries(30, now),
    stats: MOCK_PLATFORM_STATS,
  };
}

/**
 * Mock sign-in. Any syntactically valid credentials succeed — nothing is verified and no account
 * exists. Signing in with the demo email opens the demo admin account.
 */
export async function mockLogin({ email }) {
  await delay(650);
  if (email.trim().toLowerCase() === DEMO_USER.email) return { ...DEMO_USER, lastLoginAt: new Date().toISOString() };
  const local = email.split('@')[0].replace(/[._-]+/g, ' ');
  const name = local.replace(/\b\w/g, (c) => c.toUpperCase()).trim() || 'New User';
  return { ...DEMO_USER, id: 'usr_local', name, email: email.trim().toLowerCase(), role: 'user', jobTitle: '', bio: '' };
}

export async function mockRegister({ name, email }) {
  await delay(750);
  return {
    ...DEMO_USER,
    id: 'usr_local',
    name: name.trim(),
    email: email.trim().toLowerCase(),
    role: 'user',
    jobTitle: '',
    bio: '',
    createdAt: new Date().toISOString(),
  };
}

export async function mockAccepted() {
  await delay(700);
  return { ok: true };
}
