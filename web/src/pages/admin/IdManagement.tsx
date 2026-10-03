import React, { useState, useEffect, useMemo } from 'react';
import {
  BadgeCheck,
  Loader2,
  History,
  XCircle,
  X,
} from 'lucide-react';
import {
  workforceApi,
  ApiOrganization,
  ApiWorkforceIdSlot,
  ApiWorkforceIdAssignment,
} from '../../services/api';

// Mirrors frontend/src/features/admin/screens/IdManagementScreen.tsx (phone
// app) - same real organization -> ID-slot -> history/revoke flow, same
// fixed-contrast badge colors (identical in light/dark by design, same
// convention as the phone version and the shared StatusBadge pattern).
const STATUS_COLORS: Record<string, { text: string; bg: string }> = {
  ACTIVE: { text: 'text-emerald-800', bg: 'bg-emerald-100' },
  AVAILABLE: { text: 'text-blue-800', bg: 'bg-blue-100' },
  REVOKED: { text: 'text-red-800', bg: 'bg-red-100' },
};

const IdManagement: React.FC = () => {
  const [organizations, setOrganizations] = useState<ApiOrganization[]>([]);
  const [loadingOrgs, setLoadingOrgs] = useState(true);
  const [activeOrgId, setActiveOrgId] = useState<number | null>(null);

  const [slots, setSlots] = useState<ApiWorkforceIdSlot[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [slotsError, setSlotsError] = useState<string | null>(null);

  const [historySlot, setHistorySlot] = useState<ApiWorkforceIdSlot | null>(null);
  const [history, setHistory] = useState<ApiWorkforceIdAssignment[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const [revokeTarget, setRevokeTarget] = useState<ApiWorkforceIdSlot | null>(null);
  const [reason, setReason] = useState('');
  const [revoking, setRevoking] = useState(false);
  const [revokeError, setRevokeError] = useState<string | null>(null);

  useEffect(() => {
    const fetchOrgs = async () => {
      setLoadingOrgs(true);
      try {
        const res = await workforceApi.getOrganizations();
        if (res.success) {
          setOrganizations(res.data);
          if (res.data.length > 0) setActiveOrgId(res.data[0].id);
        }
      } catch (err) {
        console.error(err);
      } finally {
        setLoadingOrgs(false);
      }
    };
    fetchOrgs();
  }, []);

  useEffect(() => {
    if (!activeOrgId) return;
    const fetchSlots = async () => {
      setLoadingSlots(true);
      setSlotsError(null);
      try {
        const res = await workforceApi.getIdSlots(activeOrgId);
        if (res.success) {
          setSlots(res.data);
        } else {
          throw new Error('Failed to load IDs');
        }
      } catch (err) {
        console.error(err);
        setSlotsError('Failed to load IDs. Please try again shortly.');
      } finally {
        setLoadingSlots(false);
      }
    };
    fetchSlots();
  }, [activeOrgId]);

  const activeOrg = useMemo(() => organizations.find(o => o.id === activeOrgId), [organizations, activeOrgId]);

  const openHistory = async (slot: ApiWorkforceIdSlot) => {
    setHistorySlot(slot);
    setLoadingHistory(true);
    try {
      const res = await workforceApi.getIdSlotHistory(slot.id);
      if (res.success) setHistory(res.data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingHistory(false);
    }
  };

  const handleRevoke = async () => {
    if (!revokeTarget?.current_holder_id || !reason.trim()) {
      setRevokeError('Please enter a reason for revoking this ID.');
      return;
    }
    setRevoking(true);
    setRevokeError(null);
    try {
      await workforceApi.revokeWorkforceId(revokeTarget.current_holder_id, reason.trim());
      setRevokeTarget(null);
      setReason('');
      // Refresh the slot list to reflect the new REVOKED status.
      if (activeOrgId) {
        const res = await workforceApi.getIdSlots(activeOrgId);
        if (res.success) setSlots(res.data);
      }
    } catch (err: any) {
      console.error(err);
      setRevokeError(err.message || 'Failed to revoke ID.');
    } finally {
      setRevoking(false);
    }
  };

  return (
    <div className="p-6 space-y-6 bg-gray-50 min-h-full">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 flex items-center">
          <BadgeCheck className="w-6 h-6 mr-3 text-blue-600" />
          ID Management
        </h1>
      </div>

      {/* Org tabs */}
      <div className="flex flex-wrap gap-2">
        {loadingOrgs ? (
          <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
        ) : organizations.map(org => (
          <button
            key={org.id}
            onClick={() => setActiveOrgId(org.id)}
            className={`px-4 py-2 rounded-lg text-sm font-bold transition-colors ${
              activeOrgId === org.id ? 'bg-indigo-600 text-white' : 'bg-white border border-gray-200 text-gray-700 hover:bg-gray-50'
            }`}
          >
            {org.code}
          </button>
        ))}
      </div>

      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6">
        <h2 className="text-base font-bold text-gray-900 mb-1">ID Slots - {activeOrg?.name || 'No organization selected'}</h2>
        <p className="text-xs text-gray-500 mb-4">
          Each ID's status moves through AVAILABLE &rarr; ACTIVE &rarr; REVOKED &rarr; AVAILABLE. Revoked IDs
          automatically become reassignable 72 hours after revocation - the lowest eligible ID is always
          reused before a new one is created.
        </p>

        {loadingSlots ? (
          <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin text-blue-600" /></div>
        ) : slotsError ? (
          <p className="text-center text-red-600 text-sm py-6">{slotsError}</p>
        ) : slots.length === 0 ? (
          <p className="text-center text-gray-500 text-sm py-6">No IDs have been assigned in this organization yet.</p>
        ) : (
          <div className="divide-y divide-gray-100">
            {slots.map(slot => {
              const badge = STATUS_COLORS[slot.status] || STATUS_COLORS.AVAILABLE;
              return (
                <div key={slot.id} className="flex items-center gap-3 py-3">
                  <div className="flex-1">
                    <div className="font-semibold text-gray-900 text-sm">{slot.label}</div>
                    <div className="text-xs text-gray-500">
                      {slot.status === 'ACTIVE' && slot.current_holder_id ? `Held by ${slot.holder_name || `workforce #${slot.current_holder_id}`}` : null}
                      {slot.status === 'REVOKED' && slot.available_at ? `Eligible for reuse ${new Date(slot.available_at).toLocaleString()}` : null}
                      {slot.status === 'AVAILABLE' ? 'Ready to assign' : null}
                    </div>
                  </div>
                  <span className={`text-xs font-extrabold px-2.5 py-1 rounded-lg ${badge.bg} ${badge.text}`}>{slot.status}</span>
                  <button onClick={() => openHistory(slot)} title={`View history for ${slot.label}`} className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-full">
                    <History className="w-5 h-5" />
                  </button>
                  {slot.status === 'ACTIVE' && (
                    <button onClick={() => setRevokeTarget(slot)} title={`Revoke ${slot.label}`} className="p-1.5 text-red-600 hover:bg-red-50 rounded-full">
                      <XCircle className="w-5 h-5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Revoke modal */}
      {revokeTarget && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4" onClick={() => { setRevokeTarget(null); setReason(''); setRevokeError(null); }}>
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md p-6 max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-gray-900 mb-1">Revoke {revokeTarget.label}</h3>
            <p className="text-xs text-gray-500 mb-3">This starts a 72-hour cooling-off period before the ID can be reassigned.</p>
            {revokeError && <p className="text-xs text-red-600 mb-2">{revokeError}</p>}
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Reason for revocation"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
            />
            <div className="flex gap-3 mt-4">
              <button
                onClick={() => { setRevokeTarget(null); setReason(''); setRevokeError(null); }}
                className="flex-1 py-2.5 rounded-lg border border-gray-300 text-gray-700 font-semibold hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                onClick={handleRevoke}
                disabled={revoking}
                className="flex-1 py-2.5 rounded-lg bg-red-600 text-white font-bold hover:bg-red-700 disabled:opacity-50"
              >
                {revoking ? 'Revoking...' : 'Revoke'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* History modal */}
      {historySlot && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4" onClick={() => setHistorySlot(null)}>
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md max-h-[80vh] flex flex-col overflow-hidden" onClick={e => e.stopPropagation()}>
            <div className="px-5 py-4 border-b border-gray-200 flex items-center justify-between">
              <h3 className="font-bold text-gray-900">ID History</h3>
              <button onClick={() => setHistorySlot(null)} className="p-1 text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5">
              {loadingHistory ? (
                <div className="flex justify-center py-6"><Loader2 className="w-6 h-6 animate-spin text-blue-600" /></div>
              ) : history.length === 0 ? (
                <p className="text-sm text-gray-500 text-center py-6">No assignments yet.</p>
              ) : (
                <div className="space-y-3">
                  {history.map(h => (
                    <div key={h.id} className="border-b border-gray-100 pb-3">
                      <div className="font-semibold text-sm text-gray-900">{h.person_name || `Person #${h.workforce_id}`}</div>
                      <div className="text-xs text-gray-500">Assigned {new Date(h.assigned_at).toLocaleString()}</div>
                      {h.revoked_at ? (
                        <div className="text-xs text-gray-500">Revoked {new Date(h.revoked_at).toLocaleString()} - {h.revocation_reason}</div>
                      ) : (
                        <div className="text-xs font-bold text-emerald-700">Current holder</div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="p-4 border-t border-gray-200">
              <button onClick={() => setHistorySlot(null)} className="w-full py-2.5 rounded-lg border border-gray-300 text-gray-900 font-bold hover:bg-gray-50">Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default IdManagement;
