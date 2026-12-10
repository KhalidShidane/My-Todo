import { apiClient, errorMessage } from './apiClient';
import { taskServerReplaced } from '@/features/tasks/tasksSlice';
import { projectServerReplaced } from '@/features/projects/projectsSlice';
import { workspaceReset, loadWorkspace } from '@/state/workspaceSlice';
import { toastShown } from '@/state/toastSlice';
import { settingsLoaded } from '@/state/settingsSlice';

const cleanTask = (task, preserveSubtaskIds = false) => {
  const payload = { ...task };
  for (const key of ['id','_id','__v','owner','createdAt','updatedAt','completedAt','priorityRank','notificationState','recurrenceKey','dependencies','categoryId','category','studyLink']) delete payload[key];
  payload.subtasks = (payload.subtasks ?? []).map((subtask) => { const cleaned = { ...subtask }; if (!preserveSubtaskIds) delete cleaned.id; delete cleaned.completedAt; return cleaned; });
  payload.checklist = (payload.checklist ?? []).map(({ title, isCompleted }) => ({ title, isCompleted }));
  if (payload.recurrence) payload.recurrence = Object.fromEntries(Object.entries(payload.recurrence).filter(([key]) => ['frequency','interval','weekdays','dayOfMonth','until'].includes(key)));
  return payload;
};
const cleanProject = (project) => { const body = { ...project }; for (const key of ['id','createdAt','updatedAt','completedAt','progress','taskBreakdown']) delete body[key]; return body; };

// A project created in the UI has a local id until the server answers. Delete/edit requests made in
// that window would send the local id (rejected as "invalid fields"), so they wait for the create.
const pendingProjectIds = new Map();
const isServerId = (id) => /^[a-f\d]{24}$/i.test(id);
const resolveProjectId = async (id) => (isServerId(id) ? id : (await pendingProjectIds.get(id)) ?? null);

export const syncMiddleware = (store) => (next) => (action) => {
  const result = next(action);
  const state = store.getState();
  if (action.type === 'auth/signedIn' || action.type === 'auth/sessionChecked') {
    const user = action.payload;
    if (user?.settings) store.dispatch(settingsLoaded(user.settings));
  }
  const sync = async (operation) => {
    try { await operation(); }
    catch (error) {
      store.dispatch(toastShown({ title: 'Could not save changes', description: errorMessage(error), variant: 'destructive' }));
      store.dispatch(workspaceReset());
      store.dispatch(loadWorkspace());
    }
  };
  if (action.type === 'tasks/taskAdded') {
    const task = action.payload;
    sync(async () => { const { data } = await apiClient.post('/tasks', cleanTask(task)); store.dispatch(taskServerReplaced({ localId: task.id, task: data.data })); });
  } else if (action.type === 'tasks/taskUpdated') {
    sync(async () => { const { id, changes } = action.payload; const { data } = await apiClient.patch(`/tasks/${id}`, cleanTask({ ...state.tasks.find((t) => t.id === id), ...changes }, true)); store.dispatch(taskServerReplaced({ localId: id, task: data.data })); });
  } else if (action.type === 'tasks/taskCompleted' || action.type === 'tasks/taskReopened') {
    const id = action.payload, task = state.tasks.find((t) => t.id === id);
    if (task) sync(async () => { const status = action.type.endsWith('taskCompleted') ? 'completed' : 'todo'; const { data } = await apiClient.patch(`/tasks/${id}/status`, { status }); store.dispatch(taskServerReplaced({ localId: id, task: data.data })); });
  } else if (action.type === 'tasks/subtaskToggled') {
    const task = state.tasks.find((t) => t.id === action.payload.taskId);
    if (task) sync(async () => { const { data } = await apiClient.patch(`/tasks/${task.id}`, cleanTask(task, true)); store.dispatch(taskServerReplaced({ localId: task.id, task: data.data })); });
  } else if (action.type === 'tasks/taskRestored') {
    const task = action.payload;
    sync(async () => { const { data } = await apiClient.post('/tasks', cleanTask(task)); store.dispatch(taskServerReplaced({ localId: task.id, task: data.data })); });
  } else if (action.type === 'tasks/taskDeleted') sync(() => apiClient.delete(`/tasks/${action.payload}`));
  else if (action.type === 'projects/projectAdded') {
    const project = action.payload;
    const created = apiClient.post('/projects', cleanProject(project)).then(({ data }) => data.data);
    pendingProjectIds.set(project.id, created.then((saved) => saved.id, () => null).finally(() => setTimeout(() => pendingProjectIds.delete(project.id), 0)));
    sync(async () => { const saved = await created; store.dispatch(projectServerReplaced({ localId: project.id, project: saved })); });
  } else if (action.type === 'projects/projectUpdated') {
    const { id, changes } = action.payload;
    sync(async () => { const serverId = await resolveProjectId(id); if (!serverId) return; const current = store.getState().projects.find((p) => p.id === serverId || p.id === id); const { data } = await apiClient.patch(`/projects/${serverId}`, cleanProject({ ...current, ...changes })); store.dispatch(projectServerReplaced({ localId: current?.id ?? id, project: data.data })); });
  } else if (action.type === 'projects/projectDeleted') {
    const { id, taskStrategy = 'unassign' } = action.payload; sync(async () => { const serverId = await resolveProjectId(id); if (!serverId) return; await apiClient.delete(`/projects/${serverId}`, { params: { taskStrategy } }); });
  } else if (action.type === 'notifications/notificationReadSet') sync(() => apiClient.patch(`/notifications/${action.payload.id}/read`, { isRead: action.payload.isRead }));
  else if (action.type === 'notifications/allNotificationsRead') sync(() => apiClient.patch('/notifications/read-all'));
  else if (action.type === 'notifications/notificationDeleted') sync(() => apiClient.delete(`/notifications/${action.payload}`));
  else if (action.type === 'notifications/readNotificationsCleared') sync(() => apiClient.delete('/notifications/clear', { params: { readOnly: true } }));
  else if (action.type === 'notifications/allNotificationsCleared') sync(() => apiClient.delete('/notifications/clear'));
  else if (action.type === 'settings/settingsUpdated') sync(() => apiClient.patch('/users/me/settings', action.payload));
  else if (action.type === 'settings/themeChanged') sync(() => apiClient.patch('/users/me/settings', { theme: action.payload }));
  return result;
};
