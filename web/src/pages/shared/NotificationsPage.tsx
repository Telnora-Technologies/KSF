import React, { useCallback, useEffect, useState } from 'react';
import { Bell, BellOff, AlertCircle, MessageCircle, UserPlus, Settings, CheckCheck, X, AlertTriangle } from 'lucide-react';
import { notificationsApi, ApiNotification } from '../../services/api';
import { useAuth } from '../../hooks/useAuth';
import NotificationDetail from '../../components/notifications/NotificationDetail';
import { cn } from '../../utils/cn';

// Full Notifications page - twin of the phone's NotificationScreen. Each person
// has their OWN copy of every notification, so reading, clearing or restoring one
// only changes their own list. Layout: New (everything unread; emergencies and
// critical reports first, pinned until read), then what has been read grouped by
// day, and a Cleared tab (hidden, never deleted; Restore brings it back). Only a
// READ notification can be cleared. Admin can remove a test or mistaken broadcast
// for everyone.
const iconFor = (type: string, urgent: boolean) => {
  if (urgent) return { Icon: AlertTriangle, color: '#EF4444' };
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

const KIND_LABEL: Record<string, string> = {
  new_report: 'Report',
  new_assignment: 'Assignment',
  shift_reminder: 'Shift',
  operational_update: 'Update',
  message: 'Message',
  broadcast: 'Broadcast',
};

const isUrgent = (n: ApiNotification) => /emergency|critical|\bsos\b/i.test(n.title);

const relativeTime = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const mins = Math.floor((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24 && d.toDateString() === new Date().toDateString()) return `${hours} h ago`;
  return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
};

const newestFirst = (a: ApiNotification, b: ApiNotification) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime();

const dayTitle = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Unknown date';
  if (d.toDateString() === new Date().toDateString()) return 'Today';
  if (d.toDateString() === new Date(Date.now() - 86400000).toDateString()) return 'Yesterday';
  return d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
};

const groupByDay = (items: ApiNotification[]) => {
  const groups: { title: string; data: ApiNotification[] }[] = [];
  items.forEach((n) => {
    const key = dayTitle(n.created_at);
    const g = groups.find((x) => x.title === key);
    if (g) g.data.push(n); else groups.push({ title: key, data: [n] });
  });
  return groups;
};

type Tab = 'all' | 'unread' | 'alerts' | 'cleared';
const POLL_MS = 30000;

