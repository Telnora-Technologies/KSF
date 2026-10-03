import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Bus, Activity, Clock, ChevronRight } from 'lucide-react';
import { transportApi, chatApi } from '../../services/api';
import {
  TransportFleetVehicle,
  VehicleHistoryView,
  TransportProgram,
  TransportRoute,
  TransportTeamGroup,
  TransportVehicleAssignment,
} from '../../types';
import { getDispatcherId } from '../../utils/transportDispatcher';
import BroadcastModal from '../../components/modals/BroadcastModal';

interface VehicleDetailProps {
  vehicleId: number;
  onBack: () => void;
}

const formatTimeAgo = (iso?: string) => {
  if (!iso) return 'Unknown';
  const diffMins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins} min ago`;
  if (diffMins < 1440) return `${Math.floor(diffMins / 60)} hr ago`;
  return `${Math.floor(diffMins / 1440)} day ago`;
};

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

const statusLabel = (status: string) => (STATUS_LABELS[status] || status).toUpperCase();

const BADGE_CLASSES: Record<string, string> = {
  warning: 'bg-orange-100 text-orange-700',
  error: 'bg-red-100 text-red-700',
  success: 'bg-green-100 text-green-700',
  neutral: 'bg-gray-100 text-gray-700',
};

const Badge: React.FC<{ label: string; type: keyof typeof BADGE_CLASSES }> = ({ label, type }) => (
  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${BADGE_CLASSES[type]}`}>{label}</span>
);

