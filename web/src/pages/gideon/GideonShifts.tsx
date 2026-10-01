import React, { useEffect, useState } from 'react';
import { CalendarClock, Loader2, Clock } from 'lucide-react';
import Button from '../../components/ui/Button';
import {
  operationsApi,
  specialRolesApi,
  shiftsApi,
  ApiOperation,
  ApiSpecialRoleAssignment,
  ApiShift,
} from '../../services/api';

const rosterName = (r: ApiSpecialRoleAssignment) =>
  r.user ? `${r.user.firstname ?? ''} ${r.user.lastname ?? ''}`.trim() || r.user.user_name || `User #${r.user_id}` : `User #${r.user_id}`;

const shiftStatusBadge = (shift: ApiShift) => {
  const status = shift.status || 'Upcoming';
  const styles: Record<string, string> = {
    Upcoming: 'bg-gray-100 text-gray-700',
    Active: 'bg-green-100 text-green-800',
    Completed: 'bg-blue-100 text-blue-800',
    Cancelled: 'bg-red-100 text-red-800',
    MissedCheckIn: 'bg-red-100 text-red-800',
  };
  return <span className={`px-2 py-0.5 rounded text-xs font-medium ${styles[status] || 'bg-gray-100 text-gray-700'}`}>{status === 'MissedCheckIn' ? 'Missed Check-In' : status}</span>;
};

// Shift scheduler scoped to the Gideon's own operation roster - VIEW-ONLY.
// Gideon used to also create/reassign shifts here, but the backend
// (pkg/shifts/usecase/shifts_usecase.go validateAssigneeInScope) and the
// phone app (frontend/src/features/gideon/screens/ShiftSchedulerScreen.tsx)
// both deliberately removed that: shifts aren't linked to an operation, so
// there's no way to scope a Gideon's shift-creation authority to just their
// own operation's roster, and Gideon simply doesn't manage shifts anymore.
const GideonShifts: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [operation, setOperation] = useState<ApiOperation | null>(null);
  const [roster, setRoster] = useState<ApiSpecialRoleAssignment[]>([]);
  const [shiftsByUser, setShiftsByUser] = useState<Record<number, ApiShift[]>>({});
  const [actionLoadingId, setActionLoadingId] = useState<number | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const opsRes = await operationsApi.getGideonOperations();
      const ops = opsRes.success ? opsRes.data : [];
      const activeOp = ops.find((o) => o.status === 'active') || ops[0] || null;
      setOperation(activeOp);

      if (activeOp) {
        const rosterRes = await specialRolesApi.getAssignments(activeOp.id);
        const members = rosterRes.success ? rosterRes.data : [];
        setRoster(members);

        const shiftLists = await Promise.all(
          members.map((m) => shiftsApi.getShiftsByUser(m.user_id).catch(() => ({ success: false, data: [] as ApiShift[] })))
        );
        const map: Record<number, ApiShift[]> = {};
        members.forEach((m, idx) => {
          const res = shiftLists[idx];
          map[m.user_id] = res.success && Array.isArray(res.data) ? res.data : [];
        });
        setShiftsByUser(map);
      } else {
        setRoster([]);
        setShiftsByUser({});
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load shifts.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const handleStartShift = async (shiftId: number) => {
    setActionLoadingId(shiftId);
    try {
      await shiftsApi.startShift(shiftId);
      await load();
    } catch (err: any) {
      alert(`Failed to start shift: ${err.message}`);
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleEndShift = async (shiftId: number) => {
    setActionLoadingId(shiftId);
    try {
      await shiftsApi.endShift(shiftId);
      await load();
    } catch (err: any) {
      alert(`Failed to end shift: ${err.message}`);
    } finally {
      setActionLoadingId(null);
    }
  };

  if (loading) {
    return <div className="p-6 flex items-center justify-center h-full"><Loader2 className="w-8 h-8 animate-spin text-gray-500" /></div>;
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center"><CalendarClock className="w-5 h-5 text-gray-900" /></div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Shift Scheduler</h1>
            <p className="text-sm text-gray-600">{operation ? operation.name : 'No operation currently assigned'}</p>
          </div>
        </div>
      </div>

      {error && <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg p-4">{error}</div>}

      {!operation ? (
        <div className="bg-yellow-50 border border-yellow-200 text-yellow-800 text-sm rounded-lg p-4">
          You are not currently commanding an active operation.
        </div>
      ) : roster.length === 0 ? (
        <p className="text-sm text-gray-500 py-12 text-center">No one is rostered to this operation yet.</p>
      ) : (
        <div className="bg-white rounded-lg border border-gray-200 shadow-sm divide-y divide-gray-200">
          {roster.map((r) => {
            const shifts = shiftsByUser[r.user_id] || [];
            return (
              <div key={r.id} className="p-4">
                <div className="flex items-center justify-between mb-2">
                  <div className="text-sm font-semibold text-gray-900">
                    {rosterName(r)}
                    {r.is_lead && <span className="ml-2 text-xs bg-red-100 text-red-700 px-1.5 py-0.5 rounded">Lead</span>}
                  </div>
                  <div className="text-xs text-gray-500 capitalize">{r.role.replace(/_/g, ' ')}</div>
                </div>
                {shifts.length === 0 ? (
                  <p className="text-xs text-gray-400 italic">No shifts scheduled.</p>
                ) : (
                  <div className="space-y-1">
                    {shifts.map((shift) => {
                      const status = shift.status || 'Upcoming';
                      const isBusy = actionLoadingId === shift.id;
                      return (
                        <div key={shift.id} className="flex items-center justify-between text-xs bg-gray-50 rounded-lg px-3 py-2">
                          <div className="flex items-center gap-3">
                            <span className="text-gray-700">{new Date(shift.start_time).toLocaleDateString()}</span>
                            <span className="text-gray-500">
                              {new Date(shift.start_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              {' - '}
                              {new Date(shift.end_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                            {shift.special_duty_tag && <span className="bg-blue-100 text-blue-800 px-2 py-0.5 rounded">{shift.special_duty_tag}</span>}
                            {shiftStatusBadge(shift)}
                            {shift.is_late_check_in && <span title="Late check-in"><Clock className="w-3 h-3 text-amber-500" /></span>}
                          </div>
                          <div>
                            {status === 'Upcoming' && (
                              <Button size="sm" className="bg-green-600 hover:bg-green-700 text-white" disabled={isBusy} onClick={() => handleStartShift(shift.id)}>
                                {isBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Start'}
                              </Button>
                            )}
                            {status === 'Active' && (
                              <Button size="sm" className="bg-red-600 hover:bg-red-700 text-white" disabled={isBusy} onClick={() => handleEndShift(shift.id)}>
                                {isBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : 'End'}
                              </Button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default GideonShifts;
