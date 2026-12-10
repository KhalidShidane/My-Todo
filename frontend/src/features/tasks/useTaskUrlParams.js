import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PRIORITIES, TASK_STATUSES } from '@/lib/constants';
import { toDateKey } from '@/lib/dates';

const csv = (value, allowed) => (value ? value.split(',').filter((v) => allowed.includes(v)) : []);

/**
 * Task list filters stored in the URL query string, so lists are shareable and survive reloads
 * (FR-SRCH-11). Keys follow the API: q, status, priority, projectId, due, sort.
 */
export function useTaskUrlParams({ defaultDate = false } = {}) {
  const [searchParams, setSearchParams] = useSearchParams();

  const params = useMemo(
    () => ({
      q: searchParams.get('q') ?? '',
      status: csv(searchParams.get('status'), TASK_STATUSES),
      priority: csv(searchParams.get('priority'), PRIORITIES),
      projectId: searchParams.get('projectId') ?? '',
      date: searchParams.get('date') ?? (defaultDate ? toDateKey(new Date()) : ''),
      due: searchParams.get('due') ?? '',
      sort: searchParams.get('sort') ?? '',
    }),
    [defaultDate, searchParams],
  );

  const setParam = useCallback(
    (key, value) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          const serialized = Array.isArray(value) ? value.join(',') : value;
          if (serialized) next.set(key, serialized);
          else next.delete(key);
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const clearAll = useCallback(() => setSearchParams({}, { replace: true }), [setSearchParams]);

  return { params, setParam, clearAll };
}
