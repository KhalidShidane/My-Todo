import { createSlice } from '@reduxjs/toolkit';
import { loadWorkspace, workspaceReset } from '@/state/workspaceSlice';
import { projectDeleted } from '@/features/projects/projectsSlice';
import { createId } from '@/lib/format';

const touch = (task) => {
  task.updatedAt = new Date().toISOString();
};

/** Keeps completedAt in sync with status (BR-06). */
function applyStatus(task, status) {
  if (status === task.status) return;
  task.status = status;
  task.completedAt = status === 'completed' ? new Date().toISOString() : null;
}

const tasksSlice = createSlice({
  name: 'tasks',
  initialState: [],
  reducers: {
    taskAdded: {
      reducer(state, action) {
        state.unshift(action.payload);
      },
      prepare(data) {
        const now = new Date().toISOString();
        const status = data.status ?? 'todo';
        return {
          payload: {
            id: createId('tsk'),
            description: '',
            priority: 'medium',
            dueDate: null,
            allDay: false,
            projectId: null,
            tags: [],
            ...data,
            status,
            subtasks: (data.subtasks ?? []).map((s, position) => ({
              id: createId('sub'),
              title: s.title,
              isCompleted: Boolean(s.isCompleted),
              completedAt: s.isCompleted ? now : null,
              position,
            })),
            completedAt: status === 'completed' ? now : null,
            createdAt: now,
            updatedAt: now,
          },
        };
      },
    },
    taskServerAdded(state, action) {
      if (!state.some((task) => task.id === action.payload.id)) state.unshift(action.payload);
    },
    /** Server-created/updated tasks from other features (AI Study Planner); no API sync is triggered. */
    tasksUpserted(state, action) {
      for (const task of action.payload) {
        const index = state.findIndex((t) => t.id === task.id);
        if (index >= 0) state[index] = task;
        else state.unshift(task);
      }
    },
    /** payload: { id, changes } — changes may include status, subtasks (full replacement). */
    taskUpdated(state, action) {
      const { id, changes } = action.payload;
      const task = state.find((t) => t.id === id);
      if (!task) return;
      const { status, subtasks, ...rest } = changes;
      Object.assign(task, rest);
      if (!task.dueDate) task.allDay = false;
      if (status) applyStatus(task, status);
      if (subtasks) {
        const now = new Date().toISOString();
        task.subtasks = subtasks.map((s, position) => ({
          id: s.id ?? createId('sub'),
          title: s.title,
          isCompleted: Boolean(s.isCompleted),
          completedAt: s.isCompleted ? (s.completedAt ?? now) : null,
          position,
        }));
      }
      touch(task);
    },
    taskDeleted(state, action) {
      return state.filter((t) => t.id !== action.payload);
    },
    /** Re-inserts a deleted task (Undo). */
    taskRestored(state, action) {
      if (!state.some((t) => t.id === action.payload.id)) state.unshift(action.payload);
    },
    taskServerReplaced(state, action) {
      const index = state.findIndex((t) => t.id === action.payload.localId);
      if (index >= 0) state[index] = action.payload.task;
    },
    taskCompleted(state, action) {
      const task = state.find((t) => t.id === action.payload);
      if (task) {
        applyStatus(task, 'completed');
        touch(task);
      }
    },
    taskReopened(state, action) {
      const task = state.find((t) => t.id === action.payload);
      if (task && task.status === 'completed') {
        applyStatus(task, 'todo');
        touch(task);
      }
    },
    subtaskToggled(state, action) {
      const { taskId, subtaskId } = action.payload;
      const subtask = state.find((t) => t.id === taskId)?.subtasks.find((s) => s.id === subtaskId);
      if (!subtask) return;
      subtask.isCompleted = !subtask.isCompleted;
      subtask.completedAt = subtask.isCompleted ? new Date().toISOString() : null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(loadWorkspace.fulfilled, (_, action) => action.payload.tasks)
      .addCase(workspaceReset, () => [])
      // BR-08: deleting a project un-assigns or deletes its tasks.
      .addCase(projectDeleted, (state, action) => {
        const { id, taskStrategy } = action.payload;
        if (taskStrategy === 'delete') return state.filter((t) => t.projectId !== id);
        state.forEach((t) => {
          if (t.projectId === id) t.projectId = null;
        });
        return undefined;
      });
  },
});

export const {
  taskAdded,
  taskServerAdded,
  tasksUpserted,
  taskUpdated,
  taskDeleted,
  taskRestored,
  taskServerReplaced,
  taskCompleted,
  taskReopened,
  subtaskToggled,
} = tasksSlice.actions;
export default tasksSlice.reducer;
