import { createSlice } from '@reduxjs/toolkit';

const initialState = {
  sidebarCollapsed: false,
  mobileNavOpen: false,
  /** Global task create/edit dialog (opened from sidebar, top bar, calendar, pages). */
  taskDialog: { open: false, taskId: null, defaults: null },
};

const uiSlice = createSlice({
  name: 'ui',
  initialState,
  reducers: {
    sidebarToggled(state) {
      state.sidebarCollapsed = !state.sidebarCollapsed;
    },
    mobileNavSet(state, action) {
      state.mobileNavOpen = action.payload;
    },
    /** payload: { taskId?: string, defaults?: { dueDateKey?, projectId?, time? } } */
    taskDialogOpened(state, action) {
      state.taskDialog = { open: true, taskId: action.payload?.taskId ?? null, defaults: action.payload?.defaults ?? null };
    },
    taskDialogClosed(state) {
      state.taskDialog = { open: false, taskId: null, defaults: null };
    },
  },
});

export const { sidebarToggled, mobileNavSet, taskDialogOpened, taskDialogClosed } = uiSlice.actions;
export default uiSlice.reducer;