const VehicleDetail: React.FC<VehicleDetailProps> = ({ vehicleId, onBack }) => {
  const navigate = useNavigate();
  const [vehicle, setVehicle] = useState<TransportFleetVehicle | null>(null);
  const [history, setHistory] = useState<VehicleHistoryView | null>(null);
  const [activeProgram, setActiveProgram] = useState<TransportProgram | undefined>(undefined);
  const [routes, setRoutes] = useState<TransportRoute[]>([]);
  const [assignments, setAssignments] = useState<TransportVehicleAssignment[]>([]);
  const [team, setTeam] = useState<TransportTeamGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [flagging, setFlagging] = useState(false);
  const [messaging, setMessaging] = useState(false);
  const [showBroadcast, setShowBroadcast] = useState(false);

  const fetchAll = useCallback(async () => {
    try {
      const [vehicleRes, historyRes, programsRes, teamRes] = await Promise.all([
        transportApi.getTransportVehicleById(vehicleId),
        transportApi.getTransportVehicleHistory(vehicleId),
        transportApi.getAllTransportPrograms().catch(() => null),
        transportApi.getMyTransportTeam().catch(() => null),
      ]);
      if (vehicleRes.success) setVehicle(vehicleRes.data);
      if (historyRes.success) setHistory(historyRes.data);
      if (teamRes?.success) setTeam(teamRes.data || []);

      // Same pick as the phone: the program currently in pickup.
      const program = programsRes?.success
        ? (programsRes.data || []).find((p) => p.status === 'pickup_active')
        : undefined;
      setActiveProgram(program);
      if (program) {
        const [routesRes, assignmentsRes] = await Promise.all([
          transportApi.getTransportRoutesByProgram(program.id).catch(() => null),
          transportApi.getVehicleAssignmentsByProgram(program.id).catch(() => null),
        ]);
        setRoutes(routesRes?.success ? routesRes.data || [] : []);
        setAssignments(assignmentsRes?.success ? assignmentsRes.data || [] : []);
      } else {
        setRoutes([]);
        setAssignments([]);
      }
    } catch (error) {
      console.error('Failed to load vehicle detail:', error);
    } finally {
      setLoading(false);
    }
  }, [vehicleId]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  // This vehicle's real current assignment, if any - not a guess based on
  // capacity numbers.
  const assignment = useMemo(
    () => assignments.find((a) => a.vehicle_id === vehicleId && a.status !== 'return_completed'),
    [assignments, vehicleId]
  );
  const route = useMemo(
    () => (assignment ? routes.find((item) => item.id === assignment.route_id) : undefined),
    [assignment, routes]
  );

  const handleFlagForReview = async () => {
    if (!vehicle) return;
    if (!window.confirm('Flag this vehicle for maintenance/fleet review?')) return;
    setFlagging(true);
    try {
      const flagNote = `[FLAGGED FOR REVIEW ${new Date().toLocaleDateString()}]`;
      const existingNotes = vehicle.notes || '';
      await transportApi.updateTransportVehicle(vehicleId, {
        notes: existingNotes ? `${existingNotes}\n${flagNote}` : flagNote,
      });
      alert('This vehicle has been flagged for review.');
      await fetchAll();
    } catch (error) {
      console.error('Failed to flag vehicle:', error);
      alert('Failed to flag vehicle. Please try again.');
    } finally {
      setFlagging(false);
    }
  };

  const handleMessageDispatcher = async () => {
    const dispatcherId = getDispatcherId(team, activeProgram?.operation_id);
    if (!dispatcherId) {
      navigate('/transport?page=chat');
      return;
    }
    setMessaging(true);
    try {
      await chatApi.createDirectChat(dispatcherId);
    } catch (error) {
      console.error('Failed to open chat with dispatcher:', error);
    } finally {
      setMessaging(false);
      navigate('/transport?page=chat');
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-500"></div>
      </div>
    );
  }

  if (!vehicle) {
    return (
      <div className="text-center py-12 bg-white rounded-xl shadow-sm border border-gray-100">
        <p className="text-gray-500">Vehicle not found.</p>
        <button onClick={onBack} className="mt-4 px-4 py-2 bg-primary-500 text-white rounded-lg">Back to Fleet</button>
      </div>
    );
  }

  // capacity_gap is seats minus confirmed riders - negative means a real
  // shortage on the route this vehicle is assigned to.
  const gap = route?.capacity_gap ?? 0;
  const pressure = route && gap < 0 ? 'HIGH PRESSURE' : 'NORMAL';

  return (
    <div className="space-y-4">
      <div className="flex items-center space-x-3">
        <button onClick={onBack} className="p-2 text-gray-500 hover:bg-gray-100 rounded-lg">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Vehicle Detail</h1>
          <p className="text-gray-600">{vehicle.make} {vehicle.model}</p>
        </div>
      </div>

      <div className="space-y-1">
        <p className="text-base font-bold text-gray-800">
          {`KSF-${String(vehicle.id).padStart(4, '0')}`} | {vehicle.make} {vehicle.model}
        </p>
        <p className="text-xs text-gray-500">&quot;Bus {vehicle.id}&quot;</p>
      </div>

      <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
        {vehicle.vehicle_image_url ? (
          <img src={vehicle.vehicle_image_url} alt={`Bus ${vehicle.id}`} className="w-full h-[210px] object-cover" />
        ) : (
          <div className="h-[210px] flex items-center justify-center bg-white">
            <Bus className="w-20 h-20 text-gray-400" />
          </div>
        )}
      </div>

      {/* Web-only extra: plate, year, colour, driver and notes */}
      <div className="bg-white rounded-2xl border border-gray-200 p-3.5">
        <p className="text-sm font-bold text-gray-800 mb-2">Vehicle Details</p>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4 text-sm">
          <div>
            <p className="text-gray-500">Plate</p>
            <p className="font-medium text-gray-700">{vehicle.plate_number}</p>
          </div>
          <div>
            <p className="text-gray-500">Year</p>
            <p className="font-medium text-gray-700">{vehicle.year || '-'}</p>
          </div>
          <div>
            <p className="text-gray-500">Color</p>
            <p className="font-medium text-gray-700">{vehicle.color || '-'}</p>
          </div>
          <div>
            <p className="text-gray-500">Capacity</p>
            <p className="font-medium text-gray-700">{vehicle.capacity} seats</p>
          </div>
          <div>
            <p className="text-gray-500">Driver</p>
            <p className="font-medium text-gray-700">{vehicle.driver_name || 'Not assigned'}</p>
          </div>
        </div>
        {vehicle.notes && (
          <div className="mt-4 p-3 bg-gray-50 rounded-lg">
            <p className="text-xs text-gray-500 mb-1">Notes</p>
            <p className="text-sm text-gray-700 whitespace-pre-wrap">{vehicle.notes}</p>
          </div>
        )}
      </div>

      <div className="bg-white rounded-2xl border border-gray-200 p-3.5 space-y-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bus className="w-4 h-4 text-primary-500" />
            <p className="text-sm font-bold text-gray-800">Capacity &amp; Assignment</p>
          </div>
          <ChevronRight className="w-4 h-4 text-gray-400" />
        </div>
        <p className="text-sm font-bold text-gray-800">
          {route ? `${route.name} ${route.meeting_point_address}` : 'Not currently assigned'}
        </p>
        <p className="text-xs text-gray-500">
          {activeProgram?.name || 'No active program'} {route?.pickup_time_window ? `· ${route.pickup_time_window}` : ''}
        </p>
        <div className="flex flex-wrap gap-2">
          <Badge label={assignment ? statusLabel(assignment.status) : 'UNASSIGNED'} type="warning" />
          {route && (
            <Badge
              label={`${vehicle.capacity} Seats · ${gap < 0 ? `${Math.abs(gap)} short` : `${gap} spare`}`.toUpperCase()}
              type={gap < 0 ? 'error' : 'neutral'}
            />
          )}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-gray-200 p-3.5 space-y-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-primary-500" />
            <p className="text-sm font-bold text-gray-800">Current Status</p>
          </div>
          <ChevronRight className="w-4 h-4 text-gray-400" />
        </div>
        {assignment ? (
          <>
            <p className="text-[13px] font-extrabold text-red-500">{statusLabel(assignment.status)} · {pressure}</p>
            {typeof assignment.headcount === 'number' && (
              <p className="text-xs text-gray-500">{assignment.headcount} on board</p>
            )}
          </>
        ) : (
          <p className="text-xs text-gray-500">Not currently on a route.</p>
        )}
        <p className="text-[11px] text-gray-500">Updated {formatTimeAgo(assignment?.updated_at || vehicle.updated_at)}</p>
      </div>

      <div className="bg-white rounded-2xl border border-gray-200 p-3.5 space-y-2">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-primary-500" />
          <p className="text-sm font-bold text-gray-800">Vehicle History</p>
        </div>
        {history?.assignments.length ? (
          history.assignments.slice(0, 5).map((item) => (
            <div key={item.id} className="flex items-center gap-2.5 py-2 border-b border-gray-200 last:border-b-0">
              <span className="w-[42px] flex-shrink-0 text-[11px] text-gray-500">
                {new Date(item.assigned_at).toLocaleDateString([], { month: 'short', day: 'numeric' })}
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-bold text-gray-800 mb-0.5">{item.route_name} · {item.program_name}</p>
                <p className="text-[11px] text-gray-500">
                  {item.completed_at ? `Completed ${formatTimeAgo(item.completed_at)}` : 'In progress'}
                </p>
              </div>
              <Badge label={statusLabel(item.status)} type={item.completed_at ? 'success' : 'error'} />
            </div>
          ))
        ) : (
          <p className="text-[11px] text-gray-500">No assignment history for this vehicle yet.</p>
        )}
      </div>

      <div className="flex gap-2">
        <button
          onClick={handleMessageDispatcher}
          disabled={messaging}
          aria-label="Message Dispatcher"
          className="flex-1 py-3 rounded-[10px] bg-primary-500 text-white text-[11px] font-bold hover:bg-primary-600 disabled:opacity-60"
        >
          Message Dispatcher
        </button>
        <button
          onClick={handleFlagForReview}
          disabled={flagging}
          aria-label={flagging ? 'Flagging vehicle for review' : 'Flag for Review'}
          className="flex-1 py-3 rounded-[10px] bg-amber-500 text-white text-[11px] font-bold hover:bg-amber-600 disabled:opacity-60"
        >
          {flagging ? 'Flagging...' : 'Flag for Review'}
        </button>
        <button
          onClick={() => setShowBroadcast(true)}
          aria-label="Broadcast"
          className="flex-1 py-3 rounded-[10px] bg-primary-700 text-white text-[11px] font-bold hover:bg-primary-800"
        >
          Broadcast
        </button>
      </div>

      {showBroadcast && <BroadcastModal onClose={() => setShowBroadcast(false)} />}
    </div>
  );
};

export default VehicleDetail;
