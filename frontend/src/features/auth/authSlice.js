import { createSlice } from '@reduxjs/toolkit';

const authSlice = createSlice({
  name: 'auth',
  initialState: { status: 'checking', user: null, notice: null, signedOutByUser: false },
  reducers: {
    signedIn(state, action) {
      state.status = 'authenticated';
      state.user = action.payload;
      state.notice = null;
      state.signedOutByUser = false;
    },
    sessionChecked(state, action) {
      state.status = action.payload ? 'authenticated' : 'unauthenticated';
      state.user = action.payload ?? null;
    },
    /** User-initiated sign-out (menu, sign out everywhere, account deletion). payload: optional notice. */
    signedOut(state, action) {
      state.status = 'unauthenticated';
      state.user = null;
      state.notice = action.payload ?? null;
      // An explicit sign-out lands on plain /login; only unexpected session loss keeps ?redirect=.
      state.signedOutByUser = true;
    },
    /** Dispatched by the login page once shown, so later deep links keep their ?redirect=. */
    signOutAcknowledged(state) {
      state.signedOutByUser = false;
    },
    profileUpdated(state, action) {
      if (state.user) Object.assign(state.user, action.payload);
    },
  },
});

export const { signedIn, signedOut, sessionChecked, signOutAcknowledged, profileUpdated } = authSlice.actions;
export default authSlice.reducer;

export const selectAuth = (state) => state.auth;
export const selectUser = (state) => state.auth.user;
export const selectIsAdmin = (state) => state.auth.user?.role === 'super_admin';
export const selectIsSuperAdmin = selectIsAdmin;
