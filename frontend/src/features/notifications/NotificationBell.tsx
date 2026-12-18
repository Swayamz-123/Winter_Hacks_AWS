import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck } from 'lucide-react';
import { useState } from 'react';
import { queryKeys } from '../../utils/queryKeys';
import {
  fetchNotifications,
  markNotificationsRead,
} from './notificationService';

export function NotificationBell() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);

  const notifQuery = useQuery({
    queryKey: queryKeys.notifications,
    queryFn: () => fetchNotifications(25),
    refetchInterval: 12_000,
  });

  const markReadMutation = useMutation({
    mutationFn: (ids: string[]) => markNotificationsRead(ids),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.notifications });
    },
  });

  const notifications = notifQuery.data?.notifications ?? [];
  const unreadCount = notifQuery.data?.unreadCount ?? 0;

  return (
    <div className="notif-wrapper">
      <button
        type="button"
        className="refresh-button notif-trigger"
        aria-label={`Notifications (${unreadCount} unread)`}
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
      >
        <Bell size={15} aria-hidden="true" />
        <span>Alerts</span>
        {unreadCount > 0 && <span className="notif-badge">{unreadCount}</span>}
      </button>

      {open && (
        <div className="notif-popover card" role="region" aria-label="Notifications">
          <div className="card-header">
            <strong>Notifications ({unreadCount} unread)</strong>
            {unreadCount > 0 && (
              <button
                type="button"
                className="refresh-button"
                disabled={markReadMutation.isPending}
                onClick={() =>
                  markReadMutation.mutate(
                    notifications.filter((n) => !n.isRead).map((n) => n.notificationId),
                  )
                }
              >
                <CheckCheck size={13} aria-hidden="true" />
                <span>Mark all read</span>
              </button>
            )}
          </div>

          {notifications.length === 0 ? (
            <p className="muted-text">No notifications yet.</p>
          ) : (
            <ul className="notif-list">
              {notifications.map((n) => (
                <li
                  key={n.notificationId}
                  className={`notif-item ${n.isRead ? 'notif-read' : 'notif-unread'} ${n.severity === 'WARN' ? 'notif-warn' : ''}`}
                >
                  <div className="notif-item-head">
                    <strong>{n.title}</strong>
                    <span className="muted-text">
                      {new Date(n.createdAt).toLocaleTimeString()}
                    </span>
                  </div>
                  <p className="notif-item-msg">{n.message}</p>
                  {!n.isRead && (
                    <button
                      type="button"
                      className="notif-mark-btn"
                      onClick={() => markReadMutation.mutate([n.notificationId])}
                    >
                      Mark read
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
