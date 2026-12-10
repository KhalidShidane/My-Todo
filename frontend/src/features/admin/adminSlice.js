import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { apiClient } from '@/services/apiClient';
import { DEFAULT_PLATFORM_SETTINGS } from '@/mock/admin';

async function pages(path) {
  const items = [];
  let page = 1;
  while (true) {
    const { data } = await apiClient.get(path, { params: { page, limit: 100 } });
    items.push(...data.data);
    if (page >= data.meta.totalPages) break;
    page += 1;
  }
  return items;
}

async function fetchAdminData() {
  const [{ data: overviewResult }, activity] = await Promise.all([
    apiClient.get('/admin/overview'), pages('/admin/activity'),
  ]);
  const overview = overviewResult.data, tasks = overview.tasks;
  const regByDate = new Map(overview.registrations.map((x) => [x.date, x.count]));
  const taskByDate = new Map();
  overview.taskTrend.forEach((x) => taskByDate.set(x.date, (taskByDate.get(x.date) ?? 0) + x.count));
  const completeByDate = new Map(overview.completionTrend.map((x) => [x.date, x.count]));
  const activeByDate = new Map(overview.activeTrend.map((x) => [x.date, x.count]));
  const tenantByDate = new Map(overview.tenants.trend.map((x) => [x.date, x.count]));
  const allDates = [...new Set([...regByDate.keys(), ...activeByDate.keys(), ...taskByDate.keys(), ...completeByDate.keys(), ...tenantByDate.keys()])].sort();
  const series = allDates.slice(-30).map((date) => ({ period: date, label: new Date(`${date}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }), registrations: regByDate.get(date) ?? 0, tenants: tenantByDate.get(date) ?? 0, activeUsers: activeByDate.get(date) ?? 0, tasksCreated: taskByDate.get(date) ?? 0, created: taskByDate.get(date) ?? 0, completed: completeByDate.get(date) ?? 0 }));
  const total = tasks.total;
  return {
    activity, series,
    stats: {
      users: overview.users,
      tenants: overview.tenants,
      accountStatus: [
        { name: 'Active', value: overview.users.activeAccounts, color: 'var(--success)' },
        { name: 'Suspended', value: overview.users.suspended, color: 'var(--destructive)' },
      ],
      content: { totalTasks: total, completedTasks: tasks.completed, platformCompletionRate: total ? Math.round(tasks.completed * 100 / total) : 0, tasksCreatedLast7Days: tasks.createdLast7Days, totalProjects: overview.projects },
    },
  };
}

export const loadAdminData = createAsyncThunk('admin/load', fetchAdminData, { condition: (_, { getState }) => getState().admin.status === 'idle' });
const adminSlice = createSlice({
  name: 'admin',
  initialState: { status: 'idle', users: [], activity: [], series: [], stats: null, platformSettings: DEFAULT_PLATFORM_SETTINGS },
  reducers: {
    adminDataReset(state) { state.status = 'idle'; state.users = []; state.activity = []; state.series = []; state.stats = null; },
    platformSettingsLoaded(state, action) { state.platformSettings = action.payload; },
    platformSettingsSaved(state, action) { state.platformSettings = action.payload; },
    announcementLoaded(state, action) { state.platformSettings.announcement = action.payload; },
    userStatusChanged(state, action) {
      const { userId, status } = action.payload, user = state.users.find((u) => u.id === userId);
      if (!user) return;
      user.status = status;
      if (state.stats?.users) { state.stats.users.suspended += status === 'suspended' ? 1 : -1; state.stats.users.activeAccounts += status === 'suspended' ? -1 : 1; }
    },
  },
  extraReducers: (builder) => builder.addCase(loadAdminData.pending, (state) => { state.status = 'loading'; }).addCase(loadAdminData.fulfilled, (state, action) => Object.assign(state, action.payload, { status: 'ready' })).addCase(loadAdminData.rejected, (state) => { state.status = 'error'; }).addCase('workspace/workspaceReset', () => ({ status: 'idle', users: [], activity: [], series: [], stats: null, platformSettings: DEFAULT_PLATFORM_SETTINGS })),
});
export const { userStatusChanged, adminDataReset, platformSettingsLoaded, platformSettingsSaved, announcementLoaded } = adminSlice.actions;
export default adminSlice.reducer;
