import React, { useState, useEffect, useMemo } from 'react';
import { Loader2, Clock, MapPin, UserPlus, X, PlusCircle, Calendar, CheckCircle2, AlertTriangle, Flag } from 'lucide-react';
import {
  adminApi,
  shiftsApi,
  operationsApi,
  ApiUser,
  ApiShift,
  ApiOperation,
} from '../../services/api';

// Mirrors the phone's Shift Scheduler (ShiftSchedulerScreen.tsx) and its
// Create Shift screen (CreateShiftScreen.tsx): "Shift Scheduler / Force
// Deployment", On Duty / Upcoming / Staff Pool, Current / Upcoming /
// Availability tabs, "Schedule New Shift" on the Upcoming tab, shifts for
// several people at once (one shift each) with overlap warnings, a required
// Special Duty Tag and an optional operation link.
const PRIMARY = '#4F46E5';

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const nameOf = (u?: Partial<ApiUser> | null) => (u && (u.firstname || u.lastname) ? `${u.firstname || ''} ${u.lastname || ''}`.trim() : '');
const roleOf = (u: ApiUser) => (Array.isArray(u.roles) ? u.roles[0]?.role?.name : undefined);
const roleLabel = (u: ApiUser) => { const r = roleOf(u); return r ? r.replace('_', ' ').toUpperCase() : 'NO ROLE'; };
const isActiveUser = (u: ApiUser) => (u.status || 'active') === 'active';

