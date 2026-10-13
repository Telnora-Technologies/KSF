import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowUpRight, X } from 'lucide-react';
import { ApiNotification } from '../../services/api';
import { NOTIFICATION_TYPE_LABELS, notificationOpenPath } from '../../utils/notificationNavigation';

// The full notification: the whole title and message (the lists cut them short), the
// time, and an Open button to the screen it is about when this role has one. It is a
// bottom sheet on a phone and a centred card on a larger screen, and scrolls inside
// itself, so a long message never pushes the page around.
interface NotificationDetailProps {
  notification: ApiNotification;
  onClose: () => void;
}

const NotificationDetail: React.FC<NotificationDetailProps> = ({ notification, onClose }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const openPath = notificationOpenPath(notification.reference_type || (notification.type === 'morning_summary' ? 'morning_summary' : undefined), location.pathname, notification.reference_id);
  const kind = NOTIFICATION_TYPE_LABELS[notification.type] || '';
  const when = new Date(notification.created_at);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleOpen = () => {
    if (!openPath) return;
    onClose();
    navigate(openPath);
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-black/50"
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={notification.title}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[85vh] overflow-y-auto bg-white rounded-t-2xl sm:rounded-2xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 text-[11px] font-extrabold uppercase tracking-wide text-gray-500">
            {kind}
            {kind && !Number.isNaN(when.getTime()) ? ' · ' : ''}
            {Number.isNaN(when.getTime()) ? '' : when.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="shrink-0 -m-2 p-2 rounded-full text-gray-500 hover:bg-gray-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <h2 className="mt-2 text-lg font-bold text-gray-900 break-words">{notification.title}</h2>
        {notification.body && (
          <p className="mt-2 text-sm leading-6 text-gray-700 whitespace-pre-wrap break-words">{notification.body}</p>
        )}
        <div className="mt-5 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <button
            onClick={onClose}
            className="min-h-[44px] px-4 rounded-lg border border-gray-300 text-sm font-semibold text-gray-700 hover:bg-gray-50"
          >
            Close
          </button>
          {openPath && (
            <button
              onClick={handleOpen}
              className="min-h-[44px] px-4 rounded-lg bg-indigo-600 text-sm font-semibold text-white hover:bg-indigo-700 flex items-center justify-center gap-1.5"
            >
              Open <ArrowUpRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};

export default NotificationDetail;
