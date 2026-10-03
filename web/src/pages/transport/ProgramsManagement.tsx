import React, { useState, useEffect } from 'react';
import { Plus, Search, Filter, Edit, Trash2, Calendar, MapPin, Clock } from 'lucide-react';
import { transportApi } from '../../services/api';
import { TransportProgram } from '../../types';

const ProgramsManagement: React.FC = () => {
  const [programs, setPrograms] = useState<TransportProgram[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'planned' | 'pickup_active' | 'return_active' | 'closed'>('all');
  const [filterOpen, setFilterOpen] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [editingProgram, setEditingProgram] = useState<TransportProgram | null>(null);
  const [formData, setFormData] = useState({
    name: '',
    venue_name: '',
    venue_address: '',
    pickup_window: '',
    return_window: '',
    notes: '',
    program_date: new Date().toISOString().slice(0, 10),
  });

  const [saving, setSaving] = useState(false);
  const [creatableOperations, setCreatableOperations] = useState<Array<{ id: number; title?: string; name?: string }>>([]);
  const [loadingOperations, setLoadingOperations] = useState(true);
  const [selectedOperationId, setSelectedOperationId] = useState('');

  useEffect(() => {
    fetchPrograms();
    fetchCreatableOperations();
  }, []);

  const fetchCreatableOperations = async () => {
    try {
      const response = await transportApi.getProgramCreatableOperations();
      if (response.success) {
        setCreatableOperations(response.data || []);
      }
    } catch (error) {
      console.error('Failed to fetch creatable operations:', error);
    } finally {
      setLoadingOperations(false);
    }
  };

  const fetchPrograms = async () => {
    try {
      const response = await transportApi.getAllTransportPrograms();
      if (response.success) {
        setPrograms(response.data || []);
      }
    } catch (error) {
      console.error('Failed to fetch programs:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!editingProgram && !selectedOperationId) {
      alert('Please select an operation.');
      return;
    }

    if (!formData.name.trim() || !formData.venue_name.trim() || !formData.venue_address.trim() || !formData.pickup_window.trim() || !formData.return_window.trim() || !formData.program_date.trim()) {
      alert('Please fill in all required fields.');
      return;
    }

    const parsedDate = new Date(`${formData.program_date.trim()}T00:00:00`);
    if (Number.isNaN(parsedDate.getTime())) {
      alert('Program date must be in YYYY-MM-DD format.');
      return;
    }

    const payload = {
      name: formData.name.trim(),
      venue_name: formData.venue_name.trim(),
      venue_address: formData.venue_address.trim(),
      pickup_window: formData.pickup_window.trim(),
      return_window: formData.return_window.trim(),
      program_date: parsedDate.toISOString(),
      notes: formData.notes.trim() || undefined,
    };

    setSaving(true);
    try {
      if (editingProgram) {
        await transportApi.updateTransportProgram(editingProgram.id, { ...payload, program_date: formData.program_date });
      } else {
        await transportApi.createTransportProgram({ ...payload, operation_id: parseInt(selectedOperationId, 10) });
      }
      alert(editingProgram ? 'Transport program updated successfully.' : 'Transport program created successfully.');
      fetchPrograms();
      setShowModal(false);
      resetForm();
    } catch (error) {
      console.error('Failed to save program:', error);
      alert(editingProgram ? 'Failed to update transport program.' : 'Failed to create transport program.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (window.confirm('Are you sure you want to delete this program?')) {
      try {
        await transportApi.deleteTransportProgram(id);
        fetchPrograms();
      } catch (error) {
        console.error('Failed to delete program:', error);
      }
    }
  };

  const handleStatusUpdate = async (id: number, status: string) => {
    try {
      await transportApi.updateTransportProgramStatus(id, status);
      fetchPrograms();
    } catch (error) {
      console.error('Failed to update status:', error);
    }
  };

  const resetForm = () => {
    setFormData({
      name: '',
      venue_name: '',
      venue_address: '',
      pickup_window: '',
      return_window: '',
      notes: '',
      program_date: new Date().toISOString().slice(0, 10),
    });
    setSelectedOperationId('');
    setEditingProgram(null);
  };

  const openEditModal = (program: TransportProgram) => {
    setEditingProgram(program);
    setFormData({
      name: program.name,
      venue_name: program.venue_name,
      venue_address: program.venue_address,
      pickup_window: program.pickup_window,
      return_window: program.return_window,
      notes: program.notes || '',
      program_date: program.program_date.split('T')[0],
    });
    setShowModal(true);
  };

  const filteredPrograms = programs
    .filter(program =>
      program.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      program.venue_name.toLowerCase().includes(searchTerm.toLowerCase())
    )
    .filter(program => statusFilter === 'all' || program.status === statusFilter);

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'planned': return 'bg-gray-100 text-gray-700';
      case 'pickup_active': return 'bg-green-100 text-green-700';
      case 'return_active': return 'bg-orange-100 text-orange-700';
      case 'closed': return 'bg-blue-100 text-blue-700';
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
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Transport Programs</h1>
          <p className="text-gray-600">Manage transport programs and schedules</p>
        </div>
        <button
          onClick={() => { resetForm(); setShowModal(true); }}
          className="flex items-center space-x-2 px-4 py-2 bg-primary-500 text-white rounded-lg hover:bg-primary-600 transition-colors"
        >
          <Plus className="w-4 h-4" />
          <span>Create Program</span>
        </button>
      </div>

      {/* Search & Filter */}
      <div className="flex items-center space-x-4 bg-white p-4 rounded-lg shadow-sm border border-gray-100">
        <div className="flex-1 relative">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-gray-400" />
          <input
            type="text"
            placeholder="Search programs..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
          />
        </div>
        <div className="relative">
          <button
            className="flex items-center space-x-2 px-4 py-2 border border-gray-200 rounded-lg hover:bg-gray-50"
            onClick={() => setFilterOpen(v => !v)}
          >
            <Filter className="w-4 h-4" />
            <span>Filter {statusFilter !== 'all' && `(${statusFilter.replace('_', ' ')})`}</span>
          </button>
          {filterOpen && (
            <div className="absolute right-0 mt-2 w-48 bg-white rounded-lg border border-gray-200 shadow-lg z-50 overflow-hidden">
              {(['all', 'planned', 'pickup_active', 'return_active', 'closed'] as const).map(s => (
                <button
                  key={s}
                  className={`w-full text-left px-4 py-2 text-sm capitalize hover:bg-gray-50 ${statusFilter === s ? 'text-gray-900 font-semibold' : 'text-gray-600'}`}
                  onClick={() => { setStatusFilter(s); setFilterOpen(false); }}
                >
                  {s === 'all' ? 'All Statuses' : s.replace('_', ' ')}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Programs Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filteredPrograms.map((program) => (
          <div key={program.id} className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 hover:shadow-md transition-shadow">
            <div className="flex items-start justify-between mb-4">
              <div className="flex-1">
                <h3 className="font-semibold text-gray-800 text-lg">{program.name}</h3>
                <span className={`inline-block px-2 py-1 rounded-full text-xs font-medium mt-2 ${getStatusColor(program.status)}`}>
                  {program.status.replace('_', ' ')}
                </span>
              </div>
              <div className="flex items-center space-x-2">
                <button onClick={() => openEditModal(program)} className="p-2 text-gray-400 hover:text-primary-500 hover:bg-gray-50 rounded-lg">
                  <Edit className="w-4 h-4" />
                </button>
                <button onClick={() => handleDelete(program.id)} className="p-2 text-gray-400 hover:text-red-500 hover:bg-gray-50 rounded-lg">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="space-y-3 text-sm">
              <div className="flex items-center space-x-2 text-gray-600">
                <MapPin className="w-4 h-4 text-gray-400" />
                <span>{program.venue_name}</span>
              </div>
              <div className="flex items-center space-x-2 text-gray-600">
                <Calendar className="w-4 h-4 text-gray-400" />
                <span>{new Date(program.program_date).toLocaleDateString()}</span>
              </div>
              <div className="flex items-center space-x-2 text-gray-600">
                <Clock className="w-4 h-4 text-gray-400" />
                <span>Pickup: {program.pickup_window}</span>
              </div>
              <div className="flex items-center space-x-2 text-gray-600">
                <Clock className="w-4 h-4 text-gray-400" />
                <span>Return: {program.return_window}</span>
              </div>
            </div>

            {/* Quick Status Actions */}
            <div className="flex items-center space-x-2 mt-4 pt-4 border-t border-gray-100">
              <button onClick={() => handleStatusUpdate(program.id, 'pickup_active')} className="flex-1 px-3 py-1.5 text-xs font-medium bg-green-100 text-green-700 rounded-lg hover:bg-green-200">Start Pickup</button>
              <button onClick={() => handleStatusUpdate(program.id, 'return_active')} className="flex-1 px-3 py-1.5 text-xs font-medium bg-orange-100 text-orange-700 rounded-lg hover:bg-orange-200">Start Return</button>
              <button onClick={() => handleStatusUpdate(program.id, 'closed')} className="flex-1 px-3 py-1.5 text-xs font-medium bg-blue-100 text-blue-700 rounded-lg hover:bg-blue-200">Close</button>
            </div>
          </div>
        ))}
      </div>

      {/* Empty State */}
      {filteredPrograms.length === 0 && (
        <div className="text-center py-12 bg-white rounded-xl shadow-sm border border-gray-100">
          <Calendar className="w-12 h-12 text-gray-300 mx-auto mb-4" />
          <h3 className="text-lg font-medium text-gray-700">No programs found</h3>
          <p className="text-gray-500">Try adjusting your search or create a new program</p>
        </div>
      )}

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl p-6 w-full max-w-lg mx-4 max-h-[90vh] overflow-y-auto">
            <h2 className="text-xl font-bold text-gray-800 mb-4">{editingProgram ? 'Edit Transport Program' : 'Create Transport Program'}</h2>
            <form onSubmit={handleSubmit} noValidate className="border border-gray-200 rounded-xl p-4 space-y-4">
              <h3 className="text-base font-bold text-gray-800">Program Details</h3>
              {!editingProgram && (
                <div>
                  <label className="block text-sm font-semibold text-gray-800 mb-2">Operation *</label>
                  {loadingOperations ? (
                    <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary-500"></div>
                  ) : creatableOperations.length === 0 ? (
                    <p className="text-sm text-gray-500">You are not the transport lead of any operation yet, so you cannot create a program.</p>
                  ) : (
                    <select value={selectedOperationId} onChange={(e) => setSelectedOperationId(e.target.value)} className="w-full px-3 py-3 border border-gray-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-primary-500">
                      <option value="">-- Choose Operation --</option>
                      {creatableOperations.map((op) => (
                        <option key={op.id} value={String(op.id)}>{op.title || op.name}</option>
                      ))}
                    </select>
                  )}
                </div>
              )}
              <div>
                <label className="block text-sm font-semibold text-gray-800 mb-2">Program Name *</label>
                <input type="text" placeholder="e.g., Sunday Service Pickup" value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} className="w-full px-3 py-3 border border-gray-200 rounded-lg bg-gray-50 focus:outline-none focus:ring-2 focus:ring-primary-500" />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-800 mb-2">Venue Name *</label>
                <input type="text" placeholder="e.g., Main Auditorium" value={formData.venue_name} onChange={(e) => setFormData({ ...formData, venue_name: e.target.value })} className="w-full px-3 py-3 border border-gray-200 rounded-lg bg-gray-50 focus:outline-none focus:ring-2 focus:ring-primary-500" />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-800 mb-2">Venue Address *</label>
                <textarea rows={3} placeholder="Enter venue address" value={formData.venue_address} onChange={(e) => setFormData({ ...formData, venue_address: e.target.value })} className="w-full px-3 py-3 border border-gray-200 rounded-lg bg-gray-50 focus:outline-none focus:ring-2 focus:ring-primary-500" />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-800 mb-2">Pickup Window *</label>
                <input type="text" placeholder="e.g., 06:30 - 08:30" value={formData.pickup_window} onChange={(e) => setFormData({ ...formData, pickup_window: e.target.value })} className="w-full px-3 py-3 border border-gray-200 rounded-lg bg-gray-50 focus:outline-none focus:ring-2 focus:ring-primary-500" />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-800 mb-2">Return Window *</label>
                <input type="text" placeholder="e.g., 13:30 - 15:00" value={formData.return_window} onChange={(e) => setFormData({ ...formData, return_window: e.target.value })} className="w-full px-3 py-3 border border-gray-200 rounded-lg bg-gray-50 focus:outline-none focus:ring-2 focus:ring-primary-500" />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-800 mb-2">Program Date (YYYY-MM-DD) *</label>
                <input type="date" value={formData.program_date} onChange={(e) => setFormData({ ...formData, program_date: e.target.value })} className="w-full px-3 py-3 border border-gray-200 rounded-lg bg-gray-50 focus:outline-none focus:ring-2 focus:ring-primary-500" />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-800 mb-2">Notes (Optional)</label>
                <textarea rows={4} placeholder="Add any special coordination notes" value={formData.notes} onChange={(e) => setFormData({ ...formData, notes: e.target.value })} className="w-full px-3 py-3 border border-gray-200 rounded-lg bg-gray-50 focus:outline-none focus:ring-2 focus:ring-primary-500" />
              </div>
              <div className="flex gap-3 pt-2">
                <button type="button" disabled={saving} onClick={() => setShowModal(false)} className="flex-1 py-3 border border-gray-200 bg-white text-gray-800 font-semibold rounded-lg hover:bg-gray-50">Cancel</button>
                <button type="submit" disabled={saving || (!editingProgram && creatableOperations.length === 0)} className="flex-1 py-3 bg-primary-500 text-white font-bold rounded-lg hover:bg-primary-600 disabled:opacity-70">{saving ? 'Saving...' : editingProgram ? 'Update Program' : 'Create Program'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default ProgramsManagement;
