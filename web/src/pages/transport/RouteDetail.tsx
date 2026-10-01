import React, { useEffect, useState, useCallback } from 'react';
import {
  ArrowLeft, UserPlus, UserMinus, Send, PauseCircle, PlayCircle,
  Truck, AlertTriangle, CheckCircle, ArrowUpCircle, Clock, Plus,
} from 'lucide-react';
import { transportApi } from '../../services/api';
import {
  RouteDetailView,
  TransportProgram,
  TransportStaffMember,
  RouteConductor,
  TransportMessage,
  TransportAlert,
  VehicleRequest,
  TransportRouteStatus,
} from '../../types';

interface RouteDetailProps {
  routeId: number;
  onBack: () => void;
}

const ROUTE_STATUS_OPTIONS: TransportRouteStatus[] = ['planned', 'active', 'pickup_done', 'return', 'completed'];

const getStatusColor = (status: string) => {
  switch (status) {
    case 'planned': return 'bg-gray-100 text-gray-700';
    case 'active': return 'bg-green-100 text-green-700';
    case 'pickup_done': return 'bg-blue-100 text-blue-700';
    case 'return': return 'bg-orange-100 text-orange-700';
    case 'completed': return 'bg-teal-100 text-teal-700';
    case 'paused': return 'bg-yellow-100 text-yellow-700';
    default: return 'bg-gray-100 text-gray-700';
  }
};

