import React, { useCallback, useEffect, useState } from 'react';
import { Bell, BellOff, AlertCircle, MessageCircle, UserPlus, Settings, CheckCheck, Filter } from 'lucide-react';
import { notificationsApi, ApiNotification } from '../../services/api';
import { cn } from '../../utils/cn';

// Full Notifications page - the web equivalent of the phone app's
// NotificationScreen (frontend/src/features/shared/notifications/NotificationScreen.tsx).
// NotificationBell.tsx already covers the dropdown preview using the same
// pkg/notifications REST endpoints (GET /notifications, PATCH .../read,
// PATCH /read-all) - this page reuses the same notificationsApi calls for
// a full, filterable, paginated-by-scroll list.
// Same grouping and icons as the phone: Today / Yesterday / weekday, and a
// coloured circle per kind (update = info blue, alert = red, message = green).
const iconFor = (type: string) => {
  switch (type) {
    case 'shift_reminder': return { Icon: AlertCircle, color: '#EF4444' };
    case 'message':
    case 'broadcast': return { Icon: MessageCircle, color: '#10B981' };
    case 'new_report':
    case 'new_assignment':
    case 'operational_update': return { Icon: UserPlus, color: '#3B82F6' };
    default: return { Icon: Settings, color: '#6B7280' };
  }
};

const groupByDay = (items: ApiNotification[]) => {
  const groups: { title: string; data: ApiNotification[] }[] = [];
  const today = new Date();
  const yesterday = new Date(Date.now() - 86400000);
  const sorted = [...items].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  sorted.forEach((n) => {
    const d = new Date(n.created_at);
    let key = 'Unknown date';
    if (!Number.isNaN(d.getTime())) {
      key = d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
      if (d.toDateString() === today.toDateString()) key = 'Today';
      if (d.toDateString() === yesterday.toDateString()) key = 'Yesterday';
    }
    const g = groups.find((x) => x.title === key);
    if (g) g.data.push(n); else groups.push({ title: key, data: [n] });
  });
  return groups;
};
const POLL_MS = 30000;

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

      {loading ? (
        <div className="py-14 text-center text-sm text-gray-500">Loading notifications...</div>
      ) : error ? (
        <div className="py-14 text-center text-sm text-gray-500">
          Failed to load notifications.
          <button onClick={() => fetchNotifications()} className="block mx-auto mt-2 text-indigo-600 hover:underline">
            Retry
          </button>
        </div>
      ) : visible.length === 0 ? (
        <div className="py-14 text-center">
          <BellOff className="w-12 h-12 text-gray-400 mx-auto mb-3" />
          <p className="text-base font-semibold text-gray-500">
            {filter === 'unread' ? 'No unread notifications.' : 'No new notifications.'}
          </p>
        </div>
      ) : (
        groupByDay(visible).map((group) => (
          <div key={group.title} className="mb-6">
            <h2 className="text-xs font-bold uppercase tracking-[0.8px] text-gray-500 mb-3">{group.title}</h2>
            {group.data.map((n) => {
              const icon = iconFor(n.type);
              const Icon = icon.Icon;
              return (
                <button
                  key={n.id}
                  onClick={() => { if (!n.is_read) handleMarkRead(n.id); }}
                  aria-label={`Notification: ${n.title}${!n.is_read ? ', unread' : ''}`}
                  className={cn(
                    'w-full text-left flex items-center bg-white rounded-xl p-4 mb-2.5 border',
                    !n.is_read ? 'border-2 border-indigo-600' : 'border-gray-200'
                  )}
                >
                  <span className="w-12 h-12 rounded-full flex items-center justify-center mr-4 flex-shrink-0" style={{ backgroundColor: icon.color }}>
                    <Icon className="w-6 h-6 text-white" />
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-[15px] font-bold text-gray-900">{n.title}</span>
                    {n.body && <span className="block text-sm text-gray-500 mt-1 leading-5">{n.body}</span>}
                  </span>
                  <span className="text-xs text-gray-500 self-start ml-2">
                    {new Date(n.created_at).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </button>
              );
            })}
          </div>
        ))
      )}    </div>
  );
};

export default NotificationsPage;