// readOnly: Gideon can view the schedule but not create or reassign shifts (same rule as the phone).
const Schedules: React.FC<{ readOnly?: boolean }> = ({ readOnly = false }) => {
  const [loading, setLoading] = useState(true);
  const [users, setUsers] = useState<ApiUser[]>([]);
  const [allShifts, setAllShifts] = useState<ApiShift[]>([]);
  const [operations, setOperations] = useState<ApiOperation[]>([]);
  const [activeTab, setActiveTab] = useState<'current' | 'upcoming' | 'availability'>('current');

  // Reassign
  const [reassignShift, setReassignShift] = useState<ApiShift | null>(null);

  // Create Shift
  const [showCreate, setShowCreate] = useState(false);
  const [startAt, setStartAt] = useState('');
  const [endAt, setEndAt] = useState('');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [showPicker, setShowPicker] = useState(false);
  const [tag, setTag] = useState('');
  const [operationId, setOperationId] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);

  const fetchShifts = async () => {
    setLoading(true);
    try {
      const res = await shiftsApi.getAllShifts();
      if (res.success && Array.isArray(res.data)) setAllShifts(res.data);
    } catch (e) {
      console.error('Failed to fetch shifts', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    adminApi.getAllUsers().then((r) => { if (r.success && Array.isArray(r.data)) setUsers(r.data.filter(isActiveUser)); }).catch(() => undefined);
    operationsApi.getAllOperations().then((r) => { if (r.success && Array.isArray(r.data)) setOperations(r.data); }).catch(() => undefined);
    fetchShifts();
  }, []);

  const now = new Date();
  // "On Duty" is the server's real Active status (set only on check-in).
  const currentShifts = useMemo(() => allShifts.filter((s) => s.status === 'Active'), [allShifts]);
  const upcomingShifts = useMemo(
    () => allShifts.filter((s) => new Date(s.start_time) > now).sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allShifts]
  );

  const activeOperations = operations.filter((o) => (o.status || 'active').toLowerCase() === 'active');

  const start = startAt ? new Date(startAt) : null;
  const end = endAt ? new Date(endAt) : null;
  const conflicts = useMemo(() => {
    const set = new Set<number>();
    if (!start || !end) return set;
    allShifts.forEach((s) => {
      if (start < new Date(s.end_time) && end > new Date(s.start_time)) set.add(Number(s.assigned_personnel_id));
    });
    return set;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startAt, endAt, allShifts]);

  const resetCreate = () => {
    setStartAt(''); setEndAt(''); setSelectedIds([]); setTag(''); setOperationId(null); setShowPicker(false);
  };

  const handleCreate = async () => {
    if (!start || !end || selectedIds.length === 0 || !tag) {
      alert('Please fill all required fields.');
      return;
    }
    if (end <= start) {
      alert('End time must be after start time.');
      return;
    }
    setCreating(true);
    try {
      const res = await shiftsApi.batchCreateShifts({
        start_time: start.toISOString(),
        end_time: end.toISOString(),
        personnel_ids: selectedIds,
        special_duty_tag: tag,
        operation_id: operationId ?? undefined,
      });
      if (!res.success) throw new Error(res.message || 'Could not create shifts.');
      alert('Shifts created successfully.');
      setShowCreate(false);
      resetCreate();
      setActiveTab('upcoming');
      fetchShifts();
    } catch (e: any) {
      alert(e?.message || 'Could not create shifts.');
    } finally {
      setCreating(false);
    }
  };

  const performReassign = async (target: ApiUser) => {
    if (!reassignShift) return;
    if (!window.confirm(`Reassign this shift to ${nameOf(target)}?`)) return;
    try {
      await shiftsApi.assignShiftToPersonnel(reassignShift.id, { user_id: target.id });
      alert(`Shift reassigned to ${nameOf(target)}`);
      setReassignShift(null);
      fetchShifts();
    } catch (e: any) {
      alert(e?.message || 'Failed to reassign shift');
    }
  };

  const statBox = (n: number, label: string, color: string) => (
    <div className="rounded-xl text-white p-4 text-center shadow-sm" style={{ backgroundColor: color }}>
      <div className="text-3xl font-extrabold">{n}</div>
      <div className="text-sm font-bold mt-0.5">{label}</div>
    </div>
  );

  const avatar = (u: Partial<ApiUser>) => (
    u.photo
      ? <img src={u.photo} alt="" className="w-10 h-10 rounded-full object-cover mr-3 flex-shrink-0" />
      : <span className="w-10 h-10 rounded-full bg-gray-200 text-gray-600 font-bold flex items-center justify-center mr-3 flex-shrink-0">
          {(u.firstname?.[0] ?? '?').toUpperCase()}
        </span>
  );

  const shiftCard = (s: ApiShift) => {
    const person = nameOf(s.assigned_personnel) || 'Unassigned Node';
    const status = (s.status || 'Scheduled');
    const label = (status === 'MissedCheckIn' ? 'Missed Check-In' : status).toUpperCase();
    const place = s.duty_location || s.special_duty_tag;
    return (
      <div key={s.id} className="flex items-center bg-white p-4 rounded-xl mb-3 border border-gray-200">
        <div className="flex-1 min-w-0">
          <div className="text-[15px] font-bold text-gray-900">{person}</div>
          <div className="flex items-center gap-1 text-xs text-gray-500 mt-1"><Clock className="w-3 h-3" /> {timeOf(s.start_time)} - {timeOf(s.end_time)}</div>
          {place && <div className="flex items-center gap-1 text-xs text-indigo-600 mt-0.5"><MapPin className="w-3 h-3" /> {place}</div>}
        </div>
        <div className="flex flex-col items-end gap-2">
          <span className={`text-[11px] font-extrabold uppercase px-2.5 py-1 rounded-full ${status === 'Active' ? 'bg-green-100 text-green-800' : 'bg-blue-100 text-blue-800'}`}>{label}</span>
          {!readOnly && (
            <button onClick={() => setReassignShift(s)} aria-label={`Reassign shift for ${person}`}
              className="p-2 bg-gray-50 rounded-lg border border-gray-200 text-indigo-600 hover:bg-gray-100">
              <UserPlus className="w-[18px] h-[18px]" />
            </button>
          )}
        </div>
      </div>
    );
  };

  const empty = (text: string) => <p className="text-center text-gray-500 font-medium p-10">{text}</p>;

  return (
    <div className="p-6 bg-gray-50 h-full overflow-y-auto">
      <div className="max-w-3xl">
        <div className="flex items-center gap-4 mb-5">
          <span className="w-12 h-12 rounded-full bg-indigo-100 flex items-center justify-center"><Calendar className="w-6 h-6 text-indigo-600" /></span>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Shift Scheduler</h1>
            <p className="text-xs font-semibold tracking-widest text-gray-500 uppercase">Force Deployment</p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 mb-5">
          {statBox(currentShifts.length, 'On Duty', '#0C7A52')}
          {statBox(upcomingShifts.length, 'Upcoming', '#2563EB')}
          {statBox(users.length, 'Staff Pool', '#7C3AED')}
        </div>

        <div className="flex bg-white border border-gray-100 rounded-xl p-1 mb-4">
          {(['current', 'upcoming', 'availability'] as const).map((tab) => (
            <button key={tab} onClick={() => setActiveTab(tab)} aria-label={`${tab.charAt(0).toUpperCase() + tab.slice(1)} tab`}
              className={`flex-1 py-2.5 rounded-lg text-[13px] font-semibold ${activeTab === tab ? 'text-white' : 'text-gray-500'}`}
              style={activeTab === tab ? { backgroundColor: PRIMARY } : undefined}>
              {tab.charAt(0).toUpperCase() + tab.slice(1)}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="flex justify-center h-40 items-center"><Loader2 className="h-8 w-8 animate-spin text-gray-500" /></div>
        ) : activeTab === 'current' ? (
          currentShifts.length ? currentShifts.map(shiftCard) : empty('No active shifts right now')
        ) : activeTab === 'upcoming' ? (
          <>
            {!readOnly && (
              <button onClick={() => setShowCreate(true)} aria-label="Schedule new shift"
                className="w-full flex items-center justify-center gap-2 text-white font-bold text-sm p-3.5 rounded-xl mb-4" style={{ backgroundColor: PRIMARY }}>
                <PlusCircle className="w-5 h-5" /> Schedule New Shift
              </button>
            )}
            {upcomingShifts.length ? upcomingShifts.map(shiftCard) : empty('No upcoming shifts scheduled')}
          </>
        ) : (
          users.length ? users.map((u) => (
            <div key={u.id} className="flex items-center bg-white p-3 rounded-xl mb-2 border border-gray-200">
              {avatar(u)}
              <div className="flex-1 min-w-0">
                <div className="text-sm font-bold text-gray-900">{nameOf(u)}</div>
                <div className="text-[11px] text-gray-500 mt-0.5">{roleLabel(u)}</div>
              </div>
              <span className={`w-2 h-2 rounded-full mr-1.5 ${u.current_location ? 'bg-green-500' : 'bg-gray-400'}`} />
              <span className="text-xs text-gray-500">{u.current_location ? 'Available' : 'Offline'}</span>
            </div>
          )) : <div className="flex justify-center p-10"><Loader2 className="h-8 w-8 animate-spin text-indigo-600" /></div>
        )}
      </div>

      {reassignShift && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl w-full max-w-md max-h-[75vh] flex flex-col overflow-hidden">
            <div className="flex justify-between items-center p-5 border-b border-gray-200">
              <h3 className="text-lg font-extrabold text-gray-900">Reassign Shift</h3>
              <button onClick={() => setReassignShift(null)} aria-label="Close reassign shift dialog"><X className="w-6 h-6 text-gray-900" /></button>
            </div>
            <div className="p-5 overflow-y-auto">
              {users.length ? users.map((u) => (
                <button key={u.id} onClick={() => performReassign(u)} aria-label={`Reassign shift to ${nameOf(u)}`}
                  className="w-full flex items-center bg-white p-3 rounded-xl mb-2 border border-gray-200 text-left hover:bg-gray-50">
                  {avatar(u)}
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-bold text-gray-900">{nameOf(u)}</span>
                    <span className="block text-[11px] text-gray-500 mt-0.5">{roleLabel(u)}</span>
                  </span>
                </button>
              )) : empty('No one available to reassign to')}
            </div>
          </div>
        </div>
      )}

      {showCreate && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden">
            <div className="flex justify-between items-center p-5 border-b border-gray-200">
              <div>
                <h3 className="text-xl font-bold text-gray-900">Create Shift</h3>
                <p className="text-sm text-gray-500">Add new shifts</p>
              </div>
              <button onClick={() => { setShowCreate(false); resetCreate(); }} aria-label="Close"><X className="w-6 h-6 text-gray-900" /></button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5">
              <div>
                <label className="block text-sm font-medium text-gray-900 mb-2">Start Time</label>
                <input type="datetime-local" value={startAt} onChange={(e) => setStartAt(e.target.value)}
                  className="w-full bg-white border border-gray-200 rounded-xl px-3 py-3.5 text-sm text-gray-900" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-900 mb-2">End Time</label>
                <input type="datetime-local" value={endAt} onChange={(e) => setEndAt(e.target.value)}
                  className="w-full bg-white border border-gray-200 rounded-xl px-3 py-3.5 text-sm text-gray-900" />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-900 mb-2">Assigned Team Members ({selectedIds.length})</label>
                <button onClick={() => setShowPicker(true)} aria-label="Select team members"
                  className="w-full text-left bg-white border border-gray-200 rounded-lg p-3.5 text-base">
                  <span className={selectedIds.length ? 'text-gray-900' : 'text-gray-400'}>
                    {selectedIds.length ? users.filter((u) => selectedIds.includes(u.id)).map(nameOf).join(', ') : 'Select Team Members'}
                  </span>
                </button>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-900 mb-2">Special Duty Tag</label>
                <input type="text" value={tag} onChange={(e) => setTag(e.target.value)} placeholder="Enter special duty tag (e.g., Sector A)"
                  className="w-full bg-white border border-gray-200 rounded-lg p-3.5 text-base text-gray-900 placeholder-gray-500" />
              </div>

              {activeOperations.length > 0 && (
                <div>
                  <label className="block text-sm font-medium text-gray-900 mb-2">Operation (optional)</label>
                  {activeOperations.map((op) => {
                    const picked = operationId === op.id;
                    return (
                      <button key={op.id} onClick={() => setOperationId(picked ? null : op.id)}
                        aria-label={picked ? `Unlink operation ${op.name}` : `Link to operation ${op.name}`}
                        className={`w-full flex items-center gap-2.5 bg-white border rounded-xl px-3 py-3.5 mb-2.5 text-sm font-medium text-gray-900 ${picked ? 'border-indigo-600 bg-indigo-50' : 'border-gray-200'}`}>
                        <Flag className="w-[18px] h-[18px] text-indigo-600" /> {op.name}
                        {picked && <CheckCircle2 className="w-5 h-5 text-indigo-600 ml-auto" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="p-5 border-t border-gray-200">
              <button onClick={handleCreate} disabled={creating} aria-label="Create shifts"
                className="w-full p-4 rounded-xl text-white text-base font-bold disabled:opacity-60" style={{ backgroundColor: PRIMARY }}>
                {creating ? <Loader2 className="w-5 h-5 animate-spin mx-auto" /> : 'Create Shifts'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showPicker && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-[60] p-4">
          <div className="bg-white rounded-2xl w-full max-w-md max-h-[80vh] flex flex-col pb-5 overflow-hidden">
            <div className="flex justify-between items-center px-5 py-4 border-b border-gray-200">
              <h3 className="text-lg font-semibold text-gray-900">Select Team Members</h3>
              <button onClick={() => setShowPicker(false)} aria-label="Close"><X className="w-6 h-6 text-gray-900" /></button>
            </div>
            <div className="overflow-y-auto flex-1">
              {users.length > 0 ? users.map((u) => {
                const picked = selectedIds.includes(u.id);
                const conflict = conflicts.has(u.id);
                return (
                  <button key={u.id} onClick={() => setSelectedIds((p) => (picked ? p.filter((x) => x !== u.id) : [...p, u.id]))}
                    aria-label={`${picked ? 'Remove' : 'Add'} ${nameOf(u)}${conflict ? ', schedule overlap' : ''}`}
                    className={`w-full flex items-center px-5 py-4 border-b border-gray-200 text-left ${picked ? 'bg-indigo-50' : conflict ? 'bg-red-50/40' : ''}`}>
                    {avatar(u)}
                    <span className="flex-1 min-w-0">
                      <span className="flex items-center gap-1.5">
                        <span className="text-base font-medium text-gray-900">{nameOf(u)}</span>
                        {conflict && (
                          <span className="flex items-center gap-0.5 bg-red-100 text-red-600 text-[10px] font-bold px-1.5 py-0.5 rounded">
                            <AlertTriangle className="w-3 h-3" /> Overlap
                          </span>
                        )}
                      </span>
                      <span className="block text-sm text-gray-500">{Array.isArray(u.roles) ? u.roles.map((r) => r.role?.name).filter(Boolean).join(', ') : ''}</span>
                    </span>
                    {picked && <CheckCircle2 className="w-6 h-6 text-indigo-600" />}
                  </button>
                );
              }) : <p className="text-center text-gray-500 py-10">No team members available</p>}
            </div>
            <button onClick={() => setShowPicker(false)} aria-label="Done selecting team members"
              className="mx-5 mt-2.5 p-3.5 rounded-xl text-white text-base font-bold" style={{ backgroundColor: PRIMARY }}>Done</button>
          </div>
        </div>
      )}
    </div>
  );
};

export default Schedules;
