import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Bell, CheckCheck, Info } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useToast } from '../../components/ToastContext';
import { ApiError } from '../../services/apiClient';
import { queryKeys } from '../../utils/queryKeys';
import { fetchNotifications, markNotificationsRead } from './notificationService';

export function NotificationBell() {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  const notifQuery = useQuery({
    queryKey: queryKeys.notifications,
    queryFn: () => fetchNotifications(25),
    refetchInterval: 15_000,
  });

  const markReadMutation = useMutation({
    mutationFn: (ids: string[]) => markNotificationsRead(ids),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.notifications });
    },
    onError: (err) => {
      pushToast({
        tone: 'error',
        title: 'Failed to update alerts',
        message: err instanceof ApiError ? err.message : 'Please try again.',
      });
    },
  });

  useEffect(() => {
    if (!open) return;
    function handleOutside(e: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const notifications = notifQuery.data?.notifications ?? [];
  const unreadCount = notifQuery.data?.unreadCount ?? 0;

  return (
    <div className="notif-wrapper" ref={wrapperRef}>
      <button
        type="button"
        className="refresh-button notif-trigger"
        aria-label={`Notifications (${unreadCount} unread)`}
        aria-haspopup="true"
        aria-controls="notif-popover-panel"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
      >
        <Bell size={15} aria-hidden="true" />
        <span>Alerts</span>
        {unreadCount > 0 && <span className="notif-badge">{unreadCount > 99 ? '99+' : unreadCount}</span>}
      </button>

      {open && (
        <div
          id="notif-popover-panel"
          className="notif-popover card"
          role="region"
          aria-label="Notifications"
        >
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

          {notifQuery.isLoading ? (
            <div className="stack-sm" aria-busy="true">
              <div className="skeleton skeleton-row" />
              <div className="skeleton skeleton-row" />
            </div>
          ) : notifQuery.isError ? (
            <p className="status-banner status-error" role="alert">
              Unable to load notifications right now.
            </p>
          ) : notifications.length === 0 ? (
            <p className="muted-text" style={{ padding: '0.5rem 0' }}>
              You&apos;re all caught up — no alerts yet.
            </p>
          ) : (
            <ul className="notif-list">
              {notifications.map((n) => (
                <li
                  key={n.notificationId}
                  className={`notif-item ${n.isRead ? 'notif-read' : 'notif-unread'} ${n.severity === 'WARN' ? 'notif-warn' : ''}`}
                >
                  <div className="notif-item-head">
                    <span className="notif-title-group">
                      {n.severity === 'WARN' ? (
                        <AlertTriangle size={13} className="text-danger" aria-hidden="true" />
                      ) : (
                        <Info size={13} className="text-teal" aria-hidden="true" />
                      )}
                      <strong>{n.title}</strong>
                    </span>
                    <span className="notif-time">
                      {new Date(n.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <p className="notif-item-msg">{n.message}</p>
                  {!n.isRead && (
                    <button
                      type="button"
                      className="notif-mark-btn"
                      disabled={markReadMutation.isPending}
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