const NotificationsPage: React.FC = () => {
  const { user } = useAuth();
  const isAdmin = user?.selectedRole === 'admin';
  const [notifications, setNotifications] = useState<ApiNotification[]>([]);
  const [cleared, setCleared] = useState<ApiNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [tab, setTab] = useState<Tab>('all');
  const [busy, setBusy] = useState(false);
  const [opened, setOpened] = useState<ApiNotification | null>(null);

  const fetchNotifications = useCallback(async () => {
    try {
      const [res, clearedRes] = await Promise.all([notificationsApi.getNotifications(), notificationsApi.getNotifications(false, true)]);
      if (res.success) {
        setNotifications(res.data || []);
        setError(false);
      }
      if (clearedRes.success) setCleared(clearedRes.data || []);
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
    setBusy(true);
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    try {
      await notificationsApi.markAllNotificationsRead();
    } catch {
      fetchNotifications();
    } finally {
      setBusy(false);
    }
  };

  const handleClear = async (id: number) => {
    try {
      await notificationsApi.dismissNotification(id);
    } catch (e: any) {
      alert(e?.message || 'Could not clear this notification.');
    }
    fetchNotifications();
  };

  const handleRestore = async (id: number) => {
    try {
      await notificationsApi.restoreNotification(id);
    } catch (e: any) {
      alert(e?.message || 'Could not restore this notification.');
    }
    fetchNotifications();
  };

  const handleClearRead = async () => {
    if (!window.confirm('Clear read notifications? They move to your Cleared list, where you can restore them. Unread ones stay.')) return;
    setBusy(true);
    try {
      await notificationsApi.clearReadNotifications();
    } catch (e: any) {
      alert(e?.message || 'Could not clear read notifications.');
    }
    setBusy(false);
    fetchNotifications();
  };

  const handleRemoveForEveryone = async (n: ApiNotification) => {
    if (!isAdmin || n.type !== 'broadcast' || !n.reference_id) return;
    if (!window.confirm(`Remove "${n.title}" for EVERYONE? It disappears from every person's notifications and the broadcast history. Use this for test or mistaken messages.`)) return;
    try {
      await notificationsApi.removeBroadcastForEveryone(n.reference_id);
    } catch (e: any) {
      alert(e?.message || 'Could not remove this message.');
    }
    fetchNotifications();
  };

  const all = [...notifications].sort(newestFirst);
  const unread = all.filter((n) => !n.is_read);
  // Emergencies and critical reports first, then the rest, each newest first.
  const newItems = [...unread.filter(isUrgent), ...unread.filter((n) => !isUrgent(n))];
  const earlier = all.filter((n) => n.is_read);
  const urgentAll = all.filter(isUrgent);
  const clearedItems = [...cleared].sort(newestFirst);

  const card = (n: ApiNotification, opts: { clearable?: boolean; cleared?: boolean } = {}) => {
    const urgent = isUrgent(n);
    const icon = iconFor(n.type, urgent);
    const Icon = icon.Icon;
    return (
      <div
        key={n.id}
        role="button"
        tabIndex={0}
        onClick={() => { setOpened(n); if (!n.is_read) handleMarkRead(n.id); }}
        onKeyDown={(e) => { if (e.key === 'Enter') { setOpened(n); if (!n.is_read) handleMarkRead(n.id); } }}
        aria-label={`Notification: ${n.title}${!n.is_read ? ', unread' : ''}`}
        className={cn(
          'w-full text-left flex items-start rounded-xl p-3 mb-2 border cursor-pointer',
          !n.is_read ? 'bg-indigo-50/60 border-indigo-200' : 'bg-white border-gray-200',
          urgent && !n.is_read && 'border-l-4 border-l-red-500',
        )}
      >
        <span className="w-9 h-9 rounded-full flex items-center justify-center mr-3 flex-shrink-0" style={{ backgroundColor: `${icon.color}22` }}>
          <Icon className="w-5 h-5" style={{ color: icon.color }} />
        </span>
        <span className="flex-1 min-w-0">
          <span className="flex items-center gap-1.5">
            {!n.is_read && <span className={cn('w-2 h-2 rounded-full flex-shrink-0', urgent ? 'bg-red-500' : 'bg-indigo-600')} />}
            <span className="text-[15px] font-bold text-gray-900 line-clamp-2">{n.title}</span>
          </span>
          {n.body && <span className="block text-sm text-gray-500 mt-0.5 leading-5 line-clamp-2">{n.body}</span>}
          <span className="block text-[10px] font-extrabold uppercase tracking-wide text-gray-500 mt-1.5">
            {urgent ? 'Emergency · ' : ''}{KIND_LABEL[n.type] || ''}
            {isAdmin && n.type === 'broadcast' && n.reference_id ? (
              <button
                onClick={(e) => { e.stopPropagation(); handleRemoveForEveryone(n); }}
                className="ml-3 normal-case tracking-normal font-bold text-red-600 hover:underline"
              >
                Remove for everyone
              </button>
            ) : null}
          </span>
        </span>
        <span className="flex flex-col items-end gap-1.5 ml-2 min-w-[56px]">
          <span className="text-[11px] text-gray-500">{relativeTime(n.created_at)}</span>
          {opts.clearable && n.is_read && (
            <button onClick={(e) => { e.stopPropagation(); handleClear(n.id); }} aria-label="Clear this notification" className="p-0.5 text-gray-400 hover:text-gray-700">
              <X className="w-4 h-4" />
            </button>
          )}
          {opts.cleared && (
            <button onClick={(e) => { e.stopPropagation(); handleRestore(n.id); }} className="text-xs font-bold text-indigo-600 hover:underline">Restore</button>
          )}
        </span>
      </div>
    );
  };

  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: 'all', label: 'All' },
    { id: 'unread', label: 'Unread', count: unread.length },
    { id: 'alerts', label: 'Alerts', count: urgentAll.filter((n) => !n.is_read).length },
    { id: 'cleared', label: 'Cleared' },
  ];

  const empty = (text: string) => (
    <div className="py-14 text-center">
      <BellOff className="w-12 h-12 text-gray-400 mx-auto mb-3" />
      <p className="text-base font-semibold text-gray-500">{text}</p>
    </div>
  );

  return (
    <div className="p-4 sm:p-6 max-w-3xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <Bell className="w-6 h-6" />
            Notifications
          </h1>
          {unread.length > 0 && <p className="text-sm text-gray-500 mt-1">{unread.length} unread</p>}
        </div>
        <div className="flex items-center gap-4 text-sm font-bold text-indigo-600">
          <button onClick={handleMarkAllRead} disabled={busy || unread.length === 0} data-tour="notifications.mark_all_read" className="flex items-center gap-1.5 disabled:opacity-40">
            <CheckCheck className="w-4 h-4" /> Mark all read
          </button>
          <button onClick={handleClearRead} disabled={busy || earlier.length === 0} data-tour="notifications.clear_read" className="disabled:opacity-40">Clear read</button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 mb-5">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={cn('px-3 py-1.5 rounded-full border text-xs font-bold', tab === t.id ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-gray-300 text-gray-800')}
          >
            {t.label}{t.count ? ` · ${t.count}` : ''}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="py-14 text-center text-sm text-gray-500">Loading notifications...</div>
      ) : error ? (
        <div className="py-14 text-center text-sm text-gray-500">
          Failed to load notifications.
          <button onClick={() => fetchNotifications()} className="block mx-auto mt-2 text-indigo-600 hover:underline">Retry</button>
        </div>
      ) : (
        <>
          {tab === 'all' && (
            <>
              {newItems.length > 0 && (
                <div className="mb-6">
                  <h2 className="text-xs font-extrabold uppercase tracking-[0.8px] text-gray-500 mb-3">New · {newItems.length}</h2>
                  {newItems.map((n) => card(n))}
                </div>
              )}
              {groupByDay(earlier).map((g) => (
                <div key={g.title} className="mb-6">
                  <h2 className="text-xs font-extrabold uppercase tracking-[0.8px] text-gray-500 mb-3">{g.title}</h2>
                  {g.data.map((n) => card(n, { clearable: true }))}
                </div>
              ))}
              {all.length === 0 && empty('No notifications.')}
            </>
          )}
          {tab === 'unread' && (newItems.length === 0 ? empty("You're all caught up.") : newItems.map((n) => card(n)))}
          {tab === 'alerts' && (urgentAll.length === 0 ? empty('No emergency alerts.') : urgentAll.map((n) => card(n, { clearable: true })))}
          {tab === 'cleared' && (
            clearedItems.length === 0 ? empty('Nothing cleared.') : (
              <>
                <p className="text-xs text-gray-500 mb-3">Cleared notifications are hidden, not deleted. Click Restore to bring one back.</p>
                {clearedItems.map((n) => card(n, { cleared: true }))}
              </>
            )
          )}
        </>
      )}
      {opened && <NotificationDetail notification={opened} onClose={() => setOpened(null)} />}
    </div>
  );
};

export default NotificationsPage;
