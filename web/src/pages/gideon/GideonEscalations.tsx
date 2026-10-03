import React, { useState, useEffect, useCallback } from 'react';
import { AlertCircle, Clock, CheckCircle2, Lock, MapPin, User, Flag, X, Loader2 } from 'lucide-react';
import { incidentApi, ApiIncident } from '../../services/api';

const REASSIGN_ROLES: { role: string; label: string }[] = [
  { role: 'qrf', label: 'Quick Response (QRF)' },
  { role: 'access_control', label: 'Access Control' },
  { role: 'surveillance', label: 'Surveillance' },
  { role: 'crowd_control', label: 'Crowd Control' },
  { role: 'traffic', label: 'Traffic Unit' },
];

const FILTERS = ['All', 'Open', 'In Progress', 'Resolved'] as const;

const statusMeta: Record<string, { icon: typeof AlertCircle; color: string; bg: string }> = {
  Open: { icon: AlertCircle, color: 'text-red-600', bg: 'bg-red-50' },
  'In Progress': { icon: Clock, color: 'text-amber-600', bg: 'bg-amber-50' },
  Resolved: { icon: CheckCircle2, color: 'text-green-600', bg: 'bg-green-50' },
  Closed: { icon: Lock, color: 'text-blue-600', bg: 'bg-blue-50' },
};

