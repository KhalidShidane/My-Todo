import { createSlice, nanoid } from '@reduxjs/toolkit';

/**
 * Toasts are serialisable: an optional `action` is a Redux action ({ label, type, payload })
 * dispatched when the user clicks the toast button (e.g. Undo).
 */
const toastSlice = createSlice({
  name: 'toasts',
  initialState: [],
  reducers: {
    toastShown: {
      reducer(state, action) {
        state.push(action.payload);
        if (state.length > 4) state.shift();
      },
      prepare({ title, description = '', variant = 'default', action = null, duration = 4500 }) {
        return { payload: { id: nanoid(), title, description, variant, action, duration } };
      },
    },
    toastDismissed(state, action) {
      return state.filter((t) => t.id !== action.payload);
    },
  },
});

export const { toastShown, toastDismissed } = toastSlice.actions;
export default toastSlice.reducer;
