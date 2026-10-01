import React, { useState, useEffect } from 'react';
import { Plus, Search, Edit, Trash2, Users, MapPin, Clock, ChevronRight } from 'lucide-react';
import { transportApi } from '../../services/api';
import { TransportRoute, TransportProgram } from '../../types';
import RouteDetail from './RouteDetail';

const RoutesManagement: React.FC = () => {
  const [routes, setRoutes] = useState<TransportRoute[]>([]);
  const [programs, setPrograms] = useState<TransportProgram[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [programFilter, setProgramFilter] = useState<string>('');
  const [showModal, setShowModal] = useState(false);
  const [editingRoute, setEditingRoute] = useState<TransportRoute | null>(null);
  const [selectedRouteId, setSelectedRouteId] = useState<number | null>(null);
  const [formData, setFormData] = useState({
    name: '',
    program_id: 0,
    meeting_point_address: '',
    meeting_point_lat: 0,
    meeting_point_lng: 0,
    pickup_time_window: '',
    expected_attendance: 0,
    estimated_arrival: '',
    notes: '',
  });

  useEffect(() => {
    fetchRoutes();
    fetchPrograms();
  }, []);

  const fetchRoutes = async () => {
    try {
      const response = await transportApi.getAllTransportRoutes();
      if (response.success) {
        setRoutes(response.data || []);
      }
    } catch (error) {
      console.error('Failed to fetch routes:', error);
    } finally {
      setLoading(false);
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
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingRoute) {
        await transportApi.updateTransportRoute(editingRoute.id, formData);
      } else {
        await transportApi.createTransportRoute(formData);
      }
      fetchRoutes();
      setShowModal(false);
      resetForm();
    } catch (error) {
      console.error('Failed to save route:', error);
    }
  };

  const handleDelete = async (id: number) => {
    if (window.confirm('Are you sure you want to delete this route?')) {
      try {
        await transportApi.deleteTransportRoute(id);
        fetchRoutes();
      } catch (error) {
        console.error('Failed to delete route:', error);
      }
    }
  };

  const resetForm = () => {
    setFormData({
      name: '',
      program_id: 0,
      meeting_point_address: '',
      meeting_point_lat: 0,
      meeting_point_lng: 0,
      pickup_time_window: '',
      expected_attendance: 0,
      estimated_arrival: '',
      notes: '',
    });
    setEditingRoute(null);
  };

  const openEditModal = (route: TransportRoute) => {
    setEditingRoute(route);
    setFormData({
      name: route.name,
      program_id: route.program_id,
      meeting_point_address: route.meeting_point_address,
      meeting_point_lat: route.meeting_point_lat,
      meeting_point_lng: route.meeting_point_lng,
      pickup_time_window: route.pickup_time_window,
      expected_attendance: route.expected_attendance,
      estimated_arrival: route.estimated_arrival || '',
      notes: route.notes || '',
    });
    setShowModal(true);
  };

  const filteredRoutes = routes
    .filter(route =>
      route.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      route.meeting_point_address.toLowerCase().includes(searchTerm.toLowerCase())
    )
    .filter(route => !programFilter || route.program_id === Number(programFilter));

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'planned': return 'bg-gray-100 text-gray-700';
      case 'active': return 'bg-green-100 text-green-700';
      case 'pickup_done': return 'bg-blue-100 text-blue-700';
      case 'return': return 'bg-orange-100 text-orange-700';
      case 'completed': return 'bg-teal-100 text-teal-700';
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

  if (selectedRouteId !== null) {
    return <RouteDetail routeId={selectedRouteId} onBack={() => { setSelectedRouteId(null); fetchRoutes(); }} />;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Route Management</h1>
          <p className="text-gray-600">Manage transport routes and coordinators</p>
        </div>
        <button
          onClick={() => { resetForm(); setShowModal(true); }}
          className="flex items-center space-x-2 px-4 py-2 bg-primary-500 text-white rounded-lg hover:bg-primary-600 transition-colors"
        >
          <Plus className="w-4 h-4" />
          <span>New Route</span>
        </button>
      </div>

      {/* Search & Filter */}
      <div className="flex items-center space-x-4 bg-white p-4 rounded-lg shadow-sm border border-gray-100">
        <div className="flex-1 relative">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-gray-400" />
          <input
            type="text"
            placeholder="Search routes..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
          />
        </div>
        <select
          value={programFilter}
          onChange={(e) => setProgramFilter(e.target.value)}
          className="px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
        >
          <option value="">All Programs</option>
          {programs.map((prog) => (
            <option key={prog.id} value={prog.id}>{prog.name}</option>
          ))}
        </select>
      </div>

      {/* Routes Table */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50 border-b border-gray-100">
              <tr>
                <th className="text-left px-6 py-4 text-sm font-medium text-gray-500">Route</th>
                <th className="text-left px-6 py-4 text-sm font-medium text-gray-500">Meeting Point</th>
                <th className="text-left px-6 py-4 text-sm font-medium text-gray-500">Time Window</th>
                <th className="text-left px-6 py-4 text-sm font-medium text-gray-500">Attendance</th>
                <th className="text-left px-6 py-4 text-sm font-medium text-gray-500">Status</th>
                <th className="text-left px-6 py-4 text-sm font-medium text-gray-500">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filteredRoutes.map((route) => (
                <tr
                  key={route.id}
                  className="hover:bg-gray-50 cursor-pointer"
                  onClick={() => setSelectedRouteId(route.id)}
                >
                  <td className="px-6 py-4">
                    <div className="font-medium text-gray-800">{route.name}</div>
                    <div className="text-sm text-gray-500">
                      {programs.find(p => p.id === route.program_id)?.name || 'Unknown Program'}
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <div className="flex items-center space-x-2 text-gray-600">
                      <MapPin className="w-4 h-4 text-gray-400" />
                      <span className="text-sm">{route.meeting_point_address}</span>
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <div className="flex items-center space-x-2 text-gray-600">
                      <Clock className="w-4 h-4 text-gray-400" />
                      <span>{route.pickup_time_window}</span>
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <div className="flex items-center space-x-2 text-gray-600">
                      <Users className="w-4 h-4 text-gray-400" />
                      <span>{route.expected_attendance}</span>
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <span className={`px-3 py-1 rounded-full text-xs font-medium ${getStatusColor(route.status)}`}>
                      {route.status.replace('_', ' ')}
                    </span>
                  </td>
                  <td className="px-6 py-4">
                    <div className="flex items-center space-x-2">
                      <button
                        onClick={(e) => { e.stopPropagation(); openEditModal(route); }}
                        className="p-2 text-gray-400 hover:text-primary-500 hover:bg-gray-50 rounded-lg"
                      >
                        <Edit className="w-4 h-4" />
                      </button>
                      <button
                        onClick={(e) => { e.stopPropagation(); handleDelete(route.id); }}
                        className="p-2 text-gray-400 hover:text-red-500 hover:bg-gray-50 rounded-lg"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={(e) => { e.stopPropagation(); setSelectedRouteId(route.id); }}
                        className="p-2 text-gray-400 hover:text-primary-500 hover:bg-gray-50 rounded-lg"
                        title="Manage route"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Empty State */}
      {filteredRoutes.length === 0 && (
        <div className="text-center py-12 bg-white rounded-xl shadow-sm border border-gray-100">
          <MapPin className="w-12 h-12 text-gray-300 mx-auto mb-4" />
          <h3 className="text-lg font-medium text-gray-700">No routes found</h3>
          <p className="text-gray-500">Try adjusting your search or create a new route</p>
        </div>
      )}

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl p-6 w-full max-w-lg mx-4 max-h-[90vh] overflow-y-auto">
            <h2 className="text-xl font-bold text-gray-800 mb-6">
              {editingRoute ? 'Edit Route' : 'New Transport Route'}
            </h2>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Route Name</label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>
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
                <label className="block text-sm font-medium text-gray-700 mb-1">Meeting Point Address</label>
                <input
                  type="text"
                  required
                  value={formData.meeting_point_address}
                  onChange={(e) => setFormData({ ...formData, meeting_point_address: e.target.value })}
                  className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Latitude</label>
                  <input
                    type="number"
                    step="any"
                    inputMode="decimal"
                    value={formData.meeting_point_lat}
                    onChange={(e) => setFormData({ ...formData, meeting_point_lat: parseFloat(e.target.value) })}
                    className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Longitude</label>
                  <input
                    type="number"
                    step="any"
                    inputMode="decimal"
                    value={formData.meeting_point_lng}
                    onChange={(e) => setFormData({ ...formData, meeting_point_lng: parseFloat(e.target.value) })}
                    className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Pickup Time Window</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g., 08:00-09:00"
                    value={formData.pickup_time_window}
                    onChange={(e) => setFormData({ ...formData, pickup_time_window: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Expected Attendance</label>
                  <input
                    type="number"
                    inputMode="numeric"
                    required
                    min="0"
                    value={formData.expected_attendance}
                    onChange={(e) => setFormData({ ...formData, expected_attendance: parseInt(e.target.value) })}
                    className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                  />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Estimated Arrival at Venue</label>
                <input
                  type="text"
                  placeholder="e.g., 09:30"
                  value={formData.estimated_arrival}
                  onChange={(e) => setFormData({ ...formData, estimated_arrival: e.target.value })}
                  className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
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
                  {editingRoute ? 'Update' : 'Create'} Route
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default RoutesManagement;
