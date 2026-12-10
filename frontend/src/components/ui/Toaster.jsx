import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { CheckCircle2, Info, TriangleAlert, X, XCircle } from 'lucide-react';
import { toastDismissed } from '@/state/toastSlice';
import { cn } from '@/lib/cn';

const ICONS = { default: Info, success: CheckCircle2, error: XCircle, warning: TriangleAlert };
const ICON_COLORS = { default: 'text-primary-text', success: 'text-success-text', error: 'text-destructive-text', warning: 'text-warning-text' };

function Toast({ toast }) {
  const dispatch = useDispatch();
  const Icon = ICONS[toast.variant] ?? Info;

  useEffect(() => {
    const timer = setTimeout(() => dispatch(toastDismissed(toast.id)), toast.duration);
    return () => clearTimeout(timer);
  }, [dispatch, toast.id, toast.duration]);

  return (
    <li className="pointer-events-auto flex w-full animate-slide-up items-start gap-3 rounded-xl border border-border bg-popover p-3.5 shadow-lg sm:w-96">
      <Icon className={cn('mt-0.5 size-[18px] shrink-0', ICON_COLORS[toast.variant])} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-foreground">{toast.title}</p>
        {toast.description && <p className="mt-0.5 text-small text-muted-foreground">{toast.description}</p>}
      </div>
      {toast.action && (
        <button
          type="button"
          onClick={() => {
            dispatch({ type: toast.action.type, payload: toast.action.payload });
            dispatch(toastDismissed(toast.id));
          }}
          className="shrink-0 rounded-md px-2 py-1 text-sm font-medium text-primary-text hover:bg-accent"
        >
          {toast.action.label}
        </button>
      )}
      <button
        type="button"
        onClick={() => dispatch(toastDismissed(toast.id))}
        className="-mr-1 shrink-0 rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
        aria-label="Dismiss notification"
      >
        <X className="size-4" />
      </button>
    </li>
  );
}

/** Live region rendering queued toasts (aria-live polite). */
export function Toaster() {
  const toasts = useSelector((s) => s.toasts);
  return (
    <div aria-live="polite" aria-relevant="additions" className="pointer-events-none fixed inset-x-0 bottom-0 z-[60] p-4 sm:right-0 sm:left-auto">
      <ol className="flex flex-col items-center gap-2 sm:items-end max-sm:pb-16">
        {toasts.map((t) => (
          <Toast key={t.id} toast={t} />
        ))}
      </ol>
    </div>
  );
}
