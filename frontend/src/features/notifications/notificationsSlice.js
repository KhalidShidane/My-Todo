import { createSlice } from '@reduxjs/toolkit';
import { loadWorkspace, workspaceReset } from '@/state/workspaceSlice';
import { taskDeleted } from '@/features/tasks/tasksSlice';
import { projectDeleted } from '@/features/projects/projectsSlice';

const notificationsSlice = createSlice({
  name: 'notifications',
  initialState: [],
  reducers: {
    notificationsLoaded(_state, action) { return action.payload; },
    notificationReadSet(state, action) {
      const { id, isRead } = action.payload;
      const n = state.find((x) => x.id === id);
      if (n) n.isRead = isRead;
    },
    allNotificationsRead(state) {
      state.forEach((n) => {
        n.isRead = true;
      });
    },
    notificationDeleted(state, action) {
      return state.filter((n) => n.id !== action.payload);
    },
    readNotificationsCleared(state) {
      return state.filter((n) => !n.isRead);
    },
    allNotificationsCleared() { return []; },
  },
  extraReducers: (builder) => {
    builder
      .addCase(loadWorkspace.fulfilled, (_, action) => action.payload.notifications)
      .addCase(workspaceReset, () => [])
      // Cascade: notifications about deleted resources are removed (DATABASE-DESIGN §6).
      .addCase(taskDeleted, (state, action) => state.filter((n) => n.resourceId !== action.payload))
      .addCase(projectDeleted, (state, action) => state.filter((n) => n.resourceId !== action.payload.id));
  },
});

export const { notificationsLoaded, notificationReadSet, allNotificationsRead, notificationDeleted, readNotificationsCleared, allNotificationsCleared } =
  notificationsSlice.actions;
export default notificationsSlice.reducer;

export const selectNotifications = (state) => state.notifications;
export const selectUnreadCount = (state) => state.notifications.filter((n) => !n.isRead).length;

export const notificationLink = (n) =>
  n.resourceType === 'task' ? `/tasks/${n.resourceId}` : n.resourceType === 'project' ? `/projects/${n.resourceId}` : n.resourceType === 'study_plan' ? `/study-planner/${n.resourceId}` : null;
