import { useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Bell, CheckCheck, Trash2 } from 'lucide-react';
import { Badge, Button, Card, EmptyState, SegmentedControl } from '@/components/ui';
import { PageHeader } from '@/components/common/PageHeader';
import { formatRelativeTime } from '@/lib/dates';
import { allNotificationsCleared, allNotificationsRead, notificationDeleted, notificationReadSet } from './notificationsSlice';

export function NotificationsPage() {
  const dispatch = useDispatch();
  const notifications = useSelector((state) => state.notifications);
  const [filter, setFilter] = useState('all');
  const items = useMemo(() => notifications.filter((n) => filter === 'all' || (filter === 'unread' ? !n.isRead : n.isRead)), [notifications, filter]);
  const unread = notifications.filter((n) => !n.isRead).length;
  return <>
    <PageHeader title="Notifications" description="Task reminders and deadline updates for your workspace." actions={<div className="flex gap-2"><Button variant="outline" disabled={!unread} onClick={() => dispatch(allNotificationsRead())}><CheckCheck /> Mark all read</Button><Button variant="ghost" disabled={!notifications.length} onClick={() => dispatch(allNotificationsCleared())}><Trash2 /> Clear all</Button></div>} />
    <div className="mb-4"><SegmentedControl label="Notification filter" value={filter} onChange={setFilter} options={[{ value: 'all', label: `All (${notifications.length})` }, { value: 'unread', label: `Unread (${unread})` }, { value: 'read', label: 'Read' }]} /></div>
    <Card className="overflow-hidden">
      {!items.length ? <EmptyState icon={Bell} title="No notifications" description={filter === 'unread' ? 'You have read everything.' : 'New reminders and updates will appear here.'} /> : <ul className="divide-y divide-border">{items.map((n) => <li key={n.id} className="flex flex-wrap items-center gap-3 px-4 py-4 sm:px-5">
        <span className="size-2 shrink-0 rounded-full" aria-label={n.isRead ? 'Read' : 'Unread'} style={{ backgroundColor: n.isRead ? 'var(--border)' : 'var(--primary)' }} />
        <div className="min-w-0 flex-1"><p className="font-medium text-foreground">{n.title}</p><p className="mt-0.5 text-sm text-muted-foreground">{n.message}</p><time className="mt-1 block text-xs text-muted-foreground">{formatRelativeTime(n.createdAt)}</time></div>
        <Badge variant={n.isRead ? 'neutral' : 'primary'}>{n.type.replaceAll('_', ' ')}</Badge>
        <div className="flex gap-1"><Button variant="ghost" size="sm" onClick={() => dispatch(notificationReadSet({ id: n.id, isRead: !n.isRead }))}>{n.isRead ? 'Mark unread' : 'Mark read'}</Button><Button variant="ghost" size="icon-sm" aria-label={`Delete ${n.title}`} onClick={() => dispatch(notificationDeleted(n.id))}><Trash2 /></Button></div>
      </li>)}</ul>}
    </Card>
  </>;
}
