import React, { useState, useEffect, useMemo } from 'react';
import { Plus, Truck, Route, Search, Phone, AlertTriangle, ChevronRight, ChevronDown } from 'lucide-react';
import { transportApi } from '../../services/api';
import { TransportVehicleAssignment, TransportRoute, TransportFleetVehicle, RouteDetailView } from '../../types';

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

const formatRouteCode = (id?: number) => `KSF-${String(id || 0).padStart(4, '0')}`;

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

  // Phone's per-route "Assign Vehicle" screen state.
  const [selectedRouteId, setSelectedRouteId] = useState(0);
  const [routeDetail, setRouteDetail] = useState<RouteDetailView | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<'available' | 'limited'>('available');
  const [isAssigning, setIsAssigning] = useState(false);
  const [isRequestingHelp, setIsRequestingHelp] = useState(false);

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
      setSelectedRouteId((current) => current || (routesRes.data || [])[0]?.id || 0);
    } catch (error) {
      console.error('Failed to fetch data:', error);
    } finally {
      setLoading(false);
    }
  };

  const fetchRouteDetail = async (routeId: number) => {
    if (!routeId) {
      setRouteDetail(null);
      return;
    }
    setRouteLoading(true);
    try {
      const res = await transportApi.getTransportRouteById(routeId);
      setRouteDetail(res.success ? res.data : null);
    } catch (error) {
      console.error('Failed to fetch route:', error);
      setRouteDetail(null);
    } finally {
      setRouteLoading(false);
    }
  };

  useEffect(() => {
    fetchRouteDetail(selectedRouteId);
  }, [selectedRouteId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await transportApi.createVehicleAssignment(formData);
      fetchData();
      fetchRouteDetail(selectedRouteId);
      setShowModal(false);
      setFormData({ route_id: 0, vehicle_id: 0, is_return_trip: false, notes: '' });
    } catch (error) {
      console.error('Failed to create assignment:', error);
      alert('Assignment failed: Unable to assign this vehicle right now.');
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

  const handleAssignVehicle = async (vehicleId: number) => {
    setIsAssigning(true);
    try {
      await transportApi.createVehicleAssignment({
        route_id: selectedRouteId,
        vehicle_id: vehicleId,
        is_return_trip: false,
        notes: 'Assigned from dispatcher vehicle assignment screen',
      });
      await Promise.all([fetchData(), fetchRouteDetail(selectedRouteId)]);
    } catch (error: any) {
      console.error('Failed to assign vehicle:', error);
      alert(`Assignment failed: ${error?.message || 'Unable to assign this vehicle right now.'}`);
    } finally {
      setIsAssigning(false);
    }
  };

  const handleCallDriver = (vehicle: TransportFleetVehicle) => {
    const name = vehicle.driver_name || `Driver for ${vehicle.plate_number}`;
    alert(vehicle.driver_phone ? `Driver contact: ${name}\n${vehicle.driver_phone}` : `Driver contact: ${name}`);
  };

  const route = routeDetail?.route;
  const coordinator = routeDetail?.coordinator;
  const routeAssignments = useMemo(() => assignments.filter((a) => a.route_id === selectedRouteId), [assignments, selectedRouteId]);
  const assignedVehicleIds = useMemo(() => new Set(routeAssignments.map((a) => a.vehicle_id)), [routeAssignments]);
  const totalAssignedSeats = useMemo(
    () =>
      routeAssignments.reduce(
        (sum, a) => sum + (a.vehicle?.capacity || vehicles.find((v) => v.id === a.vehicle_id)?.capacity || 0),
        0
      ),
    [routeAssignments, vehicles]
  );
  const confirmedCount = routeDetail?.latest_confirmed_count || 0;
  // Positive = shortage (more confirmed riders than assigned seats),
  // negative = spare seats.
  const seatShortfall = confirmedCount - totalAssignedSeats;

  const handleRequestHelp = async () => {
    if (!route) return;
    setIsRequestingHelp(true);
    try {
      await transportApi.createTransportAlert({
        type: 'vehicle_delay',
        severity: seatShortfall > 0 ? 'high' : 'medium',
        title: `Dispatch support requested — ${route.name}`,
        description:
          seatShortfall > 0
            ? `Route is ${seatShortfall} seats short (${confirmedCount}/${totalAssignedSeats} riders).`
            : 'Coordinator flagged this route for dispatch support.',
        route_id: route.id,
        program_id: route.program_id,
      });
      alert('Dispatch help requested: This route has been flagged for dispatch support.');
    } catch (error) {
      console.error('Failed to request dispatch help:', error);
      alert('Error: Failed to send the request. Please try again.');
    } finally {
      setIsRequestingHelp(false);
    }
  };

  const filteredVehicles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return vehicles
      .filter((v) => v.is_active)
      .filter((v) => (activeTab === 'available' ? v.capacity >= 20 : v.capacity < 20))
      .filter((v) => {
        if (!q) return true;
        return [v.plate_number, v.driver_name || '', v.vehicle_type, v.make || '', v.model || '']
          .join(' ')
          .toLowerCase()
          .includes(q);
      });
  }, [activeTab, searchQuery, vehicles]);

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
          <h1 className="text-2xl font-bold text-gray-800">Assign Vehicle</h1>
          <p className="text-gray-600">{route?.name || 'Assign vehicles to routes and track status'}</p>
        </div>
        <div className="flex items-center gap-3">
          <select
            value={selectedRouteId}
            onChange={(e) => setSelectedRouteId(parseInt(e.target.value))}
            aria-label="Route"
            className="px-4 py-2 border border-gray-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-primary-500"
          >
            {routes.length === 0 && <option value={0}>No routes</option>}
            {routes.map((r) => (
              <option key={r.id} value={r.id}>{formatRouteCode(r.id)} {r.name}</option>
            ))}
          </select>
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
      </div>

      {/* Per-route assignment (phone's Assign Vehicle screen) */}
      {routeLoading ? (
        <div className="flex items-center justify-center py-12">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-primary-500"></div>
        </div>
      ) : !route ? (
        <div className="text-center py-12 bg-white rounded-xl shadow-sm border border-gray-100">
          <p className="text-gray-500">Route not found.</p>
        </div>
      ) : (
        <div className="space-y-4">
          <div>
            <h2 className="text-base font-bold text-gray-800">
              {formatRouteCode(route.id)} {route.name} - Assign Vehicle(s)
            </h2>
            <p className="text-xs text-gray-500">{route.meeting_point_address}</p>
          </div>

          <div className="bg-white rounded-xl border border-gray-100 p-3">
            <div className="flex items-center justify-between gap-3 mb-1.5">
              <p className="flex-1 text-sm font-bold text-amber-600">
                {seatShortfall > 0 ? `${seatShortfall} Over Capacity` : `${Math.abs(seatShortfall)} Spare Seats`} | {confirmedCount}/{totalAssignedSeats} Riders
              </p>
              {seatShortfall > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-700">SHORTAGE</span>
              )}
            </div>
            <p className="text-xs text-gray-500">
              Coordinator {coordinator ? `${coordinator.firstname} ${coordinator.lastname}` : 'Not Assigned'}
            </p>
          </div>

          <div className="flex items-center justify-between">
            <h3 className="text-[15px] font-bold text-gray-800">Assign Vehicle(s)</h3>
            <ChevronDown className="w-[18px] h-[18px] text-gray-400" />
          </div>

          <div className="flex gap-2">
            <button
              onClick={() => setActiveTab('available')}
              aria-label="Show large vehicles, 20 or more seats"
              className={`px-3.5 py-2 rounded-lg border text-xs font-bold ${activeTab === 'available' ? 'bg-primary-500 border-primary-500 text-white' : 'bg-white border-gray-200 text-gray-500'}`}
            >
              LARGE (20+ SEATS)
            </button>
            <button
              onClick={() => setActiveTab('limited')}
              aria-label="Show small vehicles, under 20 seats"
              className={`px-3.5 py-2 rounded-lg border text-xs font-bold ${activeTab === 'limited' ? 'bg-primary-500 border-primary-500 text-white' : 'bg-white border-gray-200 text-gray-500'}`}
            >
              SMALL (UNDER 20)
            </button>
          </div>

          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-[18px] h-[18px] text-gray-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by ID, Driver, or Type..."
              className="w-full pl-10 pr-4 py-3 bg-white border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
          </div>

          <div className="space-y-2.5">
            {filteredVehicles.length ? (
              filteredVehicles.map((vehicle) => {
                const isAssigned = assignedVehicleIds.has(vehicle.id);
                return (
                  <div key={vehicle.id} className="flex items-start gap-3 bg-white rounded-xl border border-gray-100 p-3">
                    <div className="min-w-[30px] h-[30px] rounded-full flex items-center justify-center text-[11px] font-extrabold text-blue-600">
                      {vehicle.id}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold text-gray-800 mb-1">
                        {vehicle.driver_name || 'No Driver'} · {vehicle.plate_number}
                      </p>
                      <p className="text-xs text-gray-500">{vehicle.make} {vehicle.model} {vehicle.vehicle_type}</p>
                      <p className="text-xs text-gray-500">{vehicle.capacity} seats</p>
                    </div>
                    <div className="flex flex-col items-end gap-2">
                      {isLead && (
                        <button
                          disabled={isAssigned || isAssigning}
                          onClick={() => handleAssignVehicle(vehicle.id)}
                          aria-label={isAssigned ? `${vehicle.plate_number} already assigned` : `Assign vehicle ${vehicle.plate_number}`}
                          className={`min-w-[88px] px-3.5 py-2 rounded-lg text-xs font-extrabold ${isAssigned ? 'bg-gray-100 text-gray-500' : 'bg-primary-500 text-white hover:bg-primary-600'}`}
                        >
                          {isAssigned ? 'Assigned' : 'ASSIGN'}
                        </button>
                      )}
                      <button
                        onClick={() => handleCallDriver(vehicle)}
                        aria-label={`Driver info for ${vehicle.driver_name || vehicle.plate_number}`}
                        className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-gray-100 text-[10px] font-bold text-gray-500"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        DRIVER INFO
                      </button>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="bg-white rounded-xl border border-gray-100 p-4 text-center">
                <p className="text-[13px] text-gray-500">No vehicles match the current filter.</p>
              </div>
            )}
          </div>

          <button
            onClick={handleRequestHelp}
            disabled={isRequestingHelp}
            aria-label={isRequestingHelp ? 'Sending dispatch help request' : 'Request Dispatch Help'}
            className="w-full flex items-center justify-between rounded-xl bg-white border border-red-500 p-3.5 text-red-600 font-bold text-sm"
          >
            <span className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4" />
              {isRequestingHelp ? 'Sending…' : 'Request Dispatch Help'}
            </span>
            <ChevronRight className="w-[18px] h-[18px]" />
          </button>
        </div>
      )}

      {/* All assignments (web extra: status tracking across every route) */}
      <h2 className="text-lg font-bold text-gray-800 pt-2">Vehicle Assignments</h2>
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
                  {routes.map((r) => (
                    <option key={r.id} value={r.id}>{r.name}</option>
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
