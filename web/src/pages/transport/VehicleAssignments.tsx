import React, { useState, useEffect } from 'react';
import { Plus, Truck, Route } from 'lucide-react';
import { transportApi } from '../../services/api';
import { TransportVehicleAssignment, TransportRoute, TransportFleetVehicle } from '../../types';

interface AssignmentWithRouteName extends TransportVehicleAssignment {
  route_name: string;
}

interface VehicleAssignmentsProps {
  // POST /transport/assignments (createVehicleAssignment) is gated
  // AuthMiddlewareTransportLead only - a Dispatcher hitting it gets a 403,
  // so the create button/modal only renders for a Lead. Dispatcher's real
  // equivalent action is fulfilling a VehicleRequest from the dashboard.
  isLead?: boolean;
}

const VehicleAssignments: React.FC<VehicleAssignmentsProps> = ({ isLead = true }) => {
  const [assignments, setAssignments] = useState<AssignmentWithRouteName[]>([]);
  const [routes, setRoutes] = useState<TransportRoute[]>([]);
  const [vehicles, setVehicles] = useState<TransportFleetVehicle[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [formData, setFormData] = useState({
    route_id: 0,
    vehicle_id: 0,
    is_return_trip: false,
    notes: '',
  });

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      const [routesRes, vehiclesRes] = await Promise.all([
        transportApi.getAllTransportRoutes(),
        transportApi.getAllTransportVehicles(),
      ]);
      if (routesRes.success) setRoutes(routesRes.data || []);
      if (vehiclesRes.success) setVehicles(vehiclesRes.data || []);
      
      // Fetch assignments for each route
      const allAssignments: AssignmentWithRouteName[] = [];
      for (const route of routesRes.data || []) {
        const assignRes = await transportApi.getRouteVehicles(route.id);
        if (assignRes.success) {
          allAssignments.push(...(assignRes.data || []).map((a) => ({ ...a, route_name: route.name })));
        }
      }
      setAssignments(allAssignments);
    } catch (error) {
      console.error('Failed to fetch data:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await transportApi.createVehicleAssignment(formData);
      fetchData();
      setShowModal(false);
      setFormData({ route_id: 0, vehicle_id: 0, is_return_trip: false, notes: '' });
    } catch (error) {
      console.error('Failed to create assignment:', error);
    }
  };

  const handleStatusUpdate = async (id: number, status: string) => {
    try {
      await transportApi.updateVehicleAssignmentStatus(id, { status });
      fetchData();
    } catch (error) {
      console.error('Failed to update status:', error);
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'assigned': return 'bg-gray-100 text-gray-700';
      case 'dispatched': return 'bg-blue-100 text-blue-700';
      case 'arrived_pickup': return 'bg-yellow-100 text-yellow-700';
      case 'loading': return 'bg-orange-100 text-orange-700';
      case 'departed_pickup': return 'bg-purple-100 text-purple-700';
      case 'arrived_venue': return 'bg-green-100 text-green-700';
      case 'return_loading': return 'bg-pink-100 text-pink-700';
      case 'return_departed': return 'bg-indigo-100 text-indigo-700';
      case 'return_completed': return 'bg-teal-100 text-teal-700';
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
          <h1 className="text-2xl font-bold text-gray-800">Vehicle Assignments</h1>
          <p className="text-gray-600">Assign vehicles to routes and track status</p>
        </div>
        {isLead && (
          <button
            onClick={() => setShowModal(true)}
            className="flex items-center space-x-2 px-4 py-2 bg-primary-500 text-white rounded-lg hover:bg-primary-600 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>New Assignment</span>
          </button>
        )}
      </div>

      {/* Assignments Table */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50 border-b border-gray-100">
              <tr>
                <th className="text-left px-6 py-4 text-sm font-medium text-gray-500">Route</th>
                <th className="text-left px-6 py-4 text-sm font-medium text-gray-500">Vehicle</th>
                <th className="text-left px-6 py-4 text-sm font-medium text-gray-500">Type</th>
                <th className="text-left px-6 py-4 text-sm font-medium text-gray-500">Status</th>
                <th className="text-left px-6 py-4 text-sm font-medium text-gray-500">Notes</th>
                <th className="text-left px-6 py-4 text-sm font-medium text-gray-500">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {assignments.map((assignment) => (
                <tr key={assignment.id} className="hover:bg-gray-50">
                  <td className="px-6 py-4">
                    <div className="flex items-center space-x-2">
                      <Route className="w-4 h-4 text-gray-400" />
                      <span className="font-medium text-gray-700">{assignment.route_name}</span>
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <div className="flex items-center space-x-2">
                      <Truck className="w-4 h-4 text-gray-400" />
                      <span className="text-gray-700">{assignment.vehicle_plate_number || 'Unknown'}</span>
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <span className={`px-2 py-1 rounded text-xs font-medium ${assignment.is_return_trip ? 'bg-orange-100 text-orange-700' : 'bg-blue-100 text-blue-700'}`}>
                      {assignment.is_return_trip ? 'Return' : 'Pickup'}
                    </span>
                  </td>
                  <td className="px-6 py-4">
                    <span className={`px-3 py-1 rounded-full text-xs font-medium ${getStatusColor(assignment.status)}`}>
                      {assignment.status.replace(/_/g, ' ')}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-sm text-gray-500">{assignment.notes || '-'}</td>
                  <td className="px-6 py-4">
                    <div className="flex items-center space-x-1">
                      {['dispatched', 'arrived_pickup', 'loading', 'departed_pickup', 'arrived_venue'].map((status) => (
                        <button
                          key={status}
                          onClick={() => handleStatusUpdate(assignment.id, status)}
                          className="px-2 py-1 text-xs bg-gray-100 hover:bg-gray-200 rounded text-gray-600"
                          title={status.replace(/_/g, ' ')}
                        >
                          {status.split('_')[0]}
                        </button>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Empty State */}
      {assignments.length === 0 && (
        <div className="text-center py-12 bg-white rounded-xl shadow-sm border border-gray-100">
          <Truck className="w-12 h-12 text-gray-300 mx-auto mb-4" />
          <h3 className="text-lg font-medium text-gray-700">No assignments found</h3>
          <p className="text-gray-500">Create a new vehicle assignment to get started</p>
        </div>
      )}

      {/* Modal */}
      {isLead && showModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl p-6 w-full max-w-md mx-4 max-h-[90vh] overflow-y-auto">
            <h2 className="text-xl font-bold text-gray-800 mb-6">New Vehicle Assignment</h2>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Route</label>
                <select
                  required
                  value={formData.route_id}
                  onChange={(e) => setFormData({ ...formData, route_id: parseInt(e.target.value) })}
                  className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                >
                  <option value={0}>Select a route</option>
                  {routes.map((route) => (
                    <option key={route.id} value={route.id}>{route.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Vehicle</label>
                <select
                  required
                  value={formData.vehicle_id}
                  onChange={(e) => setFormData({ ...formData, vehicle_id: parseInt(e.target.value) })}
                  className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                >
                  <option value={0}>Select a vehicle</option>
                  {vehicles.filter(v => v.is_active).map((vehicle) => (
                    <option key={vehicle.id} value={vehicle.id}>
                      {vehicle.plate_number} - {vehicle.vehicle_type} ({vehicle.capacity} seats)
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center space-x-2">
                <input
                  type="checkbox"
                  id="is_return_trip"
                  checked={formData.is_return_trip}
                  onChange={(e) => setFormData({ ...formData, is_return_trip: e.target.checked })}
                  className="w-4 h-4 text-primary-500 rounded"
                />
                <label htmlFor="is_return_trip" className="text-sm text-gray-700">This is a return trip assignment</label>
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
                  Create Assignment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default VehicleAssignments;
