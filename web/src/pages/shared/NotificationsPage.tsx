import React, { useCallback, useEffect, useState } from 'react';
import { Bell, Check, CheckCheck, Filter } from 'lucide-react';
import { notificationsApi, ApiNotification } from '../../services/api';
import { cn } from '../../utils/cn';

// Full Notifications page - the web equivalent of the phone app's
// NotificationScreen (frontend/src/features/shared/notifications/NotificationScreen.tsx).
// NotificationBell.tsx already covers the dropdown preview using the same
// pkg/notifications REST endpoints (GET /notifications, PATCH .../read,
// PATCH /read-all) - this page reuses the same notificationsApi calls for
// a full, filterable, paginated-by-scroll list.
const TYPE_LABELS: Record<string, string> = {
  new_report: 'Report',
  new_assignment: 'Assignment',
  shift_reminder: 'Shift',
  broadcast: 'Broadcast',
  operational_update: 'Operation',
  message: 'Message',
};

const POLL_MS = 30000;

function timeAgo(dateStr: string): string {
  const diffMs = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(dateStr).toLocaleDateString();
}

const NotificationsPage: React.FC = () => {
  const [notifications, setNotifications] = useState<ApiNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [markingAll, setMarkingAll] = useState(false);

  const fetchNotifications = useCallback(async () => {
    try {
      const res = await notificationsApi.getNotifications();
      if (res.success) {
        setNotifications(res.data || []);
        setError(false);
      }
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchNotifications();
    const interval = setInterval(fetchNotifications, POLL_MS);
    return () => clearInterval(interval);
  }, [fetchNotifications]);

  const handleMarkRead = async (id: number) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
    try {
      await notificationsApi.markNotificationRead(id);
    } catch {
      fetchNotifications();
    }
  };

  const handleMarkAllRead = async () => {
    setMarkingAll(true);
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    try {
      await notificationsApi.markAllNotificationsRead();
    } catch {
      fetchNotifications();
    } finally {
      setMarkingAll(false);
    }
  };

  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const visible = filter === 'unread' ? notifications.filter((n) => !n.is_read) : notifications;

  return (
    <div className="p-6 max-w-3xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <Bell className="w-6 h-6" />
            Notifications
          </h1>
          {unreadCount > 0 && (
            <p className="text-sm text-gray-500 mt-1">{unreadCount} unread</p>
          )}
        </div>
        {unreadCount > 0 && (
          <button
            onClick={handleMarkAllRead}
            disabled={markingAll}
            className="flex items-center gap-2 text-sm font-medium text-primary-600 hover:text-primary-700 disabled:opacity-50"
          >
            <CheckCheck className="w-4 h-4" />
            Mark all read
          </button>
        )}
      </div>

      <div className="flex items-center gap-2 mb-4">
        <Filter className="w-4 h-4 text-gray-400" />
        <div className="flex bg-gray-100 rounded-lg p-1">
          <button
            onClick={() => setFilter('all')}
            className={cn('px-3 py-1 rounded-md text-xs font-medium transition-colors', filter === 'all' ? 'bg-white shadow text-gray-900' : 'text-gray-500')}
          >
            All
          </button>
          <button
            onClick={() => setFilter('unread')}
            className={cn('px-3 py-1 rounded-md text-xs font-medium transition-colors', filter === 'unread' ? 'bg-white shadow text-gray-900' : 'text-gray-500')}
          >
            Unread
          </button>
        </div>
      </div>

      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="px-6 py-14 text-center text-sm text-gray-400">Loading notifications...</div>
        ) : error ? (
          <div className="px-6 py-14 text-center text-sm text-red-500">
            Unable to load notifications.
            <button onClick={() => fetchNotifications()} className="block mx-auto mt-2 text-primary-600 hover:underline">
              Retry
            </button>
          </div>
        ) : visible.length === 0 ? (
          <div className="px-6 py-14 text-center text-sm text-gray-400">
            {filter === 'unread' ? 'No unread notifications' : 'No notifications yet'}
          </div>
        ) : (
          visible.map((n) => (
            <div
              key={n.id}
              className={cn(
                'px-5 py-4 border-b border-gray-100 last:border-b-0 flex items-start gap-3 hover:bg-gray-50 transition-colors',
                !n.is_read && 'bg-blue-50/50'
              )}
            >
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] uppercase tracking-wide font-semibold text-gray-400">
                    {TYPE_LABELS[n.type] || n.type}
                  </span>
                  <span className="text-[10px] text-gray-400">{timeAgo(n.created_at)}</span>
                </div>
                <div className="text-sm font-semibold text-gray-900 mt-0.5">{n.title}</div>
                {n.body && <div className="text-sm text-gray-600 mt-1">{n.body}</div>}
              </div>
              {!n.is_read && (
                <button
                  onClick={() => handleMarkRead(n.id)}
                  className="shrink-0 p-2 rounded-full hover:bg-gray-200 text-gray-500"
                  title="Mark as read"
                >
                  <Check className="w-4 h-4" />
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};

export default NotificationsPage;
