import React, { useState, useEffect } from 'react';
import { Plus, Calendar, Clock, User, CheckCircle, XCircle } from 'lucide-react';
import { transportApi } from '../../services/api';
import { TransportShift, TransportProgram } from '../../types';

const ShiftsManagement: React.FC = () => {
  const [shifts, setShifts] = useState<TransportShift[]>([]);
  const [programs, setPrograms] = useState<TransportProgram[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [formData, setFormData] = useState({
    user_id: 0,
    program_id: 0,
    start_time: '',
    end_time: '',
    shift_type: 'full' as 'pickup' | 'return' | 'full',
    notes: '',
  });

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      const [programsRes, shiftsRes] = await Promise.all([
        transportApi.getAllTransportPrograms(),
        transportApi.getMyTransportShifts(),
      ]);
      if (programsRes.success) setPrograms(programsRes.data || []);
      if (shiftsRes.success) setShifts(shiftsRes.data || []);
    } catch (error) {
      console.error('Failed to fetch data:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await transportApi.createTransportShift(formData);
      fetchData();
      setShowModal(false);
      setFormData({ user_id: 0, program_id: 0, start_time: '', end_time: '', shift_type: 'full', notes: '' });
    } catch (error) {
      console.error('Failed to create shift:', error);
    }
  };

  const handleCheckin = async (id: number, action: 'check_in' | 'check_out') => {
    try {
      await transportApi.checkinTransportShift(id, action);
      fetchData();
    } catch (error) {
      console.error('Failed to check in/out:', error);
    }
  };

  const handleDelete = async (id: number) => {
    if (window.confirm('Are you sure you want to delete this shift?')) {
      try {
        await transportApi.deleteTransportShift(id);
        fetchData();
      } catch (error) {
        console.error('Failed to delete shift:', error);
      }
    }
  };

  const getShiftTypeColor = (type: string) => {
    switch (type) {
      case 'pickup': return 'bg-blue-100 text-blue-700';
      case 'return': return 'bg-orange-100 text-orange-700';
      case 'full': return 'bg-purple-100 text-purple-700';
      default: return 'bg-gray-100 text-gray-700';
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-500"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Shifts Management</h1>
          <p className="text-gray-600">Manage transport shifts and check-ins</p>
        </div>
        <button
          onClick={() => setShowModal(true)}
          className="flex items-center space-x-2 px-4 py-2 bg-primary-500 text-white rounded-lg hover:bg-primary-600 transition-colors"
        >
          <Plus className="w-4 h-4" />
          <span>New Shift</span>
        </button>
      </div>

      {/* Today's Shifts */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
        <h3 className="text-lg font-semibold text-gray-800 mb-4">Upcoming Shifts</h3>
        <div className="space-y-4">
          {shifts.length === 0 ? (
            <p className="text-gray-500 text-center py-8">No upcoming shifts</p>
          ) : (
            shifts.map((shift) => (
              <div key={shift.id} className="flex items-center justify-between p-4 bg-gray-50 rounded-lg">
                <div className="flex items-center space-x-4">
                  <div className={`p-2 rounded-lg ${getShiftTypeColor(shift.shift_type)}`}>
                    <Calendar className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="font-medium text-gray-800">
                      {shift.program_name || 'Unknown Program'}
                    </h4>
                    <div className="flex items-center space-x-3 text-sm text-gray-500 mt-1">
                      <span className="flex items-center space-x-1">
                        <Clock className="w-3 h-3" />
                        <span>{new Date(shift.start_time).toLocaleString()}</span>
                      </span>
                      <span className="flex items-center space-x-1">
                        <User className="w-3 h-3" />
                        <span>{shift.user_name || 'Unassigned'}</span>
                      </span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center space-x-2">
                  <span className={`px-3 py-1 rounded-full text-xs font-medium ${getShiftTypeColor(shift.shift_type)}`}>
                    {shift.shift_type}
                  </span>
                  <button
                    onClick={() => handleCheckin(shift.id, 'check_in')}
                    className="p-2 text-green-600 hover:bg-green-50 rounded-lg"
                    title="Check In"
                  >
                    <CheckCircle className="w-5 h-5" />
                  </button>
                  <button
                    onClick={() => handleCheckin(shift.id, 'check_out')}
                    className="p-2 text-red-600 hover:bg-red-50 rounded-lg"
                    title="Check Out"
                  >
                    <XCircle className="w-5 h-5" />
                  </button>
                  <button
                    onClick={() => handleDelete(shift.id)}
                    className="p-2 text-gray-400 hover:text-red-500 hover:bg-gray-50 rounded-lg"
                    title="Delete"
                  >
                    <XCircle className="w-5 h-5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl p-6 w-full max-w-md mx-4 max-h-[90vh] overflow-y-auto">
            <h2 className="text-xl font-bold text-gray-800 mb-6">New Transport Shift</h2>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Program</label>
                <select
                  required
                  value={formData.program_id}
                  onChange={(e) => setFormData({ ...formData, program_id: parseInt(e.target.value) })}
                  className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                >
                  <option value={0}>Select a program</option>
                  {programs.map((prog) => (
                    <option key={prog.id} value={prog.id}>{prog.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Shift Type</label>
                <select
                  required
                  value={formData.shift_type}
                  onChange={(e) => setFormData({ ...formData, shift_type: e.target.value as 'pickup' | 'return' | 'full' })}
                  className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                >
                  <option value="pickup">Pickup</option>
                  <option value="return">Return</option>
                  <option value="full">Full Day</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Start Time</label>
                  <input
                    type="datetime-local"
                    required
                    value={formData.start_time}
                    onChange={(e) => setFormData({ ...formData, start_time: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">End Time</label>
                  <input
                    type="datetime-local"
                    required
                    value={formData.end_time}
                    onChange={(e) => setFormData({ ...formData, end_time: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                  />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Notes</label>
                <textarea
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  rows={3}
                  className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>
              <div className="flex items-center justify-end space-x-3 pt-4">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-primary-500 text-white rounded-lg hover:bg-primary-600"
                >
                  Create Shift
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default ShiftsManagement;
