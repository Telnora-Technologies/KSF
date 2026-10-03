import React, { useState, useEffect, useCallback } from 'react';
import { Clock, Loader2 } from 'lucide-react';
import { incidentApi, ApiIncident } from '../../services/api';
import { Section } from '../../components/dashboard/DashboardParts';

const severityHex = (severity?: string) => {
  switch (severity?.toLowerCase()) {
    case 'critical': return '#EF4444';
    case 'moderate': return '#F59E0B';
    case 'minor': return '#10B981';
    default: return '#6B7280';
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
      alert('Incident claimed and added to your assignments.');
      await fetchQueue();
    } catch (err: any) {
      alert(err.message || 'Failed to accept incident.');
    } finally {
      setAcceptingId(null);
    }
  };

  return (
    <Section title={title}>
      {loading ? (
        <div className="flex justify-center py-3"><Loader2 className="w-5 h-5 animate-spin text-indigo-600" /></div>
      ) : queue.length === 0 ? (
        <p className="text-[13px] text-gray-500 text-center py-3">No incidents waiting in your queue</p>
      ) : (
        <div className="space-y-2">
          {queue.map((inc) => (
            <div key={inc.id} className="flex items-center bg-white rounded-xl border border-gray-200 p-3">
              <span className="w-1 self-stretch min-h-[36px] rounded-sm mr-2.5" style={{ backgroundColor: severityHex(inc.severity) }} />
              <div className="flex-1 min-w-0">
                <div className="text-sm font-bold text-gray-900 truncate">{inc.type}</div>
                <div className="text-xs text-gray-500 truncate mt-0.5">{inc.description}</div>
                <div className="flex items-center gap-1 text-[11px] text-gray-500 mt-1"><Clock className="w-3 h-3" /> {formatDate(inc.created_at)}</div>
              </div>
              <button onClick={() => handleAccept(inc.id)} disabled={acceptingId === inc.id} aria-label={`Accept incident: ${inc.type}`}
                className="ml-2 px-3.5 py-2 rounded-[10px] bg-indigo-600 text-white text-xs font-extrabold tracking-wide hover:bg-indigo-700 disabled:opacity-50 flex-shrink-0">
                {acceptingId === inc.id ? '...' : 'ACCEPT'}
              </button>
            </div>
          ))}
        </div>
      )}
    </Section>
  );
};

export default RoleEscalationQueue;