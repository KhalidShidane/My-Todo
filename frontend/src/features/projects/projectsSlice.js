import { createSlice } from '@reduxjs/toolkit';
import { loadWorkspace, workspaceReset } from '@/state/workspaceSlice';
import { createId } from '@/lib/format';

const projectsSlice = createSlice({
  name: 'projects',
  initialState: [],
  reducers: {
    projectAdded: {
      reducer(state, action) {
        state.unshift(action.payload);
      },
      prepare(data) {
        const now = new Date().toISOString();
        return {
          payload: {
            id: createId('prj'),
            description: '',
            color: '#0EA5E9',
            status: 'active',
            startDate: null,
            deadline: null,
            ...data,
            completedAt: data.status === 'completed' ? now : null,
            createdAt: now,
            updatedAt: now,
          },
        };
      },
    },
    projectUpdated(state, action) {
      const { id, changes } = action.payload;
      const project = state.find((p) => p.id === id);
      if (!project) return;
      if (changes.status && changes.status !== project.status) {
        project.completedAt = changes.status === 'completed' ? new Date().toISOString() : null;
      }
      Object.assign(project, changes, { updatedAt: new Date().toISOString() });
    },
    projectServerReplaced(state, action) {
      const index = state.findIndex((p) => p.id === action.payload.localId);
      if (index >= 0) state[index] = action.payload.project;
    },
    /** payload: { id, taskStrategy: 'unassign' | 'delete' } — tasksSlice applies the strategy. */
    projectDeleted(state, action) {
      return state.filter((p) => p.id !== action.payload.id);
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(loadWorkspace.fulfilled, (_, action) => action.payload.projects)
      .addCase(workspaceReset, () => []);
  },
});

export const { projectAdded, projectUpdated, projectDeleted, projectServerReplaced } = projectsSlice.actions;
export default projectsSlice.reducer;

export const selectProjects = (state) => state.projects;
export const selectProjectById = (state, id) => state.projects.find((p) => p.id === id) ?? null;

export const isProjectNameTaken = (projects, name, exceptId = null) =>
  projects.some((p) => p.id !== exceptId && p.name.trim().toLowerCase() === name.trim().toLowerCase());
