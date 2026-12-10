import { useCallback, useMemo } from 'react';
import { useDispatch, useStore } from 'react-redux';
import { taskCompleted, taskDeleted, taskReopened, taskRestored } from './tasksSlice';
import { taskDialogOpened } from '@/state/uiSlice';
import { toastShown } from '@/state/toastSlice';

/** Shared task actions with consistent feedback (optimistic + Undo toasts — FR-TASK-05). */
export function useTaskActions() {
  const dispatch = useDispatch();
  const store = useStore();

  const toggleComplete = useCallback(
    (task) => {
      if (task.status === 'completed') {
        dispatch(taskReopened(task.id));
        dispatch(toastShown({ title: 'Task reopened', description: task.title }));
      } else {
        dispatch(taskCompleted(task.id));
        dispatch(
          toastShown({
            title: 'Task completed',
            description: task.title,
            variant: 'success',
            action: { label: 'Undo', type: taskReopened.type, payload: task.id },
            duration: 5000,
          }),
        );
      }
    },
    [dispatch],
  );

  const remove = useCallback(
    (taskId) => {
      const task = store.getState().tasks.find((t) => t.id === taskId);
      if (!task) return;
      dispatch(taskDeleted(taskId));
      dispatch(toastShown({ title: 'Task deleted', description: task.title, action: { label: 'Undo', type: taskRestored.type, payload: task } }));
    },
    [dispatch, store],
  );

  const edit = useCallback((taskId) => dispatch(taskDialogOpened({ taskId })), [dispatch]);
  const create = useCallback((defaults) => dispatch(taskDialogOpened({ defaults })), [dispatch]);

  return useMemo(() => ({ toggleComplete, remove, edit, create }), [toggleComplete, remove, edit, create]);
}
