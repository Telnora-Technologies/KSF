import React, { useState, useEffect, useCallback } from 'react';
import { Clock } from 'lucide-react';
import { incidentApi, ApiIncident } from '../../services/api';

const severityColor = (severity?: string) => {
  switch (severity?.toLowerCase()) {
    case 'critical': return 'bg-red-500';
    case 'moderate': return 'bg-amber-500';
    case 'minor': return 'bg-green-500';
    default: return 'bg-gray-400';
  }
};

const formatDate = (dateString?: string) => {
  if (!dateString) return '';
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
};

interface RoleEscalationQueueProps {
  role: string;
  title?: string;
}

// Mirrors frontend/src/features/shared/components/RoleEscalationQueueSection.tsx -
// incidents Gideon has reassigned to this role; anyone holding the role can
// accept one, first to accept claims it.
const RoleEscalationQueue: React.FC<RoleEscalationQueueProps> = ({ role, title = 'Escalation Queue' }) => {
  const [queue, setQueue] = useState<ApiIncident[]>([]);
  const [loading, setLoading] = useState(true);
  const [acceptingId, setAcceptingId] = useState<number | null>(null);

  const fetchQueue = useCallback(async () => {
    setLoading(true);
    try {
      const res = await incidentApi.getRoleEscalationQueue(role);
      setQueue(res.success && Array.isArray(res.data) ? res.data : []);
    } catch {
      setQueue([]);
    } finally {
      setLoading(false);
    }
  }, [role]);

  useEffect(() => {
    fetchQueue();
  }, [fetchQueue]);

  const handleAccept = async (incidentId: number) => {
    setAcceptingId(incidentId);
    try {
      await incidentApi.acceptIncident(incidentId);
      await fetchQueue();
    } catch (err: any) {
      alert(err.message || 'Failed to accept incident.');
    } finally {
      setAcceptingId(null);
    }
  };

  return (
    <div className="bg-white rounded-lg border border-gray-200 shadow-sm p-6">
      <h3 className="text-lg font-semibold text-gray-900 mb-4">{title}</h3>
      {loading ? (
        <div className="flex justify-center py-4"><div className="animate-spin rounded-full h-5 w-5 border-b-2 border-blue-500" /></div>
      ) : queue.length === 0 ? (
        <p className="text-sm text-gray-500 text-center py-4">No incidents waiting in your queue</p>
      ) : (
        <div className="space-y-2">
          {queue.map(inc => (
            <div key={inc.id} className="flex items-center gap-3 p-3 bg-gray-50 rounded-lg border border-gray-200">
              <div className={`w-1 self-stretch rounded-full ${severityColor(inc.severity)}`} />
              <div className="flex-1 min-w-0">
                <div className="text-sm font-semibold text-gray-900 truncate">{inc.type}</div>
                <div className="text-xs text-gray-600 truncate">{inc.description}</div>
                <div className="flex items-center gap-1 text-xs text-gray-400 mt-1">
                  <Clock className="w-3 h-3" /> {formatDate(inc.created_at)}
                </div>
              </div>
              <button
                onClick={() => handleAccept(inc.id)}
                disabled={acceptingId === inc.id}
                className="px-3.5 py-2 rounded-lg bg-gray-900 text-white text-xs font-bold tracking-wide hover:bg-gray-800 disabled:opacity-50 flex-shrink-0"
              >
                {acceptingId === inc.id ? '...' : 'ACCEPT'}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default RoleEscalationQueue;
