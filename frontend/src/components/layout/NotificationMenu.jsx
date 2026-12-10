import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { AlarmClock, Bell, BellOff, CalendarClock, CheckCheck, FolderKanban, GraduationCap, PartyPopper, ShieldCheck, Trash2, TriangleAlert } from 'lucide-react';
import { Button, EmptyState } from '@/components/ui';
import {
  allNotificationsRead,
  notificationDeleted,
  notificationLink,
  notificationReadSet,
  readNotificationsCleared,
  selectNotifications,
  selectUnreadCount,
} from '@/features/notifications/notificationsSlice';
import { formatRelativeTime } from '@/lib/dates';
import { cn } from '@/lib/cn';

const TYPE_ICONS = {
  task_due_soon: { icon: CalendarClock, className: 'bg-primary-soft text-primary-text' },
  task_overdue: { icon: TriangleAlert, className: 'bg-destructive-soft text-destructive-text' },
  task_reminder: { icon: AlarmClock, className: 'bg-warning-soft text-warning-text' },
  project_due_soon: { icon: FolderKanban, className: 'bg-primary-soft text-primary-text' },
  account_security: { icon: ShieldCheck, className: 'bg-success-soft text-success-text' },
  study_session: { icon: GraduationCap, className: 'bg-primary-soft text-primary-text' },
  study_overdue: { icon: TriangleAlert, className: 'bg-warning-soft text-warning-text' },
  exam_soon: { icon: CalendarClock, className: 'bg-destructive-soft text-destructive-text' },
  study_plan_completed: { icon: PartyPopper, className: 'bg-success-soft text-success-text' },
  system: { icon: Bell, className: 'bg-muted text-muted-foreground' },
};

/** Notification centre: bell with unread badge and a panel (FR-NOTIF-07…09). Mock data in Phase 02. */
export function NotificationMenu() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const notifications = useSelector(selectNotifications);
  const unread = useSelector(selectUnreadCount);
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const buttonRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (e) => {
      if (!rootRef.current?.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const openItem = (n) => {
    dispatch(notificationReadSet({ id: n.id, isRead: true }));
    const link = notificationLink(n);
    setOpen(false);
    if (link) navigate(link);
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="notification-panel"
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
        className="relative inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      >
        <Bell className="size-[18px]" />
        {unread > 0 && (
          <span className="absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-white tabular ring-2 ring-background">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div
          id="notification-panel"
          role="region"
          aria-label="Notifications"
          className="fixed inset-x-3 top-16 z-50 animate-scale-in overflow-hidden rounded-xl border border-border bg-popover shadow-lg sm:absolute sm:inset-x-auto sm:top-full sm:right-0 sm:mt-2 sm:w-96"
        >
          <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
            <h2 className="text-section-title">Notifications</h2>
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="sm" onClick={() => dispatch(allNotificationsRead())} disabled={unread === 0}>
                <CheckCheck /> Mark all read
              </Button>
            </div>
          </div>
          {notifications.length === 0 ? (
            <EmptyState compact icon={BellOff} title="You're all caught up" description="New reminders and deadline alerts will appear here." />
          ) : (
            <ul className="scrollbar-thin max-h-[60dvh] divide-y divide-border overflow-y-auto">
              {notifications.map((n) => {
                const meta = TYPE_ICONS[n.type] ?? TYPE_ICONS.system;
                return (
                  <li key={n.id} className={cn('group relative flex gap-3 px-4 py-3 hover:bg-muted/60', !n.isRead && 'bg-primary-soft/40')}>
                    <span className={cn('mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg', meta.className)}>
                      <meta.icon className="size-4" aria-hidden="true" />
                    </span>
                    <button type="button" onClick={() => openItem(n)} className="min-w-0 flex-1 text-left">
                      <span className="flex items-center gap-2 text-sm font-medium text-foreground">
                        {n.title}
                        {!n.isRead && <span className="size-1.5 rounded-full bg-primary" aria-label="Unread" />}
                      </span>
                      <span className="mt-0.5 block text-small text-muted-foreground">{n.message}</span>
                      <span className="mt-1 block text-xs text-muted-foreground">{formatRelativeTime(n.createdAt)}</span>
                    </button>
                    <div className="flex shrink-0 flex-col gap-1">
                      <button
                        type="button"
                        onClick={() => dispatch(notificationReadSet({ id: n.id, isRead: !n.isRead }))}
                        className="rounded-md px-1.5 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
                      >
                        {n.isRead ? 'Unread' : 'Read'}
                      </button>
                      <button
                        type="button"
                        onClick={() => dispatch(notificationDeleted(n.id))}
                        aria-label={`Delete notification: ${n.title}`}
                        className="flex justify-center rounded-md px-1.5 py-1 text-muted-foreground hover:bg-accent hover:text-destructive-text"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {notifications.some((n) => n.isRead) && (
            <div className="border-t border-border px-4 py-2.5">
              <Button variant="ghost" size="sm" onClick={() => dispatch(readNotificationsCleared())}>
                <Trash2 /> Clear read notifications
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
