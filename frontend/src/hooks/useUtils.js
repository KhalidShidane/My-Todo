import { useCallback, useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';
import { toastShown } from '@/state/toastSlice';
import { APP_NAME } from '@/lib/constants';

/** Sets document.title as "<title> · Taskly". */
export function useDocumentTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} · ${APP_NAME}` : APP_NAME;
  }, [title]);
}

/** Returns toast(options) — see state/toastSlice.js. */
export function useToast() {
  const dispatch = useDispatch();
  return useCallback((options) => dispatch(toastShown(options)), [dispatch]);
}

export function useDebouncedValue(value, delay = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);
  return debounced;
}

const isTypingTarget = (el) =>
  el instanceof HTMLElement && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));

/**
 * Global single-key shortcuts, ignored while typing or when a dialog is open.
 * @param {Record<string, (e: KeyboardEvent) => void>} map e.g. { n: openQuickAdd, '/': focusSearch }
 */
export function useHotkeys(map) {
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target)) return;
      if (document.querySelector('dialog[open]')) return;
      const handler = map[e.key.toLowerCase()] ?? map[e.key];
      if (handler) {
        e.preventDefault();
        handler(e);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [map]);
}
