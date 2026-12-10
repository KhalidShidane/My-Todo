import { useCallback, useMemo } from 'react';
import { useDispatch } from 'react-redux';
import { useToast } from '@/hooks/useUtils';
import { errorMessage } from '@/services/apiClient';
import { tasksUpserted } from '@/features/tasks/tasksSlice';
import { plannerApi } from './studyPlannerApi';
import { bundleReceived, planStatusChanged, sessionPatched } from './studyPlannerSlice';

/**
 * Plan mutations with consistent feedback. Session status changes are optimistic: the UI updates
 * immediately and rolls back if the server rejects the change. Tasks created or updated by the
 * planner are merged into the My Tasks store without triggering another API call.
 */
export function usePlanActions(planId) {
  const dispatch = useDispatch();
  const toast = useToast();

  const run = useCallback(async (operation, { success, failure = 'Could not save changes' } = {}) => {
    try {
      const result = await operation();
      if (result?.plan?.id) dispatch(bundleReceived(result));
      if (success) toast({ title: typeof success === 'function' ? success(result) : success, variant: 'success' });
      return result ?? true;
    } catch (error) {
      toast({ title: failure, description: errorMessage(error), variant: 'destructive' });
      return null;
    }
  }, [dispatch, toast]);

  return useMemo(() => {
    const applySession = (result) => {
      dispatch(sessionPatched({ planId, session: result.session }));
      if (result.task) dispatch(tasksUpserted([result.task]));
      return result;
    };
    return {
      run,
      async setSessionStatus(session, status, actualMinutes) {
        const optimistic = { id: session.id, status, completedAt: status === 'completed' ? new Date().toISOString() : null };
        dispatch(sessionPatched({ planId, session: optimistic }));
        try {
          const result = await plannerApi.setSessionStatus(planId, session.id, { status, ...(actualMinutes !== undefined ? { actualMinutes } : {}) });
          applySession(result);
          dispatch(planStatusChanged({ planId, status: result.planStatus }));
          if (result.planStatus === 'completed' && status === 'completed') toast({ title: 'Study plan completed', description: 'Every session is done. Great work!', variant: 'success' });
          return result;
        } catch (error) {
          dispatch(sessionPatched({ planId, session: { id: session.id, status: session.status, completedAt: session.completedAt } }));
          toast({ title: 'Could not update the session', description: errorMessage(error), variant: 'destructive' });
          return null;
        }
      },
      async updateSession(sessionId, body, success = 'Session saved') {
        return run(async () => applySession(await plannerApi.updateSession(planId, sessionId, body)), { success, failure: 'Could not save the session' });
      },
      async rescheduleSession(sessionId, date) {
        return run(async () => applySession(await plannerApi.rescheduleSession(planId, sessionId, date)), { success: 'Session rescheduled', failure: 'Could not reschedule the session' });
      },
      async addSessionTask(sessionId) {
        return run(async () => {
          const result = await plannerApi.addSessionTask(planId, sessionId);
          dispatch(sessionPatched({ planId, session: result.session }));
          if (result.task) dispatch(tasksUpserted([result.task]));
          return result;
        }, { success: (r) => (r.created ? 'Added to My Tasks' : 'Already in My Tasks'), failure: 'Could not add to My Tasks' });
      },
      async addAllTasks() {
        return run(async () => {
          const result = await plannerApi.addTasks(planId);
          if (result.tasks.length) dispatch(tasksUpserted(result.tasks));
          for (const link of result.links) dispatch(sessionPatched({ planId, session: { id: link.sessionId, taskId: link.taskId } }));
          return result;
        }, {
          success: (r) => (r.createdCount ? `Added ${r.createdCount} session${r.createdCount === 1 ? '' : 's'} to My Tasks` : 'All remaining sessions are already in My Tasks'),
          failure: 'Could not add sessions to My Tasks',
        });
      },
    };
  }, [dispatch, planId, run, toast]);
}