const formatTimeAgo = (dateString?: string) => {
  if (!dateString) return 'N/A';
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return 'N/A';
  const minutes = Math.floor((Date.now() - date.getTime()) / 60000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
};

// Mirrors frontend/src/features/gideon/screens/EscalationScreen.tsx - the
// commander's own escalation queue: escalate any incident straight to
// Admin, or reassign it to one of the five field-response role queues.
const GideonEscalations: React.FC = () => {
  const [escalations, setEscalations] = useState<ApiIncident[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<typeof FILTERS[number]>('All');
  const [reassignTarget, setReassignTarget] = useState<ApiIncident | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await incidentApi.getIncidentEscalations();
      setEscalations(res.success && Array.isArray(res.data) ? res.data : []);
    } catch {
      setEscalations([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleEscalate = async (incident: ApiIncident) => {
    if (!window.confirm(`Are you sure you want to escalate "${incident.type}" to Admin for immediate review?`)) return;
    setBusyId(incident.id);
    try {
      await incidentApi.escalateIncidentToAdmin(incident.id);
      alert('Incident has been escalated to Admin.');
      await fetchData();
    } catch {
      alert('Failed to escalate incident. Please try again.');
    } finally {
      setBusyId(null);
    }
  };

  const handleReassign = async (role: string, label: string) => {
    if (!reassignTarget) return;
    setBusyId(reassignTarget.id);
    try {
      await incidentApi.reassignIncident(reassignTarget.id, role as any);
      alert(`Incident has been reassigned to ${label}.`);
      setReassignTarget(null);
      await fetchData();
    } catch (err: any) {
      alert(err.message || `Failed to reassign incident to ${label}. Please try again.`);
    } finally {
      setBusyId(null);
    }
  };

  const filtered = filter === 'All' ? escalations : escalations.filter(e => e.status === filter);

  const stats = {
    open: escalations.filter(e => e.status === 'Open').length,
    inProgress: escalations.filter(e => e.status === 'In Progress').length,
    // ApiIncident['status']'s TS union doesn't list 'Resolved' (a separate,
    // pre-existing inconsistency in that type - out of scope here), but the
    // phone's EscalationScreen.tsx counts this exact status string, so this
    // matches its real runtime behavior rather than the incomplete type.
    resolved: escalations.filter(e => (e.status as string) === 'Resolved').length,
    closed: escalations.filter(e => e.status === 'Closed').length,
  };

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Escalation Inbox</h1>
        <p className="text-sm text-gray-600 mt-1">Priority alerts &amp; requests</p>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-white rounded-lg border border-gray-200 p-4 shadow-sm text-center">
          <div className="text-2xl font-bold text-red-600">{stats.open}</div>
          <div className="text-xs text-gray-500">Open</div>
        </div>
        <div className="bg-white rounded-lg border border-gray-200 p-4 shadow-sm text-center">
          <div className="text-2xl font-bold text-amber-600">{stats.inProgress}</div>
          <div className="text-xs text-gray-500">In Progress</div>
        </div>
        <div className="bg-white rounded-lg border border-gray-200 p-4 shadow-sm text-center">
          <div className="text-2xl font-bold text-green-600">{stats.resolved}</div>
          <div className="text-xs text-gray-500">Resolved</div>
        </div>
        <div className="bg-white rounded-lg border border-gray-200 p-4 shadow-sm text-center">
          <div className="text-2xl font-bold text-indigo-600">{stats.closed}</div>
          <div className="text-xs text-gray-500">Closed</div>
        </div>
      </div>

      <div className="flex gap-2">
        {FILTERS.map(f => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border ${filter === f ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-600 border-gray-300'}`}
          >
            {f}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-gray-400" /></div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16 text-gray-500 bg-white rounded-lg border border-gray-200">
          No escalations available.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(esc => {
            const meta = statusMeta[esc.status] || statusMeta.Open;
            const Icon = meta.icon;
            return (
              <div key={esc.id} className="bg-white rounded-lg border border-gray-200 p-4 shadow-sm">
                <div className="flex items-start gap-3">
                  <div className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${meta.bg}`}>
                    <Icon className={`w-5 h-5 ${meta.color}`} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-gray-900">{esc.type}</span>
                      <span className="text-xs text-gray-400 whitespace-nowrap">{formatTimeAgo(esc.created_at)}</span>
                    </div>
                    <p className="text-sm text-gray-600 mt-1">{esc.description}</p>
                    <div className="flex items-center gap-2 mt-2">
                      <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${meta.bg} ${meta.color}`}>{esc.status.toUpperCase()}</span>
                      <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-600 capitalize">{(esc.report_type || 'system').replace(/_/g, ' ')}</span>
                    </div>
                    <div className="mt-2 space-y-1 text-xs text-gray-500">
                      <div className="flex items-center gap-1.5"><Flag className="w-3 h-3" /> Type: {esc.type || 'Unspecified'}</div>
                      <div className="flex items-center gap-1.5"><User className="w-3 h-3" /> Reported by: {esc.creator?.firstname ? `${esc.creator.firstname} ${esc.creator.lastname || ''}`.trim() : 'Unknown'}</div>
                      {esc.incident_location?.address && (
                        <div className="flex items-center gap-1.5"><MapPin className="w-3 h-3" /> {esc.incident_location.address}</div>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex gap-2 mt-3">
                  <button
                    onClick={() => handleEscalate(esc)}
                    disabled={busyId === esc.id}
                    className="flex-1 py-2 rounded-lg bg-gray-900 text-white text-sm font-semibold hover:bg-gray-800 disabled:opacity-50"
                  >
                    Escalate to Admin
                  </button>
                  <button
                    onClick={() => setReassignTarget(esc)}
                    disabled={busyId === esc.id}
                    className="flex-1 py-2 rounded-lg border border-gray-300 text-gray-700 text-sm font-semibold hover:bg-gray-50 disabled:opacity-50"
                  >
                    Reassign
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {reassignTarget && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4" onClick={() => setReassignTarget(null)}>
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm" onClick={e => e.stopPropagation()}>
            <div className="px-5 py-4 border-b border-gray-200 flex items-center justify-between">
              <h3 className="font-bold text-gray-900">Reassign Incident</h3>
              <button onClick={() => setReassignTarget(null)} className="p-1 text-gray-400 hover:text-gray-600"><X className="w-5 h-5" /></button>
            </div>
            <p className="px-5 pt-3 text-sm text-gray-500">Select the role that should work this incident:</p>
            <div className="p-2">
              {REASSIGN_ROLES.map(r => (
                <button
                  key={r.role}
                  onClick={() => handleReassign(r.role, r.label)}
                  disabled={busyId === reassignTarget.id}
                  className="w-full text-left px-4 py-3 rounded-lg hover:bg-gray-50 text-sm text-gray-900 disabled:opacity-50"
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default GideonEscalations;
