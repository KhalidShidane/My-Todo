import { configureStore } from '@reduxjs/toolkit';
import authReducer from '@/features/auth/authSlice';
import tasksReducer from '@/features/tasks/tasksSlice';
import projectsReducer from '@/features/projects/projectsSlice';
import notificationsReducer from '@/features/notifications/notificationsSlice';
import adminReducer from '@/features/admin/adminSlice';
import studyPlannerReducer from '@/features/studyPlanner/studyPlannerSlice';
import settingsReducer from '@/state/settingsSlice';
import uiReducer from '@/state/uiSlice';
import toastReducer from '@/state/toastSlice';
import workspaceReducer from '@/state/workspaceSlice';
import { syncMiddleware } from '@/services/syncMiddleware';

export const store = configureStore({
  reducer: {
    auth: authReducer,
    settings: settingsReducer,
    ui: uiReducer,
    toasts: toastReducer,
    workspace: workspaceReducer,
    tasks: tasksReducer,
    projects: projectsReducer,
    notifications: notificationsReducer,
    admin: adminReducer,
    studyPlanner: studyPlannerReducer,
  },
  middleware: (getDefaultMiddleware) => getDefaultMiddleware().concat(syncMiddleware),
});