const RouteDetail: React.FC<RouteDetailProps> = ({ routeId, onBack }) => {
  const [detail, setDetail] = useState<RouteDetailView | null>(null);
  const [program, setProgram] = useState<TransportProgram | null>(null);
  const [routeConductors, setRouteConductors] = useState<RouteConductor[]>([]);
  const [eligibleCoordinators, setEligibleCoordinators] = useState<TransportStaffMember[]>([]);
  const [eligibleConductors, setEligibleConductors] = useState<TransportStaffMember[]>([]);
  const [messages, setMessages] = useState<TransportMessage[]>([]);
  const [alerts, setAlerts] = useState<TransportAlert[]>([]);
  const [vehicleRequests, setVehicleRequests] = useState<VehicleRequest[]>([]);
  const [loading, setLoading] = useState(true);

  const [messageText, setMessageText] = useState('');
  const [pauseReason, setPauseReason] = useState('');
  const [showPauseForm, setShowPauseForm] = useState(false);
  const [selectedCoordinatorId, setSelectedCoordinatorId] = useState<number | ''>('');
  const [selectedConductorId, setSelectedConductorId] = useState<number | ''>('');
  const [statusChoice, setStatusChoice] = useState<TransportRouteStatus>('planned');
  const [requestCount, setRequestCount] = useState(1);
  const [requestNotes, setRequestNotes] = useState('');
  const [busy, setBusy] = useState(false);

  const fetchAll = useCallback(async () => {
    try {
      const routeRes = await transportApi.getTransportRouteById(routeId);
      if (routeRes.success && routeRes.data) {
        setDetail(routeRes.data);
        setStatusChoice(routeRes.data.route.status);

        const progRes = await transportApi.getTransportProgramById(routeRes.data.route.program_id);
        if (progRes.success && progRes.data) {
          setProgram(progRes.data);
          if (progRes.data.operation_id) {
            const [coordsRes, conductsRes] = await Promise.all([
              transportApi.getEligibleCoordinators(progRes.data.operation_id),
              transportApi.getEligibleConductors(progRes.data.operation_id),
            ]);
            if (coordsRes.success) setEligibleCoordinators(coordsRes.data || []);
            if (conductsRes.success) setEligibleConductors(conductsRes.data || []);
          }
        }
      }

      const [conductorsRes, messagesRes, alertsRes, requestsRes] = await Promise.all([
        transportApi.getRouteConductors(routeId),
        transportApi.getTransportMessages(routeId),
        transportApi.getRouteAlerts(routeId),
        transportApi.getVehicleRequestsByRoute(routeId),
      ]);
      if (conductorsRes.success) setRouteConductors(conductorsRes.data || []);
      if (messagesRes.success) setMessages(messagesRes.data || []);
      if (alertsRes.success) setAlerts(alertsRes.data || []);
      if (requestsRes.success) setVehicleRequests(requestsRes.data || []);
    } catch (error) {
      console.error('Failed to load route detail:', error);
    } finally {
      setLoading(false);
    }
  }, [routeId]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      await fetchAll();
    } catch (error) {
      console.error('Route detail action failed:', error);
      alert('Action failed. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleAssignCoordinator = () => {
    if (!selectedCoordinatorId) return;
    run(() => transportApi.assignCoordinator(routeId, Number(selectedCoordinatorId)));
  };

  const handleRemoveCoordinator = () => {
    if (!window.confirm('Remove the coordinator from this route?')) return;
    run(() => transportApi.removeCoordinator(routeId));
  };

  const handleAddConductor = () => {
    if (!selectedConductorId) return;
    run(() => transportApi.assignRouteConductor(routeId, Number(selectedConductorId)));
  };

  const handleRemoveConductor = (conductorId: number) => {
    run(() => transportApi.removeRouteConductor(routeId, conductorId));
  };

  const handleSendMessage = () => {
    if (!messageText.trim()) return;
    run(async () => {
      await transportApi.submitTransportMessage({ route_id: routeId, type: 'info', content: messageText.trim() });
      setMessageText('');
    });
  };

  const handlePause = () => {
    if (!pauseReason.trim()) return;
    run(async () => {
      await transportApi.pauseTransportRoute(routeId, pauseReason.trim());
      setPauseReason('');
      setShowPauseForm(false);
    });
  };

  const handleResume = () => {
    run(() => transportApi.resumeTransportRoute(routeId));
  };

  const handleUpdateStatus = () => {
    run(() => transportApi.updateTransportRouteStatus(routeId, statusChoice));
  };

  const handleCreateVehicleRequest = () => {
    if (!requestCount || requestCount < 1) return;
    run(async () => {
      await transportApi.createVehicleRequest({ route_id: routeId, requested_count: requestCount, notes: requestNotes || undefined });
      setRequestCount(1);
      setRequestNotes('');
    });
  };

  const handleResolveAlert = (id: number) => {
    const note = window.prompt('Resolution notes:');
    if (!note) return;
    run(() => transportApi.resolveTransportAlert(id, note));
  };

  const handleAlertInProgress = (id: number) => run(() => transportApi.markTransportAlertInProgress(id));
  const handleAlertEscalate = (id: number) => run(() => transportApi.escalateTransportAlert(id));

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-500"></div>
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="text-center py-12 bg-white rounded-xl shadow-sm border border-gray-100">
        <p className="text-gray-500">Route not found.</p>
        <button onClick={onBack} className="mt-4 px-4 py-2 bg-primary-500 text-white rounded-lg">Back to Routes</button>
      </div>
    );
  }

  const { route } = detail;
  const availableConductors = eligibleConductors.filter(
    (c) => !routeConductors.some((rc) => rc.conductor_id === c.id)
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center space-x-3">
          <button onClick={onBack} className="p-2 text-gray-500 hover:bg-gray-100 rounded-lg">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-2xl font-bold text-gray-800">{route.name}</h1>
            <p className="text-gray-600">
              KSF-{String(route.id).padStart(4, '0')} &middot; {route.meeting_point_address}
              {program ? ` · ${program.name}` : ''}
            </p>
          </div>
        </div>
        <span className={`self-start px-3 py-1 rounded-full text-xs font-medium ${getStatusColor(route.status)}`}>
          {route.status.replace('_', ' ')}
        </span>
      </div>

      {/* Capacity summary */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm text-gray-500">Confirmed / Assigned Seats</p>
            <p className="text-2xl font-bold text-gray-800">
              {detail.latest_confirmed_count} / {detail.vehicles.reduce((s, v) => s + v.capacity, 0)}
            </p>
          </div>
          <div className={`px-3 py-1 rounded-full text-sm font-medium ${detail.current_capacity_gap < 0 ? 'bg-red-100 text-red-700' : 'bg-green-100 text-green-700'}`}>
            {detail.current_capacity_gap < 0
              ? `${Math.abs(detail.current_capacity_gap)} seats short`
              : `${detail.current_capacity_gap} spare seats`}
          </div>
        </div>
        {route.status === 'paused' && route.pause_reason && (
          <p className="mt-3 text-sm text-yellow-700 bg-yellow-50 border border-yellow-200 rounded-lg px-3 py-2">
            Paused: {route.pause_reason}
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Coordinator */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
          <h3 className="text-lg font-semibold text-gray-800 mb-4">Coordinator</h3>
          {detail.coordinator ? (
            <div className="flex items-center justify-between p-3 bg-gray-50 rounded-lg mb-4">
              <span className="font-medium text-gray-700">
                {detail.coordinator.firstname} {detail.coordinator.lastname}
              </span>
              <button
                onClick={handleRemoveCoordinator}
                disabled={busy}
                className="flex items-center space-x-1 text-sm text-red-500 hover:text-red-600 disabled:opacity-60"
              >
                <UserMinus className="w-4 h-4" />
                <span>Remove</span>
              </button>
            </div>
          ) : (
            <p className="text-gray-500 mb-4">No coordinator assigned yet.</p>
          )}
          <div className="flex items-center space-x-2">
            <select
              value={selectedCoordinatorId}
              onChange={(e) => setSelectedCoordinatorId(e.target.value ? Number(e.target.value) : '')}
              className="flex-1 px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
            >
              <option value="">Select a coordinator</option>
              {eligibleCoordinators.map((c) => (
                <option key={c.id} value={c.id}>{c.firstname} {c.lastname}</option>
              ))}
            </select>
            <button
              onClick={handleAssignCoordinator}
              disabled={busy || !selectedCoordinatorId}
              className="flex items-center space-x-1 px-3 py-2 bg-primary-500 text-white rounded-lg hover:bg-primary-600 disabled:opacity-60"
            >
              <UserPlus className="w-4 h-4" />
              <span>{detail.coordinator ? 'Reassign' : 'Assign'}</span>
            </button>
          </div>
        </div>

        {/* Conductors */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
          <h3 className="text-lg font-semibold text-gray-800 mb-4">Conductors ({routeConductors.length})</h3>
          {routeConductors.length ? (
            <div className="space-y-2 mb-4">
              {routeConductors.map((rc) => (
                <div key={rc.id} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                  <span className="font-medium text-gray-700">
                    {rc.conductor ? `${rc.conductor.firstname} ${rc.conductor.lastname}` : `Conductor #${rc.conductor_id}`}
                  </span>
                  <button
                    onClick={() => handleRemoveConductor(rc.conductor_id)}
                    disabled={busy}
                    className="text-sm text-red-500 hover:text-red-600 disabled:opacity-60"
                  >
                    <UserMinus className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-gray-500 mb-4">No conductors rostered onto this route yet.</p>
          )}
          <div className="flex items-center space-x-2">
            <select
              value={selectedConductorId}
              onChange={(e) => setSelectedConductorId(e.target.value ? Number(e.target.value) : '')}
              className="flex-1 px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
            >
              <option value="">Select a conductor</option>
              {availableConductors.map((c) => (
                <option key={c.id} value={c.id}>{c.firstname} {c.lastname}</option>
              ))}
            </select>
            <button
              onClick={handleAddConductor}
              disabled={busy || !selectedConductorId}
              className="flex items-center space-x-1 px-3 py-2 bg-primary-500 text-white rounded-lg hover:bg-primary-600 disabled:opacity-60"
            >
              <UserPlus className="w-4 h-4" />
              <span>Add</span>
            </button>
          </div>
        </div>
      </div>

      {/* Route controls */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
        <h3 className="text-lg font-semibold text-gray-800 mb-4">Route Controls</h3>
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <select
            value={statusChoice}
            onChange={(e) => setStatusChoice(e.target.value as TransportRouteStatus)}
            className="px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
          >
            {ROUTE_STATUS_OPTIONS.map((s) => (
              <option key={s} value={s}>{s.replace('_', ' ')}</option>
            ))}
          </select>
          <button
            onClick={handleUpdateStatus}
            disabled={busy}
            className="px-4 py-2 bg-primary-500 text-white rounded-lg hover:bg-primary-600 disabled:opacity-60"
          >
            Update Status
          </button>

          {route.status === 'paused' ? (
            <button
              onClick={handleResume}
              disabled={busy}
              className="flex items-center space-x-1 px-4 py-2 bg-green-500 text-white rounded-lg hover:bg-green-600 disabled:opacity-60"
            >
              <PlayCircle className="w-4 h-4" />
              <span>Resume Route</span>
            </button>
          ) : (
            <button
              onClick={() => setShowPauseForm((v) => !v)}
              className="flex items-center space-x-1 px-4 py-2 bg-yellow-500 text-white rounded-lg hover:bg-yellow-600"
            >
              <PauseCircle className="w-4 h-4" />
              <span>Pause Route</span>
            </button>
          )}
        </div>
        {showPauseForm && (
          <div className="flex items-center space-x-2">
            <input
              type="text"
              value={pauseReason}
              onChange={(e) => setPauseReason(e.target.value)}
              placeholder="Why is this route being paused?"
              className="flex-1 px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
            <button
              onClick={handlePause}
              disabled={busy || !pauseReason.trim()}
              className="px-4 py-2 bg-yellow-500 text-white rounded-lg hover:bg-yellow-600 disabled:opacity-60"
            >
              Confirm Pause
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Messages */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
          <h3 className="text-lg font-semibold text-gray-800 mb-4">Route Messages</h3>
          <div className="space-y-2 max-h-64 overflow-y-auto mb-4">
            {messages.length ? (
              messages.map((m) => (
                <div key={m.id} className="p-3 bg-gray-50 rounded-lg">
                  <div className="flex items-center justify-between text-xs text-gray-500 mb-1">
                    <span>{m.sender ? `${m.sender.firstname} ${m.sender.lastname}` : 'System'}</span>
                    <span>{new Date(m.created_at).toLocaleString()}</span>
                  </div>
                  <p className="text-sm text-gray-700">{m.content}</p>
                </div>
              ))
            ) : (
              <p className="text-gray-500">No messages yet.</p>
            )}
          </div>
          <div className="flex items-center space-x-2">
            <input
              type="text"
              value={messageText}
              onChange={(e) => setMessageText(e.target.value)}
              placeholder="Send a message to this route..."
              className="flex-1 px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
            <button
              onClick={handleSendMessage}
              disabled={busy || !messageText.trim()}
              className="p-2 bg-primary-500 text-white rounded-lg hover:bg-primary-600 disabled:opacity-60"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Alerts */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
          <h3 className="text-lg font-semibold text-gray-800 mb-4">Route Alerts</h3>
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {alerts.length ? (
              alerts.map((a) => (
                <div key={a.id} className="p-3 bg-gray-50 rounded-lg">
                  <div className="flex items-start justify-between">
                    <div className="flex items-start space-x-2">
                      <AlertTriangle className="w-4 h-4 text-orange-500 mt-0.5" />
                      <div>
                        <p className="text-sm font-medium text-gray-700">{a.title}</p>
                        <p className="text-xs text-gray-500">{a.description}</p>
                      </div>
                    </div>
                    {a.is_resolved ? (
                      <span className="flex items-center space-x-1 text-green-600 text-xs">
                        <CheckCircle className="w-3 h-3" />
                        <span>Resolved</span>
                      </span>
                    ) : (
                      <div className="flex items-center space-x-1">
                        <button onClick={() => handleAlertInProgress(a.id)} disabled={busy} className="p-1 text-yellow-600 hover:bg-yellow-100 rounded" title="Mark In Progress">
                          <Clock className="w-4 h-4" />
                        </button>
                        <button onClick={() => handleAlertEscalate(a.id)} disabled={busy} className="p-1 text-orange-600 hover:bg-orange-100 rounded" title="Escalate">
                          <ArrowUpCircle className="w-4 h-4" />
                        </button>
                        <button onClick={() => handleResolveAlert(a.id)} disabled={busy} className="p-1 text-green-600 hover:bg-green-100 rounded" title="Resolve">
                          <CheckCircle className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))
            ) : (
              <p className="text-gray-500">No alerts for this route.</p>
            )}
          </div>
        </div>
      </div>

      {/* Vehicles & vehicle requests */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
          <h3 className="text-lg font-semibold text-gray-800 mb-4">Assigned Vehicles ({detail.vehicles.length})</h3>
          {detail.vehicles.length ? (
            <div className="space-y-2">
              {detail.vehicles.map((v) => (
                <div key={v.id} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                  <div className="flex items-center space-x-2">
                    <Truck className="w-4 h-4 text-gray-400" />
                    <div>
                      <p className="text-sm font-medium text-gray-700">{v.plate_number}</p>
                      <p className="text-xs text-gray-500">{v.driver_name || 'No driver'} &middot; {v.capacity} seats</p>
                    </div>
                  </div>
                  <span className="text-xs px-2 py-1 bg-blue-100 text-blue-700 rounded-full">
                    {v.current_status.replace('_', ' ')}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-gray-500">No vehicles assigned yet.</p>
          )}
        </div>

        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
          <h3 className="text-lg font-semibold text-gray-800 mb-4">Vehicle Requests</h3>
          <div className="space-y-2 mb-4">
            {vehicleRequests.length ? (
              vehicleRequests.map((r) => (
                <div key={r.id} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                  <div>
                    <p className="text-sm font-medium text-gray-700">{r.requested_count} vehicle(s) requested</p>
                    <p className="text-xs text-gray-500">{r.notes || 'No notes'}</p>
                  </div>
                  <span className={`text-xs px-2 py-1 rounded-full ${r.status === 'pending' ? 'bg-yellow-100 text-yellow-700' : r.status === 'fulfilled' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-700'}`}>
                    {r.status}
                  </span>
                </div>
              ))
            ) : (
              <p className="text-gray-500">No vehicle requests for this route.</p>
            )}
          </div>
          <div className="flex items-center space-x-2">
            <input
              type="number"
              inputMode="numeric"
              min={1}
              value={requestCount}
              onChange={(e) => setRequestCount(parseInt(e.target.value, 10) || 1)}
              className="w-20 px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
            <input
              type="text"
              value={requestNotes}
              onChange={(e) => setRequestNotes(e.target.value)}
              placeholder="Notes (optional)"
              className="flex-1 px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
            <button
              onClick={handleCreateVehicleRequest}
              disabled={busy}
              className="flex items-center space-x-1 px-3 py-2 bg-primary-500 text-white rounded-lg hover:bg-primary-600 disabled:opacity-60"
            >
              <Plus className="w-4 h-4" />
              <span>Request</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default RouteDetail;
