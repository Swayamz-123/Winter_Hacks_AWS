import { apiFetch } from '../../services/apiClient';

export interface NotificationItem {
  notificationId: string;
  title: string;
  message: string;
  category: string;
  severity: 'INFO' | 'WARN';
  entityType?: string;
  entityId?: string;
  isRead: boolean;
  createdAt: string;
}

export function fetchNotifications(
  limit = 25,
): Promise<{ notifications: NotificationItem[]; unreadCount: number }> {
  return apiFetch<{ notifications: NotificationItem[]; unreadCount: number }>(
    `/operations/notifications?limit=${limit}`,
  );
}

export function markNotificationsRead(
  notificationIds: string[],
): Promise<{ marked: number }> {
  return apiFetch<{ marked: number }>('/operations/notifications/read', {
    method: 'POST',
    body: JSON.stringify({ notificationIds }),
  });
}
