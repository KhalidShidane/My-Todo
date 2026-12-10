import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { fetchWorkspace } from '@/services/workspaceApi';

/** Loads tasks, projects and notifications for the active workspace. */
export const loadWorkspace = createAsyncThunk('workspace/load', fetchWorkspace, {
  condition: (_, { getState }) => getState().workspace.status === 'idle',
});

const workspaceSlice = createSlice({
  name: 'workspace',
  initialState: { status: 'idle', error: null },
  reducers: {
    workspaceReset() {
      return { status: 'idle', error: null };
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(loadWorkspace.pending, (state) => {
        state.status = 'loading';
        state.error = null;
      })
      .addCase(loadWorkspace.fulfilled, (state) => {
        state.status = 'ready';
        state.error = null;
      })
      .addCase(loadWorkspace.rejected, (state, action) => {
        state.status = 'error';
        state.error = action.error.message ?? 'Could not load your workspace.';
      });
  },
});

export const { workspaceReset } = workspaceSlice.actions;
export default workspaceSlice.reducer;

export const selectWorkspaceReady = (state) => state.workspace.status === 'ready';
