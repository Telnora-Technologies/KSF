import React, { useState, useEffect, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Plus, Search, Edit, Trash2, Bus, AlertTriangle, ChevronRight } from 'lucide-react';
import { transportApi, chatApi } from '../../services/api';
import { useAuth } from '../../hooks/useAuth';
import { getDispatcherId } from '../../utils/transportDispatcher';
import {
  TransportFleetVehicle,
  TransportProgram,
  TransportRoute,
  TransportTeamGroup,
  TransportVehicleAssignment,
} from '../../types';
import VehicleDetail from './VehicleDetail';

type BadgeType = 'error' | 'warning' | 'info' | 'success' | 'neutral';

const BADGE_CLASSES: Record<BadgeType, string> = {
  error: 'bg-red-100 text-red-700',
  warning: 'bg-yellow-100 text-yellow-700',
  info: 'bg-blue-100 text-blue-700',
  success: 'bg-green-100 text-green-700',
  neutral: 'bg-gray-100 text-gray-600',
};

const StatusBadge: React.FC<{ label: string; type: BadgeType }> = ({ label, type }) => (
  <span className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-bold ${BADGE_CLASSES[type]}`}>{label}</span>
);

const STATUS_LABELS: Record<string, string> = {
  assigned: 'Assigned',
  dispatched: 'Dispatched',
  arrived_pickup: 'At Pickup',
  loading: 'Loading',
  departed_pickup: 'En Route',
  arrived_venue: 'At Venue',
  return_loading: 'Loading (Return)',
  return_departed: 'Returning',
  return_completed: 'Trip Complete',
};

const VEHICLE_TYPES = ['bus', 'van', 'car'] as const;

const emptyForm = {
  plate_number: '',
  vehicle_type: 'bus' as 'bus' | 'van' | 'car',
  make: '',
  model: '',
  year: '',
  color: '',
  capacity: '',
  driver_name: '',
  driver_phone: '',
  notes: '',
};

const inputClass =
  'w-full px-3 py-3 bg-white border border-gray-200 rounded-[10px] text-sm focus:outline-none focus:ring-2 focus:ring-primary-500';
const labelClass = 'block text-xs font-semibold text-gray-500 mt-2.5 mb-1.5';

const FleetManagement: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const basePath = location.pathname;
  // Same rule as the phone's canManageFleet: only the Transport Lead manages the fleet.
  const canManageFleet = user?.selectedRole !== 'transport_dispatcher';

  const [vehicles, setVehicles] = useState<TransportFleetVehicle[]>([]);
  const [programs, setPrograms] = useState<TransportProgram[]>([]);
  const [routes, setRoutes] = useState<TransportRoute[]>([]);
  const [assignments, setAssignments] = useState<TransportVehicleAssignment[]>([]);
  const [team, setTeam] = useState<TransportTeamGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState<TransportFleetVehicle | null>(null);
  const [selectedVehicleId, setSelectedVehicleId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [formData, setFormData] = useState(emptyForm);

  const activeProgram = useMemo(() => programs.find((p) => p.status === 'pickup_active'), [programs]);

  const fetchVehicles = async () => {
    try {
      const response = await transportApi.getAllTransportVehicles();
      if (response.success) {
        setVehicles(response.data || []);
      }
    } catch (error) {
      console.error('Failed to fetch vehicles:', error);
    }
  };

  useEffect(() => {
    const load = async () => {
      try {
        const [programsRes, teamRes] = await Promise.all([
          transportApi.getAllTransportPrograms(),
          transportApi.getMyTransportTeam().catch(() => null),
          fetchVehicles(),
        ]);
        if (programsRes.success) setPrograms(programsRes.data || []);
        if (teamRes?.success) setTeam(teamRes.data || []);
      } catch (error) {
        console.error('Failed to load fleet overview:', error);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  // Routes and assignments of the active pickup program - the real link
  // between a vehicle and the route it is on (same as the phone).
  useEffect(() => {
    if (!activeProgram) {
      setRoutes([]);
      setAssignments([]);
      return;
    }
    transportApi
      .getTransportRoutesByProgram(activeProgram.id)
      .then((res) => res.success && setRoutes(res.data || []))
      .catch((error) => console.error('Failed to fetch routes:', error));
    transportApi
      .getProgramVehicleAssignments(activeProgram.id)
      .then((res) => res.success && setAssignments(res.data || []))
      .catch((error) => console.error('Failed to fetch vehicle assignments:', error));
  }, [activeProgram]);

  const assignmentByVehicleId = useMemo(() => {
    const map = new Map<number, TransportVehicleAssignment>();
    for (const assignment of assignments) {
      if (assignment.status !== 'return_completed') {
        map.set(assignment.vehicle_id, assignment);
      }
    }
    return map;
  }, [assignments]);

  const routeById = useMemo(() => new Map(routes.map((route) => [route.id, route])), [routes]);

  const activeFleet = useMemo(() => vehicles.filter((v) => v.is_active), [vehicles]);

  // A vehicle is "flagged" when it is on a route that is actually short on seats.
  const isFlagged = (vehicle: TransportFleetVehicle) => {
    const assignment = assignmentByVehicleId.get(vehicle.id);
    const route = assignment ? routeById.get(assignment.route_id) : undefined;
    return !!route && (route.capacity_gap ?? 0) < 0;
  };

  const flaggedCount = activeFleet.filter(isFlagged).length;
  const idleCount = activeFleet.filter((v) => !assignmentByVehicleId.has(v.id)).length;
  const shortageCount = routes.filter((route) => (route.capacity_gap ?? 0) < 0).length;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const canSubmit =
      formData.plate_number.trim().length > 0 &&
      formData.make.trim().length > 0 &&
      formData.model.trim().length > 0 &&
      Number(formData.capacity) > 0;
    if (!canSubmit) {
      alert('Missing details\n\nPlate number, make, model and a capacity greater than 0 are required.');
      return;
    }
    const payload: Partial<TransportFleetVehicle> = {
      plate_number: formData.plate_number.trim(),
      vehicle_type: formData.vehicle_type,
      make: formData.make.trim(),
      model: formData.model.trim(),
      color: formData.color.trim() || undefined,
      capacity: Number(formData.capacity),
      driver_name: formData.driver_name.trim() || undefined,
      driver_phone: formData.driver_phone.trim() || undefined,
      notes: formData.notes.trim() || undefined,
    };
    if (formData.year) payload.year = parseInt(formData.year);
    setSaving(true);
    try {
      if (editingVehicle) {
        await transportApi.updateTransportVehicle(editingVehicle.id, payload);
      } else {
        await transportApi.createTransportVehicle(payload);
        alert(`Vehicle added\n\n${payload.plate_number} has been added to the fleet.`);
      }
      await fetchVehicles();
      setShowModal(false);
      resetForm();
    } catch (error: unknown) {
      console.error('Failed to save vehicle:', error);
      const message = error instanceof Error && error.message ? error.message : 'Please try again.';
      alert(`${editingVehicle ? 'Could not update vehicle' : 'Could not add vehicle'}\n\n${message}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (window.confirm('Are you sure you want to delete this vehicle?')) {
      try {
        await transportApi.deleteTransportVehicle(id);
        fetchVehicles();
      } catch (error) {
        console.error('Failed to delete vehicle:', error);
      }
    }
  };

  const resetForm = () => {
    setFormData(emptyForm);
    setEditingVehicle(null);
  };

  const openEditModal = (vehicle: TransportFleetVehicle) => {
    setEditingVehicle(vehicle);
    setFormData({
      plate_number: vehicle.plate_number,
      vehicle_type: vehicle.vehicle_type,
      make: vehicle.make || '',
      model: vehicle.model || '',
      year: vehicle.year ? String(vehicle.year) : '',
      color: vehicle.color || '',
      capacity: String(vehicle.capacity),
      driver_name: vehicle.driver_name || '',
      driver_phone: vehicle.driver_phone || '',
      notes: vehicle.notes || '',
    });
    setShowModal(true);
  };

  // Opens (creating if needed) the direct chat with this program's dispatcher,
  // then Team Chat - same as the Transport dashboard's button.
  const handleMessageDispatcher = async () => {
    const dispatcherId = getDispatcherId(team, activeProgram);
    if (dispatcherId) {
      try {
        await chatApi.createDirectChat(dispatcherId);
      } catch (error) {
        console.error('Failed to open chat with dispatcher:', error);
      }
    }
    navigate(`${basePath}?page=chat`);
  };

  const term = searchTerm.toLowerCase();
  const filteredVehicles = vehicles
    .filter((v) => showInactive || v.is_active)
    .filter(
      (vehicle) =>
        vehicle.plate_number.toLowerCase().includes(term) ||
        vehicle.make?.toLowerCase().includes(term) ||
        vehicle.model?.toLowerCase().includes(term) ||
        vehicle.driver_name?.toLowerCase().includes(term)
    );

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-500"></div>
      </div>
    );
  }

  if (selectedVehicleId !== null) {
    return <VehicleDetail vehicleId={selectedVehicleId} onBack={() => { setSelectedVehicleId(null); fetchVehicles(); }} />;
  }

  const firstRoute = routes[0];

  return (
    <div className="space-y-4">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-gray-800">Fleet Overview</h1>
        <p className="text-gray-600">{activeProgram?.name || ''}</p>
      </div>

      <div className="space-y-1">
        {activeProgram ? (
          <>
            <p className="text-base font-bold text-gray-800">
              {firstRoute?.name || 'Fleet'}{firstRoute ? ` ${firstRoute.meeting_point_address}` : ''}
            </p>
            <p className="text-xs text-gray-500">
              {activeProgram.name}{firstRoute?.pickup_time_window ? ` · ${firstRoute.pickup_time_window}` : ''}
            </p>
          </>
        ) : (
          <>
            <p className="text-base font-bold text-gray-800">Fleet</p>
            <p className="text-xs text-gray-500">No active pickup program right now</p>
          </>
        )}
      </div>

      {/* Total fleet card */}
      <div className="bg-white rounded-2xl border border-gray-200 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-[15px] font-bold text-gray-800">Total Fleet: {activeFleet.length} Vehicles</h2>
          {shortageCount > 0 && <StatusBadge label="SHORTAGE" type="warning" />}
        </div>
        {canManageFleet && (
          <button
            onClick={() => { resetForm(); setShowModal(true); }}
            data-tour="trn.add_vehicle_button"
            className="flex items-center gap-1.5 px-3 py-2 bg-primary-500 text-white rounded-lg text-xs font-bold hover:bg-primary-600 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Add Vehicle</span>
          </button>
        )}
        <div className="flex flex-wrap gap-2">
          <StatusBadge label={`${activeFleet.length} Active`} type="info" />
          <StatusBadge label={`${idleCount} Idle`} type="neutral" />
          <StatusBadge label={`${flaggedCount} Flagged`} type="error" />
          <StatusBadge label={`${flaggedCount} Under Pressure`} type="warning" />
        </div>
      </div>

      {shortageCount > 0 && (
        <div className="bg-white rounded-2xl border border-gray-200 p-3.5 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-yellow-500" />
              <span className="text-sm font-bold text-gray-800">Fleet-Priority Alert</span>
            </div>
            <ChevronRight className="w-4 h-4 text-gray-400" />
          </div>
          <p className="text-[13px] font-bold text-yellow-600">
            {shortageCount} SHORTAGE{shortageCount > 1 ? 'S' : ''} · LIMITED VEHICLE AVAILABILITY
          </p>
        </div>
      )}

      {/* Search + filter (web only) */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 bg-white p-3 rounded-lg shadow-sm border border-gray-100">
        <div className="flex-1 relative">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-gray-400" />
          <input
            type="text"
            placeholder="Search vehicles by plate, make, model or driver..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
          />
        </div>
        <label className="flex items-center gap-2 text-sm text-gray-600">
          <input
            type="checkbox"
            checked={showInactive}
            onChange={(e) => setShowInactive(e.target.checked)}
            className="w-4 h-4 rounded"
          />
          <span>Show inactive</span>
        </label>
      </div>

      {/* Fleet Utilization */}
      <div className="space-y-2.5">
        <h2 data-tour="trn.fleet_utilization" className="text-base font-bold text-gray-800">Fleet Utilization</h2>
        {filteredVehicles.map((vehicle) => {
          const assignment = assignmentByVehicleId.get(vehicle.id);
          const route = assignment ? routeById.get(assignment.route_id) : undefined;
          const flagged = isFlagged(vehicle);
          const pressureLabel = assignment ? STATUS_LABELS[assignment.status] || assignment.status : 'Idle';

          return (
            <div
              key={vehicle.id}
              className="bg-white rounded-[14px] border border-gray-200 p-3 flex gap-2.5 cursor-pointer hover:shadow-md transition-shadow"
              onClick={() => setSelectedVehicleId(vehicle.id)}
            >
              <div className="w-8 h-8 rounded-full bg-gray-50 flex items-center justify-center flex-shrink-0">
                <Bus className="w-4 h-4 text-blue-500" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <p className="flex-1 text-[13px] font-bold text-gray-800 truncate">{route?.name || vehicle.make || vehicle.plate_number}</p>
                  <StatusBadge label={pressureLabel} type={flagged ? 'warning' : 'success'} />
                </div>
                <p className="text-[11px] text-gray-500 mb-0.5">
                  {vehicle.plate_number} · {route ? `${route.name} · ${vehicle.capacity} seats` : `${vehicle.capacity} seats · not currently assigned`}
                  {!vehicle.is_active && ' · inactive'}
                </p>
                <p className="text-[11px] text-gray-500 mb-0.5">
                  {vehicle.driver_name || 'Driver pending'}{vehicle.driver_phone ? ` · ${vehicle.driver_phone}` : ''} · {vehicle.make} {vehicle.model}
                </p>
              </div>
              {canManageFleet && (
                <div className="flex items-center space-x-1 flex-shrink-0">
                  <button
                    onClick={(e) => { e.stopPropagation(); openEditModal(vehicle); }}
                    className="p-2 text-gray-400 hover:text-primary-500 hover:bg-gray-50 rounded-lg"
                    title="Edit vehicle"
                  >
                    <Edit className="w-4 h-4" />
                  </button>
                  <button
                    onClick={(e) => { e.stopPropagation(); handleDelete(vehicle.id); }}
                    className="p-2 text-gray-400 hover:text-red-500 hover:bg-gray-50 rounded-lg"
                    title="Delete vehicle"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          );
        })}
        {filteredVehicles.length === 0 && (
          <div className="text-center py-12 bg-white rounded-xl shadow-sm border border-gray-100">
            <Bus className="w-12 h-12 text-gray-300 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-gray-700">No vehicles found</h3>
            <p className="text-gray-500">Try adjusting your search or add a new vehicle</p>
          </div>
        )}
      </div>

      {/* Bottom actions */}
      <div className="flex gap-2.5">
        <button
          onClick={handleMessageDispatcher}
          className="flex-1 bg-primary-500 hover:bg-primary-600 text-white rounded-[10px] py-3 text-xs font-bold"
        >
          Message Dispatcher
        </button>
        <button
          onClick={() => navigate(`${basePath}?page=emergency-push`)}
          className="flex-1 bg-primary-700 hover:bg-primary-800 text-white rounded-[10px] py-3 text-xs font-bold"
        >
          Broadcast Instruction
        </button>
      </div>

      {/* Add / edit vehicle */}
      {showModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl p-6 w-full max-w-lg mx-4 max-h-[90vh] overflow-y-auto">
            <h2 className="text-xl font-bold text-gray-800">{editingVehicle ? 'Edit Vehicle' : 'Add Vehicle'}</h2>
            <p className="text-xs text-gray-500 mb-2">Fleet</p>
            <form onSubmit={handleSubmit}>
              <h3 className="text-[15px] font-bold text-gray-800 mt-3 mb-1">Vehicle</h3>

              <label className={labelClass}>Plate Number *</label>
              <input
                type="text"
                value={formData.plate_number}
                onChange={(e) => setFormData({ ...formData, plate_number: e.target.value.toUpperCase() })}
                placeholder="e.g. ABC-123XY"
                className={inputClass}
              />

              <label className={labelClass}>Vehicle Type</label>
              <div className="flex gap-2">
                {VEHICLE_TYPES.map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setFormData({ ...formData, vehicle_type: type })}
                    className={`flex-1 py-2.5 rounded-lg border text-xs font-bold ${
                      formData.vehicle_type === type
                        ? 'bg-primary-500 border-primary-500 text-white'
                        : 'bg-white border-gray-200 text-gray-500 hover:bg-gray-50'
                    }`}
                  >
                    {type.toUpperCase()}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelClass}>Make *</label>
                  <input
                    type="text"
                    value={formData.make}
                    onChange={(e) => setFormData({ ...formData, make: e.target.value })}
                    placeholder="e.g. Toyota"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Model *</label>
                  <input
                    type="text"
                    value={formData.model}
                    onChange={(e) => setFormData({ ...formData, model: e.target.value })}
                    placeholder="e.g. Hiace"
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelClass}>Color</label>
                  <input
                    type="text"
                    value={formData.color}
                    onChange={(e) => setFormData({ ...formData, color: e.target.value })}
                    placeholder="e.g. White"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Capacity (seats) *</label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min="0"
                    value={formData.capacity}
                    onChange={(e) => setFormData({ ...formData, capacity: e.target.value })}
                    placeholder="e.g. 18"
                    className={inputClass}
                  />
                </div>
              </div>

              <label className={labelClass}>Year</label>
              <input
                type="number"
                inputMode="numeric"
                value={formData.year}
                onChange={(e) => setFormData({ ...formData, year: e.target.value })}
                placeholder="Optional"
                className={inputClass}
              />

              <h3 className="text-[15px] font-bold text-gray-800 mt-5 mb-1">Driver</h3>
              <p className="text-xs text-gray-500 mb-2">
                Drivers are outside contractors, not app users - just their name and phone number.
              </p>

              <label className={labelClass}>Driver Name</label>
              <input
                type="text"
                value={formData.driver_name}
                onChange={(e) => setFormData({ ...formData, driver_name: e.target.value })}
                placeholder="e.g. John Doe"
                className={inputClass}
              />

              <label className={labelClass}>Driver Phone</label>
              <input
                type="tel"
                value={formData.driver_phone}
                onChange={(e) => setFormData({ ...formData, driver_phone: e.target.value })}
                placeholder="e.g. +234 800 000 0000"
                className={inputClass}
              />

              <label className={labelClass}>Notes</label>
              <textarea
                value={formData.notes}
                onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                rows={3}
                placeholder="Optional"
                className={inputClass}
              />

              <div className="flex items-center gap-3 mt-6">
                <button
                  type="button"
                  onClick={() => { setShowModal(false); resetForm(); }}
                  className="px-4 py-3 text-gray-600 hover:bg-gray-100 rounded-[10px] text-sm font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 py-3.5 bg-primary-500 text-white rounded-[10px] text-sm font-bold hover:bg-primary-600 disabled:opacity-50"
                >
                  {saving ? (editingVehicle ? 'Saving…' : 'Adding…') : editingVehicle ? 'Save Changes' : 'Add Vehicle to Fleet'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default FleetManagement;
