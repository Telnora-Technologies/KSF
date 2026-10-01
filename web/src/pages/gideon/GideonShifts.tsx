import React, { useEffect, useState } from 'react';
import { CalendarClock, Plus, Loader2, Clock } from 'lucide-react';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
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

// Shift scheduler scoped to the Gideon's own operation roster - view + create
// shifts for the people assigned to this operation, rather than the full org
// personnel list admin/Schedules.tsx offers.
const GideonShifts: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [operation, setOperation] = useState<ApiOperation | null>(null);
  const [roster, setRoster] = useState<ApiSpecialRoleAssignment[]>([]);
  const [shiftsByUser, setShiftsByUser] = useState<Record<number, ApiShift[]>>({});

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [newShift, setNewShift] = useState({ start_time: '', end_time: '', assigned_personnel_id: '', special_duty_tag: '' });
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

  const handleCreateShift = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError(null);
    try {
      await shiftsApi.createShift({
        start_time: new Date(newShift.start_time).toISOString(),
        end_time: new Date(newShift.end_time).toISOString(),
        assigned_personnel_id: Number(newShift.assigned_personnel_id),
        special_duty_tag: newShift.special_duty_tag,
      });
      setIsModalOpen(false);
      setNewShift({ start_time: '', end_time: '', assigned_personnel_id: '', special_duty_tag: '' });
      load();
    } catch (err: any) {
      setError(err.message || 'Failed to create shift.');
    } finally {
      setIsSubmitting(false);
    }
  };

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
        <Button className="bg-gray-900 hover:bg-gray-800 text-white" disabled={roster.length === 0} onClick={() => setIsModalOpen(true)}>
          <Plus className="w-4 h-4 mr-2" /> New Shift
        </Button>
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

      {isModalOpen && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg p-6 w-full max-w-md mx-auto">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-bold text-gray-900">New Shift</h3>
              <button onClick={() => setIsModalOpen(false)} className="text-gray-500">&times;</button>
            </div>
            <form onSubmit={handleCreateShift} className="space-y-4">
              <Input type="datetime-local" label="Start Time" value={newShift.start_time} onChange={(e) => setNewShift({ ...newShift, start_time: e.target.value })} required />
              <Input type="datetime-local" label="End Time" value={newShift.end_time} onChange={(e) => setNewShift({ ...newShift, end_time: e.target.value })} required />
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Personnel</label>
                <select className="w-full border border-gray-300 rounded-md p-2" value={newShift.assigned_personnel_id} onChange={(e) => setNewShift({ ...newShift, assigned_personnel_id: e.target.value })} required>
                  <option value="">Select Roster Member</option>
                  {roster.map((r) => <option key={r.id} value={r.user_id}>{rosterName(r)}</option>)}
                </select>
              </div>
              <Input label="Special Tag" value={newShift.special_duty_tag} onChange={(e) => setNewShift({ ...newShift, special_duty_tag: e.target.value })} />
              <Button type="submit" disabled={isSubmitting} className="w-full bg-gray-900 hover:bg-gray-800 text-white">
                {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin mx-auto" /> : 'Create Shift'}
              </Button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default GideonShifts;
