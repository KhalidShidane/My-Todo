import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { errorMessage } from '@/services/apiClient';
import { plannerApi } from './studyPlannerApi';
import { recomputeBundle } from './planUtils';

const reject = (fn) => async (arg, { rejectWithValue }) => {
  try { return await fn(arg); } catch (error) { return rejectWithValue(errorMessage(error)); }
};

export const fetchAiStatus = createAsyncThunk('studyPlanner/aiStatus', reject(() => plannerApi.aiStatus()));
export const fetchPlans = createAsyncThunk('studyPlanner/list', reject(() => plannerApi.listAll()));
export const fetchStats = createAsyncThunk('studyPlanner/stats', reject(() => plannerApi.stats()));
export const fetchPlan = createAsyncThunk('studyPlanner/detail', reject((id) => plannerApi.get(id)));

const initialState = {
  aiStatus: null,
  list: { status: 'idle', items: [], error: null },
  stats: { status: 'idle', data: null, error: null },
  details: {},
  detailStatus: {},
};

const slice = createSlice({
  name: 'studyPlanner',
  initialState,
  reducers: {
    /** Full plan bundle returned by most mutations. */
    bundleReceived(state, action) {
      const bundle = action.payload;
      state.details[bundle.plan.id] = bundle;
      state.detailStatus[bundle.plan.id] = { status: 'ready', error: null };
    },
    /** Optimistic or server-confirmed change to a single session; progress is recomputed locally. */
    sessionPatched(state, action) {
      const { planId, session } = action.payload;
      const bundle = state.details[planId];
      if (!bundle) return;
      bundle.sessions = bundle.sessions.map((s) => (s.id === session.id ? { ...s, ...session } : s));
      state.details[planId] = recomputeBundle(bundle);
    },
    planStatusChanged(state, action) {
      const bundle = state.details[action.payload.planId];
      if (bundle && action.payload.status) bundle.plan.status = action.payload.status;
    },
    planRemoved(state, action) {
      delete state.details[action.payload];
      state.list.items = state.list.items.filter((p) => p.id !== action.payload);
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchAiStatus.fulfilled, (state, action) => { state.aiStatus = action.payload; })
      .addCase(fetchPlans.pending, (state) => { state.list.status = state.list.items.length ? 'refreshing' : 'loading'; state.list.error = null; })
      .addCase(fetchPlans.fulfilled, (state, action) => { state.list = { status: 'ready', items: action.payload, error: null }; })
      .addCase(fetchPlans.rejected, (state, action) => { state.list.status = 'error'; state.list.error = action.payload ?? 'Could not load study plans.'; })
      .addCase(fetchStats.pending, (state) => { if (!state.stats.data) state.stats.status = 'loading'; })
      .addCase(fetchStats.fulfilled, (state, action) => { state.stats = { status: 'ready', data: action.payload, error: null }; })
      .addCase(fetchStats.rejected, (state, action) => { state.stats.status = 'error'; state.stats.error = action.payload ?? 'Could not load statistics.'; })
      .addCase(fetchPlan.pending, (state, action) => { if (!state.details[action.meta.arg]) state.detailStatus[action.meta.arg] = { status: 'loading', error: null }; })
      .addCase(fetchPlan.fulfilled, (state, action) => { state.details[action.payload.plan.id] = action.payload; state.detailStatus[action.payload.plan.id] = { status: 'ready', error: null }; })
      .addCase(fetchPlan.rejected, (state, action) => { state.detailStatus[action.meta.arg] = { status: 'error', error: action.payload ?? 'Could not load this study plan.' }; })
      // Never keep one account's plans in memory after sign-out or an account switch.
      .addCase('auth/signedOut', () => initialState)
      .addCase('auth/signedIn', () => initialState);
  },
});

export const { bundleReceived, sessionPatched, planStatusChanged, planRemoved } = slice.actions;
export default slice.reducer;

export const selectPlanner = (state) => state.studyPlanner;
export const selectPlanBundle = (id) => (state) => state.studyPlanner.details[id] ?? null;
export const selectPlanStatus = (id) => (state) => state.studyPlanner.detailStatus[id] ?? { status: 'idle', error: null };
