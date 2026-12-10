import { createSlice } from '@reduxjs/toolkit';
import { DEFAULT_SETTINGS } from '@/mock/user';

// Settings are loaded from the signed-in user's database record.

const settingsSlice = createSlice({
  name: 'settings',
  initialState: DEFAULT_SETTINGS,
  reducers: {
    themeChanged(state, action) {
      state.theme = action.payload;
    },
    settingsUpdated(state, action) {
      const { notifications, ...rest } = action.payload;
      Object.assign(state, rest);
      if (notifications) Object.assign(state.notifications, notifications);
    },
    settingsLoaded(state, action) {
      const { notifications, ...rest } = action.payload ?? {};
      const legacyAccent = { indigo: 'purple', violet: 'purple', emerald: 'cyan', rose: 'purple', amber: 'blue' };
      if (rest.accentColor) rest.accentColor = legacyAccent[rest.accentColor] ?? rest.accentColor;
      Object.assign(state, rest);
      if (notifications) Object.assign(state.notifications, notifications);
    },
    settingsReset() {
      return DEFAULT_SETTINGS;
    },
  },
});

export const { themeChanged, settingsUpdated, settingsLoaded, settingsReset } = settingsSlice.actions;
export default settingsSlice.reducer;

export const selectSettings = (state) => state.settings;
export const selectTheme = (state) => state.settings.theme;
