import React, { useState, useEffect } from 'react';
import {
  Plus,
  Loader2,
  Search,
  Clock,
} from 'lucide-react';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import {
  adminApi,
  shiftsApi,
  ApiUser,
  ApiShift,
} from '../../services/api';
import { useAuth } from '../../hooks/useAuth';

const Schedules: React.FC = () => {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [personnelList, setPersonnelList] = useState<ApiUser[]>([]);
  const [myShifts, setMyShifts] = useState<ApiShift[]>([]);
  const [onDutyList, setOnDutyList] = useState<ApiShift[]>([]);
  const [scheduleViewMode, setScheduleViewMode] = useState<'all' | 'mine' | 'on-duty'>('all');
  const [shiftSearchTerm, setShiftSearchTerm] = useState('');
  const [shiftActionLoadingId, setShiftActionLoadingId] = useState<number | null>(null);

  const [isShiftModalOpen, setIsShiftModalOpen] = useState(false);
  const [newShiftData, setNewShiftData] = useState({
      start_time: '',
      end_time: '',
      assigned_personnel_id: '',
      special_duty_tag: ''
  });

  const [isUserShiftsModalOpen, setIsUserShiftsModalOpen] = useState(false);
  const [selectedUserShifts, setSelectedUserShifts] = useState<ApiShift[]>([]);
  const [selectedUserName, setSelectedUserName] = useState('');
  const [loadingUserShifts, setLoadingUserShifts] = useState(false);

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
          if (user) {
              const myShiftsRes = await shiftsApi.getShiftsByUser(Number(user.id));
              if (myShiftsRes.success && Array.isArray(myShiftsRes.data)) {
                  setMyShifts(myShiftsRes.data);
              }
          }

          try {
              const onDutyRes = await shiftsApi.getOnDutyPersonnel();
              if (onDutyRes.success && Array.isArray(onDutyRes.data)) {
                  setOnDutyList(onDutyRes.data);
              }
          } catch (e) {
              console.error("Failed to fetch on-duty personnel", e);
          }
      } catch (e) {
          console.error("Failed to fetch shifts", e);
      } finally {
          setLoading(false);
      }
  };

  useEffect(() => {
    fetchPersonnel();
    fetchShifts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const handleStartShift = async (shiftId: number) => {
      setShiftActionLoadingId(shiftId);
      try {
          await shiftsApi.startShift(shiftId);
          await fetchShifts();
      } catch (error: any) {
          alert(`Failed to start shift: ${error.message}`);
      } finally {
          setShiftActionLoadingId(null);
      }
  };

  const handleEndShift = async (shiftId: number) => {
      setShiftActionLoadingId(shiftId);
      try {
          await shiftsApi.endShift(shiftId);
          await fetchShifts();
      } catch (error: any) {
          alert(`Failed to end shift: ${error.message}`);
      } finally {
          setShiftActionLoadingId(null);
      }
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

  const handleViewUserShifts = async (u: ApiUser) => {
      setSelectedUserName(`${u.firstname} ${u.lastname}`);
      setLoadingUserShifts(true);
      setIsUserShiftsModalOpen(true);
      try {
          const res = await shiftsApi.getShiftsByUser(u.id);
          setSelectedUserShifts(res.success && Array.isArray(res.data) ? res.data : []);
      } catch (e) {
          console.error(e);
          setSelectedUserShifts([]);
      } finally {
          setLoadingUserShifts(false);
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

  const filteredPersonnelList = personnelList.filter(p =>
      p.firstname.toLowerCase().includes(shiftSearchTerm.toLowerCase()) ||
      p.lastname.toLowerCase().includes(shiftSearchTerm.toLowerCase()) ||
      (p.user_name && p.user_name.toLowerCase().includes(shiftSearchTerm.toLowerCase()))
  );

  return (
    <div className="p-6">
        <div className="flex flex-col gap-4 mb-6">
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                <h1 className="text-2xl font-bold text-gray-900">Schedules</h1>
                <div className="flex flex-wrap gap-2 bg-gray-100 p-1 rounded-lg">
                    <button
                        onClick={() => setScheduleViewMode('mine')}
                        className={`px-3 py-1 text-sm rounded-md transition-colors whitespace-nowrap ${scheduleViewMode === 'mine' ? 'bg-white shadow text-gray-900' : 'text-gray-600 hover:bg-gray-200'}`}
                    >
                        My Shifts
                    </button>
                    <button
                        onClick={() => setScheduleViewMode('on-duty')}
                        className={`px-3 py-1 text-sm rounded-md transition-colors whitespace-nowrap ${scheduleViewMode === 'on-duty' ? 'bg-white shadow text-gray-900' : 'text-gray-600 hover:bg-gray-200'}`}
                    >
                        On Duty Now
                    </button>
                    <button
                        onClick={() => setScheduleViewMode('all')}
                        className={`px-3 py-1 text-sm rounded-md transition-colors whitespace-nowrap ${scheduleViewMode === 'all' ? 'bg-white shadow text-gray-900' : 'text-gray-600 hover:bg-gray-200'}`}
                    >
                        Personnel List
                    </button>
                </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                {scheduleViewMode === 'all' && (
                    <div className="relative flex-1 sm:flex-initial">
                        <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-900" />
                        <input
                            type="text"
                            placeholder="Search personnel..."
                            value={shiftSearchTerm}
                            onChange={(e) => setShiftSearchTerm(e.target.value)}
                            className="pl-9 pr-4 py-2 border border-gray-300 rounded-lg text-sm text-gray-900 placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500 w-full sm:w-64"
                        />
                    </div>
                )}

                <Button className="bg-gray-900 hover:bg-gray-800 text-white self-start" onClick={() => setIsShiftModalOpen(true)}>
                    <Plus className="w-4 h-4 mr-2" />
                    New Shift
                </Button>
            </div>
        </div>

        {loading ? (
             <div className="flex justify-center items-center h-64"><Loader2 className="h-8 w-8 animate-spin text-gray-500" /></div>
        ) : scheduleViewMode === 'mine' ? (
            <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-x-auto">
              <div className="min-w-[700px]">
                <div className="grid grid-cols-6 gap-4 px-4 py-3 bg-gray-50 rounded-t-lg text-sm font-medium text-gray-700">
                    <div>Date</div>
                    <div>Start Time</div>
                    <div>End Time</div>
                    <div>Duty</div>
                    <div>Status</div>
                    <div className="text-right">Action</div>
                </div>
                <div className="divide-y divide-gray-200">
                    {myShifts.length > 0 ? myShifts.map(shift => {
                        const status = shift.status || 'Upcoming';
                        const isBusy = shiftActionLoadingId === shift.id;
                        return (
                        <div key={shift.id} className="grid grid-cols-6 gap-4 px-4 py-3 items-center">
                            <div className="text-sm font-medium text-gray-900">{new Date(shift.start_time).toLocaleDateString()}</div>
                            <div className="text-sm text-gray-700">{new Date(shift.start_time).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</div>
                            <div className="text-sm text-gray-700">{new Date(shift.end_time).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</div>
                            <div className="text-sm text-gray-700">
                                {shift.special_duty_tag ? <span className="bg-blue-100 text-blue-800 px-2 py-0.5 rounded text-xs">{shift.special_duty_tag}</span> : 'Regular'}
                            </div>
                            <div className="flex items-center gap-1">
                                {shiftStatusBadge(shift)}
                                {shift.is_late_check_in && <span title="Late check-in"><Clock className="w-3.5 h-3.5 text-amber-500" /></span>}
                            </div>
                            <div className="text-right">
                                {status === 'Upcoming' && (
                                    <Button size="sm" className="bg-green-600 hover:bg-green-700 text-white" disabled={isBusy} onClick={() => handleStartShift(shift.id)}>
                                        {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Start Shift'}
                                    </Button>
                                )}
                                {status === 'Active' && (
                                    <Button size="sm" className="bg-red-600 hover:bg-red-700 text-white" disabled={isBusy} onClick={() => handleEndShift(shift.id)}>
                                        {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'End Shift'}
                                    </Button>
                                )}
                            </div>
                        </div>
                        );
                    }) : <p className="p-8 text-center text-gray-500 italic">You have no upcoming shifts assigned.</p>}
                </div>
              </div>
            </div>
        ) : scheduleViewMode === 'on-duty' ? (
            <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-x-auto">
              <div className="min-w-[600px]">
                <div className="grid grid-cols-5 gap-4 px-4 py-3 bg-gray-50 rounded-t-lg text-sm font-medium text-gray-700">
                    <div>Personnel</div>
                    <div>Unit</div>
                    <div>Duty Location</div>
                    <div>Checked In</div>
                    <div>Status</div>
                </div>
                <div className="divide-y divide-gray-200">
                    {onDutyList.length > 0 ? onDutyList.map(shift => (
                        <div key={shift.id} className="grid grid-cols-5 gap-4 px-4 py-3 items-center">
                            <div className="text-sm font-medium text-gray-900 flex items-center">
                                <div className="w-2 h-2 rounded-full bg-green-500 mr-2" />
                                {shift.assigned_personnel?.firstname} {shift.assigned_personnel?.lastname}
                            </div>
                            <div className="text-sm text-gray-600">{shift.unit || 'N/A'}</div>
                            <div className="text-sm text-gray-600">{shift.duty_location || 'N/A'}</div>
                            <div className="text-sm text-gray-600">
                                {shift.check_in_time ? new Date(shift.check_in_time).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'}) : 'N/A'}
                            </div>
                            <div className="flex items-center gap-1">
                                {shiftStatusBadge(shift)}
                                {shift.is_late_check_in && <span className="text-xs text-amber-600 font-medium">Late</span>}
                            </div>
                        </div>
                    )) : <p className="p-8 text-center text-gray-500 italic">No personnel currently on duty.</p>}
                </div>
              </div>
            </div>
        ) : (
            <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-x-auto">
              <div className="min-w-[500px]">
                <div className="grid grid-cols-4 gap-4 px-4 py-3 bg-gray-50 rounded-t-lg text-sm font-medium text-gray-700">
                    <div>Name</div>
                    <div>Role</div>
                    <div>Contact</div>
                    <div className="text-right">Actions</div>
                </div>
                <div className="divide-y divide-gray-200">
                     {filteredPersonnelList.length > 0 ? filteredPersonnelList.map(p => (
                         <div key={p.id} className="grid grid-cols-4 gap-4 px-4 py-3 items-center">
                             <div className="text-sm font-medium text-gray-900 flex items-center">
                                 <div className="w-8 h-8 rounded-full bg-gray-200 flex items-center justify-center mr-3 text-xs font-bold text-gray-600">
                                     {p.firstname.charAt(0)}{p.lastname.charAt(0)}
                                 </div>
                                 {p.firstname} {p.lastname}
                             </div>
                             <div className="text-sm text-gray-600">{Array.isArray(p.roles) ? p.roles[0]?.role.name : 'User'}</div>
                             <div className="text-sm text-gray-600">{p.contact || 'N/A'}</div>
                             <div className="text-right">
                                 <Button size="sm" variant="ghost" className="text-blue-600 hover:bg-blue-50" onClick={() => handleViewUserShifts(p)}>
                                     View Shifts
                                 </Button>
                             </div>
                         </div>
                     )) : <p className="p-8 text-center text-gray-500">No personnel found matching search.</p>}
                </div>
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

      {isUserShiftsModalOpen && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
              <div className="bg-white rounded-lg p-6 w-full max-w-2xl max-h-[80vh] overflow-y-auto">
                  <div className="flex justify-between items-center mb-4 border-b pb-2">
                      <h3 className="text-lg font-bold">Shifts for {selectedUserName}</h3>
                      <button onClick={() => setIsUserShiftsModalOpen(false)} className="text-gray-500">&times;</button>
                  </div>

                  {loadingUserShifts ? (
                      <div className="flex justify-center p-8"><Loader2 className="animate-spin h-8 w-8 text-blue-600"/></div>
                  ) : selectedUserShifts.length > 0 ? (
                      <div className="space-y-2">
                          {selectedUserShifts.map(shift => (
                              <div key={shift.id} className="border p-3 rounded-lg flex justify-between items-center bg-gray-50">
                                  <div>
                                      <p className="text-sm font-medium">{new Date(shift.start_time).toLocaleDateString()}</p>
                                      <p className="text-xs text-gray-500">
                                          {new Date(shift.start_time).toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'})} - {new Date(shift.end_time).toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'})}
                                      </p>
                                  </div>
                                  <div className="text-right">
                                      <span className={`px-2 py-1 rounded text-xs ${shift.special_duty_tag ? 'bg-blue-100 text-blue-800' : 'bg-gray-200 text-gray-700'}`}>
                                          {shift.special_duty_tag || 'Regular Duty'}
                                      </span>
                                  </div>
                              </div>
                          ))}
                      </div>
                  ) : (
                      <p className="text-center text-gray-500 py-6">No shifts assigned to this user.</p>
                  )}
              </div>
          </div>
      )}
    </div>
  );
};

export default Schedules;
