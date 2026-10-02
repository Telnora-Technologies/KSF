import React, { useState, useEffect, useMemo } from 'react';
import {
  Plus,
  Loader2,
  Clock,
  MapPin,
  UserPlus,
  X,
} from 'lucide-react';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import {
  adminApi,
  shiftsApi,
  ApiUser,
  ApiShift,
} from '../../services/api';

const Schedules: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [personnelList, setPersonnelList] = useState<ApiUser[]>([]);
  const [allShifts, setAllShifts] = useState<ApiShift[]>([]);
  const [activeTab, setActiveTab] = useState<'current' | 'upcoming' | 'availability'>('current');

  const [isShiftModalOpen, setIsShiftModalOpen] = useState(false);
  const [newShiftData, setNewShiftData] = useState({
      start_time: '',
      end_time: '',
      assigned_personnel_id: '',
      special_duty_tag: ''
  });

  const [reassignShift, setReassignShift] = useState<ApiShift | null>(null);
  const [isReassigning, setIsReassigning] = useState(false);

  const fetchPersonnel = async () => {
    try {
      const res = await adminApi.getAllUsers();
      if (res.success && Array.isArray(res.data)) {
        setPersonnelList(res.data);
      }
    } catch (e) {
      console.error('Failed to fetch personnel', e);
    }
  };

  const fetchShifts = async () => {
      setLoading(true);
      try {
          const res = await shiftsApi.getAllShifts();
          if (res.success && Array.isArray(res.data)) {
              setAllShifts(res.data);
          }
      } catch (e) {
          console.error('Failed to fetch shifts', e);
      } finally {
          setLoading(false);
      }
  };

  useEffect(() => {
    fetchPersonnel();
    fetchShifts();
  }, []);

  const now = new Date();

  // Matches ShiftSchedulerScreen.tsx (G1): "on duty" reflects the real
  // server-tracked Active status (set only on check-in), not a guess from
  // the scheduled time window.
  const currentShifts = useMemo(() => allShifts.filter(s => s.status === 'Active'), [allShifts]);
  const upcomingShifts = useMemo(() => {
    return allShifts
      .filter(s => new Date(s.start_time) > now)
      .sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allShifts]);

  const shiftPersonName = (shift: ApiShift) => {
    const p = shift.assigned_personnel;
    return p && (p.firstname || p.lastname) ? `${p.firstname || ''} ${p.lastname || ''}`.trim() : 'Unassigned';
  };

  const handleCreateShift = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      await shiftsApi.createShift({
        start_time: new Date(newShiftData.start_time).toISOString(),
        end_time: new Date(newShiftData.end_time).toISOString(),
        assigned_personnel_id: Number(newShiftData.assigned_personnel_id),
        special_duty_tag: newShiftData.special_duty_tag,
      });
      setIsShiftModalOpen(false);
      setNewShiftData({ start_time: '', end_time: '', assigned_personnel_id: '', special_duty_tag: '' });
      fetchShifts();
    } catch (error: any) {
      alert(error.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReassign = async (targetUser: ApiUser) => {
    if (!reassignShift) return;
    if (!window.confirm(`Reassign this shift to ${targetUser.firstname} ${targetUser.lastname}?`)) return;
    setIsReassigning(true);
    try {
      await shiftsApi.assignShiftToPersonnel(reassignShift.id, { user_id: targetUser.id });
      setReassignShift(null);
      fetchShifts();
    } catch (error: any) {
      alert(error.message || 'Failed to reassign shift');
    } finally {
      setIsReassigning(false);
    }
  };

  const shiftStatusBadge = (shift: ApiShift) => {
      const status = shift.status || 'Upcoming';
      const styles: Record<string, string> = {
          Upcoming: 'bg-gray-100 text-gray-700',
          Active: 'bg-green-100 text-green-800',
          Completed: 'bg-blue-100 text-blue-800',
          Cancelled: 'bg-red-100 text-red-800',
          MissedCheckIn: 'bg-red-100 text-red-800',
      };
      return (
          <span className={`px-2 py-0.5 rounded text-xs font-medium ${styles[status] || 'bg-gray-100 text-gray-700'}`}>
              {status === 'MissedCheckIn' ? 'Missed Check-In' : status}
          </span>
      );
  };

  const renderShiftRow = (shift: ApiShift) => {
    return (
      <div key={shift.id} className="flex items-center justify-between gap-4 px-4 py-3 border-b border-gray-100 last:border-b-0">
        <div className="flex-1 min-w-0">
          <div className="text-sm font-semibold text-gray-900 truncate">{shiftPersonName(shift)}</div>
          <div className="flex items-center gap-1 text-xs text-gray-500 mt-0.5">
            <Clock className="w-3 h-3" />
            {new Date(shift.start_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} - {new Date(shift.end_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </div>
          {(shift.duty_location || shift.special_duty_tag) && (
            <div className="flex items-center gap-1 text-xs text-gray-500 mt-0.5">
              <MapPin className="w-3 h-3" />
              {shift.duty_location || shift.special_duty_tag}
            </div>
          )}
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          {shiftStatusBadge(shift)}
          <Button
            size="sm"
            variant="ghost"
            title="Reassign shift"
            className="text-gray-600 hover:bg-gray-100"
            onClick={() => setReassignShift(shift)}
          >
            <UserPlus className="w-4 h-4" />
          </Button>
        </div>
      </div>
    );
  };

  return (
    <div className="p-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Schedules</h1>
        <Button className="bg-gray-900 hover:bg-gray-800 text-white self-start" onClick={() => setIsShiftModalOpen(true)}>
          <Plus className="w-4 h-4 mr-2" />
          Schedule New Shift
        </Button>
      </div>

      {/* Stats row - matches ShiftSchedulerScreen.tsx's On Duty / Upcoming / Staff Pool cards */}
      <div className="grid grid-cols-3 gap-4 mb-6">
        <div className="bg-white rounded-lg border border-gray-200 p-4 shadow-sm">
          <div className="text-xs text-gray-600 mb-1">On Duty</div>
          <div className="text-2xl font-bold text-green-600">{currentShifts.length}</div>
        </div>
        <div className="bg-white rounded-lg border border-gray-200 p-4 shadow-sm">
          <div className="text-xs text-gray-600 mb-1">Upcoming</div>
          <div className="text-2xl font-bold text-blue-600">{upcomingShifts.length}</div>
        </div>
        <div className="bg-white rounded-lg border border-gray-200 p-4 shadow-sm">
          <div className="text-xs text-gray-600 mb-1">Staff Pool</div>
          <div className="text-2xl font-bold text-gray-900">{personnelList.length}</div>
        </div>
      </div>

      <div className="flex items-center gap-1 bg-gray-100 p-1 rounded-lg mb-4 w-fit">
        {(['current', 'upcoming', 'availability'] as const).map(tab => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`px-4 py-1.5 text-sm rounded-md transition-colors capitalize ${activeTab === tab ? 'bg-white shadow text-gray-900 font-medium' : 'text-gray-600 hover:text-gray-900'}`}
          >
            {tab}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex justify-center items-center h-64"><Loader2 className="h-8 w-8 animate-spin text-gray-500" /></div>
      ) : activeTab === 'current' ? (
        <div className="bg-white rounded-lg border border-gray-200 shadow-sm">
          {currentShifts.length > 0 ? currentShifts.map(renderShiftRow) : (
            <p className="p-8 text-center text-gray-500 italic">No active shifts right now</p>
          )}
        </div>
      ) : activeTab === 'upcoming' ? (
        <div className="bg-white rounded-lg border border-gray-200 shadow-sm">
          {upcomingShifts.length > 0 ? upcomingShifts.map(renderShiftRow) : (
            <p className="p-8 text-center text-gray-500 italic">No upcoming shifts scheduled</p>
          )}
        </div>
      ) : (
        <div className="bg-white rounded-lg border border-gray-200 shadow-sm">
          <div className="divide-y divide-gray-100">
            {personnelList.length > 0 ? personnelList.map(p => (
              <div key={p.id} className="flex items-center justify-between px-4 py-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-gray-200 flex items-center justify-center text-xs font-bold text-gray-600 flex-shrink-0">
                    {p.firstname.charAt(0)}{p.lastname.charAt(0)}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-gray-900 truncate">{p.firstname} {p.lastname}</div>
                    <div className="text-xs text-gray-500">{Array.isArray(p.roles) ? p.roles[0]?.role?.name : 'User'}</div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 flex-shrink-0">
                  <div className={`w-2 h-2 rounded-full ${p.current_location ? 'bg-green-500' : 'bg-gray-300'}`} />
                  <span className="text-xs text-gray-500">{p.current_location ? 'Available' : 'Offline'}</span>
                </div>
              </div>
            )) : <p className="p-8 text-center text-gray-500">No personnel found.</p>}
          </div>
        </div>
      )}

      {isShiftModalOpen && (
         <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
             <div className="bg-white rounded-lg p-6 w-full max-w-md mx-auto max-h-[90vh] overflow-y-auto">
                 <div className="flex justify-between items-center mb-4"><h3 className="text-lg font-bold">New Shift</h3><button onClick={() => setIsShiftModalOpen(false)}>&times;</button></div>
                 <form onSubmit={handleCreateShift} className="space-y-4">
                     <Input
              className="bg-white border-gray-300 text-gray-900" type="datetime-local" label="Start Time" value={newShiftData.start_time} onChange={e => setNewShiftData({...newShiftData, start_time: e.target.value})} required/>
                     <Input
              className="bg-white border-gray-300 text-gray-900" type="datetime-local" label="End Time" value={newShiftData.end_time} onChange={e => setNewShiftData({...newShiftData, end_time: e.target.value})} required/>
                     <div>
                         <label className="block text-sm font-medium text-gray-700">Personnel</label>
                         <select className="w-full border rounded p-2" value={newShiftData.assigned_personnel_id} onChange={e => setNewShiftData({...newShiftData, assigned_personnel_id: e.target.value})} required>
                             <option value="">Select Personnel</option>
                             {personnelList.map(p => <option key={p.id} value={p.id}>{p.firstname} {p.lastname}</option>)}
                         </select>
                     </div>
                     <Input
              className="bg-white border-gray-300 text-gray-900" label="Special Tag" value={newShiftData.special_duty_tag} onChange={e => setNewShiftData({...newShiftData, special_duty_tag: e.target.value})} />
                     <Button type="submit" disabled={isSubmitting} className="w-full bg-gray-900 text-white">Create Shift</Button>
                 </form>
             </div>
         </div>
      )}

      {reassignShift && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
              <div className="bg-white rounded-lg p-6 w-full max-w-md mx-auto max-h-[80vh] overflow-y-auto">
                  <div className="flex justify-between items-center mb-4 border-b pb-2">
                      <h3 className="text-lg font-bold text-gray-900">Reassign Shift</h3>
                      <button onClick={() => setReassignShift(null)} className="text-gray-500"><X className="w-5 h-5" /></button>
                  </div>
                  <div className="space-y-2">
                      {personnelList.length > 0 ? personnelList.map(p => (
                          <button
                              key={p.id}
                              disabled={isReassigning}
                              onClick={() => handleReassign(p)}
                              className="w-full flex items-center gap-3 p-2.5 rounded-lg border border-gray-200 hover:bg-gray-50 text-left disabled:opacity-50"
                          >
                              <div className="w-8 h-8 rounded-full bg-gray-200 flex items-center justify-center text-xs font-bold text-gray-600 flex-shrink-0">
                                  {p.firstname.charAt(0)}{p.lastname.charAt(0)}
                              </div>
                              <div className="min-w-0">
                                  <div className="text-sm font-medium text-gray-900 truncate">{p.firstname} {p.lastname}</div>
                                  <div className="text-xs text-gray-500">{Array.isArray(p.roles) ? p.roles[0]?.role?.name : 'No role'}</div>
                              </div>
                          </button>
                      )) : <p className="text-center text-gray-500 py-6">No one available to reassign to</p>}
                  </div>
              </div>
          </div>
      )}
    </div>
  );
};

export default Schedules;
