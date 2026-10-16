import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft, AlertTriangle, CheckCircle, ChevronRight, XCircle, Clock, Users, User,
  MessageSquare, BarChart2, Square, ArrowUpCircle, Truck,
} from 'lucide-react';
import { transportApi } from '../../services/api';
import { useAuth } from '../../hooks/useAuth';
import {
  RouteDetailView,
  TransportProgram,
  TransportStaffMember,
  RouteConductor,
  TransportMessage,
  TransportAlert,
  TransportVehicleAssignment,
  VehicleRequest,
  TransportRouteStatus,
} from '../../types';

interface RouteDetailProps {
  routeId: number;
  onBack: () => void;
}

type ComposerMode =
  | 'reply'
  | 'request_update'
  | 'request_ahead'
  | 'assign_coordinator'
  | 'request_vehicles'
  | 'assign_route_conductor'
  | 'pause_route'
  | null;
type LogTab = 'unread' | 'all' | 'summary';

const ROUTE_STATUS_OPTIONS: TransportRouteStatus[] = ['planned', 'active', 'pickup_done', 'return', 'completed'];

const formatRouteCode = (routeId?: number) => `KSF-${String(routeId || 0).padStart(4, '0')}`;

const formatTimeAgo = (iso?: string) => {
  if (!iso) return 'Now';
  const diffMins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (diffMins < 60) return `${diffMins} min ago`;
  if (diffMins < 1440) return `${Math.floor(diffMins / 60)} hr ago`;
  return `${Math.floor(diffMins / 1440)} day ago`;
};

// The phone reads `sender.name`, but the server sends the sender as a Users
// record (firstname / lastname), so read the real fields here.
const senderName = (m?: TransportMessage, fallback = 'Coordinator') =>
  m?.sender ? `${m.sender.firstname || ''} ${m.sender.lastname || ''}`.trim() || fallback : fallback;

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

const Badge: React.FC<{ label: string; tone: 'warning' | 'error' | 'info' | 'success' }> = ({ label, tone }) => {
  const cls =
    tone === 'warning' ? 'bg-yellow-100 text-yellow-700'
      : tone === 'error' ? 'bg-red-100 text-red-700'
        : tone === 'success' ? 'bg-green-100 text-green-700'
          : 'bg-blue-100 text-blue-700';
  return <span className={`self-start px-2.5 py-1 rounded-full text-xs font-bold ${cls}`}>{label}</span>;
};

const card = 'bg-white rounded-2xl shadow-sm border border-gray-100 p-4 space-y-3';

const RouteDetail: React.FC<RouteDetailProps> = ({ routeId, onBack }) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isLead = user?.selectedRole === 'transport_lead';

  const [detail, setDetail] = useState<RouteDetailView | null>(null);
  const [program, setProgram] = useState<TransportProgram | null>(null);
  const [assignments, setAssignments] = useState<TransportVehicleAssignment[]>([]);
  const [routeConductors, setRouteConductors] = useState<RouteConductor[]>([]);
  const [eligibleCoordinators, setEligibleCoordinators] = useState<TransportStaffMember[]>([]);
  const [eligibleConductors, setEligibleConductors] = useState<TransportStaffMember[]>([]);
  const [messages, setMessages] = useState<TransportMessage[]>([]);
  const [alerts, setAlerts] = useState<TransportAlert[]>([]);
  const [vehicleRequests, setVehicleRequests] = useState<VehicleRequest[]>([]);
  const [loading, setLoading] = useState(true);

  const [composerMode, setComposerMode] = useState<ComposerMode>(null);
  const [messageText, setMessageText] = useState('');
  const [selectedCoordinatorId, setSelectedCoordinatorId] = useState<number | null>(null);
  const [selectedConductorId, setSelectedConductorId] = useState<number | null>(null);
  const [requestedVehicleCount, setRequestedVehicleCount] = useState('1');
  const [logTab, setLogTab] = useState<LogTab>('unread');
  const [statusChoice, setStatusChoice] = useState<TransportRouteStatus>('planned');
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
          // The route pickers list the program's team first, then (for a Lead/Admin) other people holding the role.
          const [coordsRes, conductsRes] = await Promise.all([
            transportApi.getEligibleCoordinators(progRes.data.id),
            transportApi.getEligibleConductors(progRes.data.id),
          ]);
          if (coordsRes.success) setEligibleCoordinators(coordsRes.data || []);
          if (conductsRes.success) setEligibleConductors(conductsRes.data || []);
        }

        // Unresolved alerts for this route's program, narrowed to this route.
        try {
          const alertsRes = await transportApi.getProgramAlerts(routeRes.data.route.program_id);
          if (alertsRes.success) {
            setAlerts((alertsRes.data || []).filter((a) => !a.is_resolved && a.route_id === routeId));
          }
        } catch (error) {
          console.error('Failed to load route alerts:', error);
        }
      }

      const [vehiclesRes, conductorsRes, messagesRes, requestsRes] = await Promise.all([
        transportApi.getRouteVehicles(routeId),
        transportApi.getRouteConductors(routeId),
        transportApi.getTransportMessages(routeId),
        transportApi.getVehicleRequestsByRoute(routeId),
      ]);
      if (vehiclesRes.success) setAssignments(vehiclesRes.data || []);
      if (conductorsRes.success) setRouteConductors(conductorsRes.data || []);
      if (messagesRes.success) setMessages(messagesRes.data || []);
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

  const pendingVehicleRequest = useMemo(
    () => vehicleRequests.find((r) => r.status === 'pending'),
    [vehicleRequests]
  );

  const combinedLogMessages = useMemo(() => {
    const all = [...messages, ...(detail?.messages || [])];
    const seen = new Set<number>();
    return all
      .filter((item) => {
        if (seen.has(item.id)) return false;
        seen.add(item.id);
        return true;
      })
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }, [messages, detail?.messages]);

  const filteredLogMessages = useMemo(() => {
    if (logTab === 'unread') return combinedLogMessages.filter((item) => !item.is_read);
    if (logTab === 'summary') {
      const bySender = new Map<number, TransportMessage>();
      for (const item of combinedLogMessages) {
        if (!bySender.has(item.sender_id)) bySender.set(item.sender_id, item);
      }
      return Array.from(bySender.values());
    }
    return combinedLogMessages;
  }, [combinedLogMessages, logTab]);

  const openComposer = (mode: ComposerMode) => {
    setComposerMode(mode);
    setMessageText(
      mode === 'request_update'
        ? 'Please send your latest count and route update.'
        : mode === 'request_ahead'
          ? 'Proceed ahead and report ETA to venue.'
          : ''
    );
  };

  const closeComposer = () => {
    setComposerMode(null);
    setMessageText('');
    setSelectedConductorId(null);
  };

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

  const { route, coordinator } = detail;
  const latestLog = detail.data_log_entries?.[0];
  const confirmedCount = detail.latest_confirmed_count || 0;
  const totalAssignedSeats = detail.vehicles.reduce((sum, v) => sum + (v.capacity || 0), 0);
  // Positive = shortage (more confirmed riders than assigned seats), negative = spare seats.
  const seatShortfall = confirmedCount - totalAssignedSeats;
  const primaryAlert = alerts[0];
  const latestMessage = messages[0];
  // Lead view: the Coordinator Report is the latest message the route's
  // coordinator sent; Dispatcher Status is the latest one from anybody who is
  // neither the coordinator nor the person looking (so not their own messages).
  const coordinatorMessage = coordinator ? messages.find((m) => m.sender_id === coordinator.id) : undefined;
  const dispatcherMessage = messages.find((m) => m.sender_id !== coordinator?.id && m.sender_id !== Number(user?.id));
  const coordinatorName = coordinator ? `${coordinator.firstname} ${coordinator.lastname}` : '';
  const availableConductors = eligibleConductors.filter(
    (c) => !routeConductors.some((rc) => rc.conductor_id === Number(c.id))
  );
  const conductorName = (rc: RouteConductor) =>
    rc.conductor ? `${rc.conductor.firstname || ''} ${rc.conductor.lastname || ''}`.trim() : `Conductor #${rc.conductor_id}`;

  // ---- Actions ----
  const run = async (fn: () => Promise<unknown>, failMessage = 'Action failed. Please try again.') => {
    setBusy(true);
    try {
      await fn();
      await fetchAll();
      return true;
    } catch (error) {
      console.error('Route detail action failed:', error);
      window.alert(failMessage);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveRouteConductor = (conductorId: number) =>
    run(() => transportApi.removeRouteConductor(routeId, conductorId), 'Failed to remove conductor. Please try again.');

  const handleRemoveCoordinator = () => {
    if (!window.confirm('Remove the coordinator from this route?')) return;
    run(() => transportApi.removeCoordinator(routeId));
  };

  const handleSendMessage = async () => {
    if (composerMode === 'assign_coordinator') {
      if (!selectedCoordinatorId) return;
      if (await run(() => transportApi.assignCoordinator(routeId, selectedCoordinatorId))) closeComposer();
      return;
    }
    if (composerMode === 'request_vehicles') {
      const count = parseInt(requestedVehicleCount, 10);
      if (!count || count < 1) return;
      const ok = await run(
        () => transportApi.createVehicleRequest({ route_id: routeId, requested_count: count }),
        'Failed to send vehicle request. Please try again.'
      );
      if (ok) {
        closeComposer();
        window.alert('Your vehicle request has been sent to the dispatcher.');
      }
      return;
    }
    if (composerMode === 'assign_route_conductor') {
      if (!selectedConductorId) return;
      const ok = await run(
        () => transportApi.assignRouteConductor(routeId, selectedConductorId),
        'Failed to add conductor. Please try again.'
      );
      if (ok) closeComposer();
      return;
    }
    if (composerMode === 'pause_route') {
      if (!messageText.trim()) return;
      const ok = await run(
        () => transportApi.pauseTransportRoute(routeId, messageText.trim()),
        'Failed to pause route. Please try again.'
      );
      if (ok) closeComposer();
      return;
    }
    if (!composerMode || !messageText.trim()) return;
    const type = composerMode === 'reply' ? 'info' : 'urgent';
    const ok = await run(() => transportApi.submitTransportMessage({ route_id: routeId, type, content: messageText.trim() }));
    if (ok) closeComposer();
  };

  const handleProceedAsPlanned = async () => {
    const ok = await run(
      () => transportApi.updateTransportRouteStatus(routeId, 'active'),
      'Failed to confirm route status. Please try again.'
    );
    if (ok) window.alert('Route confirmed to proceed as planned.');
  };

  const handleResumeRoute = async () => {
    const ok = await run(() => transportApi.resumeTransportRoute(routeId), 'Failed to resume route. Please try again.');
    if (ok) window.alert('Route has resumed.');
  };

  const handleEscalate = () => {
    if (!primaryAlert) return;
    run(() => transportApi.escalateTransportAlert(primaryAlert.id));
  };

  // Web-only extras kept alongside the phone layout.
  const handleUpdateStatus = () => run(() => transportApi.updateTransportRouteStatus(routeId, statusChoice));
  const handleResolveAlert = (id: number) => {
    const note = window.prompt('Resolution notes:');
    if (!note) return;
    run(() => transportApi.resolveTransportAlert(id, note));
  };
  const handleAlertInProgress = (id: number) => run(() => transportApi.markTransportAlertInProgress(id));

  // ---- Shared pieces ----
  const SectionTitle: React.FC<{ icon: React.ReactNode; title: string; chevron?: boolean }> = ({ icon, title, chevron }) => (
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-2">
        {icon}
        <h3 className="text-[15px] font-bold text-gray-800">{title}</h3>
      </div>
      {chevron && <ChevronRight className="w-4 h-4 text-gray-400" />}
    </div>
  );
  const empty = (text: string) => <p className="text-sm text-gray-500">{text}</p>;
  const primaryBtn = 'px-4 py-2.5 bg-primary-500 text-white rounded-xl text-xs font-bold hover:bg-primary-600 disabled:opacity-60';
  const secondaryBtn = 'px-4 py-2.5 bg-gray-100 text-gray-800 rounded-xl text-xs font-bold hover:bg-gray-200 disabled:opacity-60';

  const assignedVehicles = (
    <div className="space-y-2">
      <h3 className="text-[15px] font-bold text-gray-800">Assigned Vehicles</h3>
      {assignments.length ? (
        assignments.map((assignment) => (
          <div key={assignment.id} className="flex items-center gap-3 p-3 bg-white border border-gray-100 rounded-xl">
            <Truck className="w-4 h-4 text-gray-400" />
            <div className="flex-1">
              <p className="text-sm font-bold text-gray-800">
                {assignment.vehicle?.plate_number || assignment.vehicle_plate_number} &middot; {assignment.vehicle?.make} {assignment.vehicle?.model}
              </p>
              <p className="text-xs text-gray-500">
                {assignment.conductor
                  ? `Conductor on board: ${assignment.conductor.firstname || ''} ${assignment.conductor.lastname || ''}`.trim()
                  : 'No conductor checked in yet'}
              </p>
            </div>
          </div>
        ))
      ) : empty('No vehicles assigned yet.')}
    </div>
  );

  const composerTitle =
    composerMode === 'assign_coordinator' ? 'Assign Coordinator'
      : composerMode === 'assign_route_conductor' ? 'Add Conductor to Route'
        : composerMode === 'pause_route' ? 'Pause Route'
          : isLead ? 'Lead Message'
            : composerMode === 'reply' ? 'Reply to Coordinator'
              : composerMode === 'request_update' ? 'Request Route Update'
                : composerMode === 'request_vehicles' ? 'Request Vehicles'
                  : 'Request Ahead';

  const pickList =
    composerMode === 'assign_coordinator' ? eligibleCoordinators
      : composerMode === 'assign_route_conductor' ? availableConductors
        : [];
  const onTeamPick = pickList.filter((p) => p.on_program !== false);
  const notYetPick = pickList.filter((p) => p.on_program === false);
  const isPicker = composerMode === 'assign_coordinator' || composerMode === 'assign_route_conductor';
  const pickedId = composerMode === 'assign_coordinator' ? selectedCoordinatorId : selectedConductorId;

  const sendDisabled =
    busy ||
    (composerMode === 'assign_coordinator' ? !selectedCoordinatorId
      : composerMode === 'assign_route_conductor' ? !selectedConductorId
        : composerMode === 'request_vehicles' ? !requestedVehicleCount || parseInt(requestedVehicleCount, 10) < 1
          : !messageText.trim());

  const modal = composerMode && (
    <div className="fixed inset-0 bg-black/50 flex items-end sm:items-center justify-center z-50">
      <div className="bg-white rounded-t-2xl sm:rounded-2xl p-5 w-full max-w-lg sm:mx-4 space-y-4">
        <h2 className="text-lg font-bold text-gray-800">{composerTitle}</h2>
        {isPicker ? (
          <div className="max-h-[300px] overflow-y-auto border border-gray-100 rounded-lg">
            {[...onTeamPick, ...notYetPick].map((staff, i) => (
              <div key={staff.id}>
                {i === onTeamPick.length && notYetPick.length > 0 && (
                  <p className="px-3 py-2 text-xs font-semibold text-gray-500 bg-gray-50 border-b border-gray-100">
                    Not on this program yet (they will be added)
                  </p>
                )}
                <button
                  type="button"
                  onClick={() =>
                    composerMode === 'assign_coordinator'
                      ? setSelectedCoordinatorId(Number(staff.id))
                      : setSelectedConductorId(Number(staff.id))
                  }
                  className={`block w-full text-left p-3 border-b border-gray-100 text-gray-800 ${pickedId === Number(staff.id) ? 'bg-primary-50' : ''}`}
                >
                  {staff.firstname} {staff.lastname}{staff.role ? ` (${staff.role})` : ''}
                </button>
              </div>
            ))}
            {pickList.length === 0 && (
              <p className="p-3 text-sm text-gray-500">
                {composerMode === 'assign_coordinator'
                  ? 'No coordinators yet. Ask the Admin to give someone the Coordinator role, then pick them here.'
                  : 'No conductors yet. Ask the Admin to give someone the Conductor role, then pick them here.'}
              </p>
            )}
          </div>
        ) : composerMode === 'request_vehicles' ? (
          <input
            value={requestedVehicleCount}
            onChange={(e) => setRequestedVehicleCount(e.target.value.replace(/[^0-9]/g, ''))}
            inputMode="numeric"
            placeholder="Number of vehicles"
            className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
          />
        ) : (
          <textarea
            value={messageText}
            onChange={(e) => setMessageText(e.target.value)}
            rows={4}
            placeholder={composerMode === 'pause_route' ? 'Why is this route being paused?' : 'Type your message...'}
            className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
          />
        )}
        <div className="flex justify-end gap-3">
          <button type="button" onClick={closeComposer} className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg font-semibold">
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSendMessage}
            disabled={sendDisabled}
            className="px-5 py-2 bg-primary-500 text-white rounded-lg font-bold hover:bg-primary-600 disabled:opacity-60"
          >
            {isPicker ? 'Add' : composerMode === 'request_vehicles' ? 'Send Request' : 'Send'}
          </button>
        </div>
      </div>
    </div>
  );

  const backHeader = (
    <div className="flex items-center gap-3">
      <button onClick={onBack} className="p-2 text-gray-500 hover:bg-gray-100 rounded-lg" title="Back to Routes">
        <ArrowLeft className="w-5 h-5" />
      </button>
      <div>
        <h1 className="text-2xl font-bold text-gray-800">{route.name}</h1>
        <p className="text-gray-600">{formatRouteCode(route.id)}</p>
      </div>
    </div>
  );

  // ======================= Transport Lead view =======================
  if (isLead) {
    return (
      <div className="space-y-4 pb-20 max-w-3xl">
        {backHeader}

        <div className="space-y-1">
          <p className="text-[17px] font-bold text-gray-800">
            {route.name} {formatRouteCode(route.id)} {route.meeting_point_address}
          </p>
          <p className="text-xs text-gray-500">
            {[program?.name, route.pickup_time_window].filter(Boolean).join(' · ') || 'Time not set'}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-yellow-400 p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {seatShortfall > 0
                ? <AlertTriangle className="w-4 h-4 text-yellow-600" />
                : <CheckCircle className="w-4 h-4 text-green-600" />}
              <span className="text-[15px] font-bold text-yellow-600">
                {seatShortfall > 0 ? `${seatShortfall} Over Capacity` : `${Math.abs(seatShortfall)} Spare Seats`}
              </span>
            </div>
            {seatShortfall > 0 && <Badge label="SHORTAGE" tone="warning" />}
          </div>
          <p className="text-[13px] font-semibold text-yellow-600">
            {confirmedCount}/{totalAssignedSeats} Riders{seatShortfall > 0 ? ' · SHORTAGE' : ''}
          </p>
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-gray-500">
              {coordinatorName || 'Unassigned'} &middot; {(assignments[0]?.vehicle?.driver_name || detail.vehicles[0]?.driver_name) ? ('Driver: ' + (assignments[0]?.vehicle?.driver_name || detail.vehicles[0]?.driver_name)) : 'Driver pending'}
            </p>
            <div className="flex items-center gap-2">
              {coordinator && (
                <button onClick={handleRemoveCoordinator} disabled={busy} className="text-[11px] font-bold text-red-500 hover:text-red-600 disabled:opacity-60">
                  Remove
                </button>
              )}
              <button
                onClick={() => openComposer('assign_coordinator')}
                className="bg-primary-500 text-white px-2.5 py-1.5 rounded-lg text-[11px] font-bold"
              >
                {coordinator ? 'Reassign' : 'Assign'}
              </button>
            </div>
          </div>
        </div>

        <div className={card}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-primary-500" />
              <h3 className="text-[15px] font-bold text-gray-800">Conductors</h3>
            </div>
            <button
              onClick={() => { setSelectedConductorId(null); openComposer('assign_route_conductor'); }}
              className="bg-primary-500 text-white px-2.5 py-1.5 rounded-lg text-[11px] font-bold"
            >
              Add
            </button>
          </div>
          {routeConductors.length ? (
            routeConductors.map((rc) => (
              <div key={rc.id} className="flex items-center justify-between p-3 bg-gray-50 rounded-xl">
                <span className="text-sm font-bold text-gray-800">{conductorName(rc)}</span>
                <button onClick={() => handleRemoveRouteConductor(rc.conductor_id)} disabled={busy} title="Remove conductor from route" className="text-gray-400 hover:text-gray-600">
                  <XCircle className="w-5 h-5" />
                </button>
              </div>
            ))
          ) : empty('No conductors rostered onto this route yet.')}
        </div>

        <div className={card}>
          <SectionTitle icon={<User className="w-4 h-4 text-primary-500" />} title="Coordinator Report" chevron />
          {coordinatorMessage ? (
            <>
              {coordinatorMessage.type === 'urgent' && <Badge label="URGENT" tone="error" />}
              <p className="text-xs text-gray-500">{senderName(coordinatorMessage)} &middot; {formatTimeAgo(coordinatorMessage.created_at)}</p>
              <p className="text-[13px] text-gray-800">{coordinatorMessage.content}</p>
              <button onClick={() => openComposer('request_update')} className={`${secondaryBtn} w-full`}>Request Update</button>
            </>
          ) : empty('No coordinator report yet.')}
        </div>

        <div className={card}>
          <SectionTitle icon={<MessageSquare className="w-4 h-4 text-primary-500" />} title="Dispatcher Status" />
          {dispatcherMessage ? (
            <>
              <p className="text-xs text-gray-500">{senderName(dispatcherMessage, 'Dispatcher')} &middot; {formatTimeAgo(dispatcherMessage.created_at)}</p>
              <p className="text-[13px] text-gray-800">{dispatcherMessage.content}</p>
            </>
          ) : empty('No dispatcher follow-up yet.')}
        </div>

        <div className={card}>
          <SectionTitle icon={<BarChart2 className="w-4 h-4 text-primary-500" />} title="Risk Analysis & Controls" chevron />
          <div className="flex items-start gap-2 text-[13px] text-gray-800">
            {seatShortfall > 0 ? <XCircle className="w-4 h-4 text-red-500 mt-0.5 shrink-0" /> : <CheckCircle className="w-4 h-4 text-green-600 mt-0.5 shrink-0" />}
            <span>
              {seatShortfall > 0
                ? `Capacity exceeded — ${confirmedCount}/${route.expected_attendance} expected, ${seatShortfall} short on seats`
                : `Capacity sufficient — ${confirmedCount}/${route.expected_attendance} expected, ${Math.abs(seatShortfall)} spare seats`}
            </span>
          </div>
          <div className="flex items-start gap-2 text-[13px] text-gray-800">
            {seatShortfall > 0 ? <AlertTriangle className="w-4 h-4 text-yellow-600 mt-0.5 shrink-0" /> : <Square className="w-4 h-4 text-gray-400 mt-0.5 shrink-0" />}
            <span>{seatShortfall > 0 ? 'Capacity gap detected — request an additional vehicle or pause the route' : 'No capacity action needed'}</span>
          </div>
          <div className="flex items-start gap-2 text-[13px] text-gray-800">
            {pendingVehicleRequest ? <Clock className="w-4 h-4 text-yellow-600 mt-0.5 shrink-0" /> : <CheckCircle className="w-4 h-4 text-green-600 mt-0.5 shrink-0" />}
            <span>
              {pendingVehicleRequest
                ? `Vehicle request pending — ${pendingVehicleRequest.requested_count - pendingVehicleRequest.fulfilled_count} of ${pendingVehicleRequest.requested_count} still needed`
                : 'No pending vehicle request'}
            </span>
          </div>
          {route.status === 'paused' ? (
            <div className="space-y-2">
              {!!route.pause_reason && <p className="text-[13px] text-yellow-600">Paused: {route.pause_reason}</p>}
              <button onClick={handleResumeRoute} disabled={busy} className="w-full py-2.5 bg-yellow-500 text-white rounded-xl text-xs font-bold hover:bg-yellow-600 disabled:opacity-60">
                {busy ? 'Resuming…' : 'Resume Route'}
              </button>
            </div>
          ) : (
            <button onClick={() => openComposer('pause_route')} disabled={busy} className="w-full py-2.5 bg-yellow-500 text-white rounded-xl text-xs font-bold hover:bg-yellow-600 disabled:opacity-60">
              Pause Route
            </button>
          )}
        </div>

        <div className={card}>
          <div className="flex bg-gray-100 rounded-lg p-1 gap-1">
            {(['unread', 'all', 'summary'] as LogTab[]).map((tab) => (
              <button
                key={tab}
                onClick={() => setLogTab(tab)}
                className={`flex-1 py-1.5 rounded-md text-xs font-bold ${logTab === tab ? 'bg-primary-500 text-white' : 'text-gray-600'}`}
              >
                {tab.toUpperCase()}
              </button>
            ))}
          </div>
          <h3 className="text-[15px] font-bold text-gray-800">Route Log</h3>
          {filteredLogMessages.length === 0 ? (
            empty(logTab === 'unread' ? 'No unread messages.' : 'No messages yet.')
          ) : (
            filteredLogMessages.slice(0, 5).map((item, index) => (
              <div key={`${item.id}-${index}`} className="flex gap-3">
                <span className="text-xs text-gray-500 w-14 shrink-0">
                  {new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
                <div>
                  <p className="text-[13px] font-bold text-gray-800">{senderName(item, 'System')}</p>
                  <p className="text-[13px] text-gray-700">{item.content}</p>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Web-only extras: vehicles, vehicle requests, status and alert handling */}
        {assignedVehicles}

        <div className={card}>
          <h3 className="text-[15px] font-bold text-gray-800">Vehicle Requests</h3>
          {vehicleRequests.length ? (
            vehicleRequests.map((r) => (
              <div key={r.id} className="flex items-center justify-between p-3 bg-gray-50 rounded-xl">
                <div>
                  <p className="text-sm font-medium text-gray-700">{r.requested_count} vehicle(s) requested</p>
                  <p className="text-xs text-gray-500">{r.notes || 'No notes'}</p>
                </div>
                <span className={`text-xs px-2 py-1 rounded-full ${r.status === 'pending' ? 'bg-yellow-100 text-yellow-700' : r.status === 'fulfilled' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-700'}`}>
                  {r.status}
                </span>
              </div>
            ))
          ) : empty('No vehicle requests for this route.')}
        </div>

        <div className={card}>
          <h3 className="text-[15px] font-bold text-gray-800">Route Status</h3>
          <div className="flex flex-wrap items-center gap-3">
            <span className={`px-3 py-1 rounded-full text-xs font-medium ${getStatusColor(route.status)}`}>{route.status.replace('_', ' ')}</span>
            <select
              value={statusChoice}
              onChange={(e) => setStatusChoice(e.target.value as TransportRouteStatus)}
              className="px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
            >
              {ROUTE_STATUS_OPTIONS.map((s) => (
                <option key={s} value={s}>{s.replace('_', ' ')}</option>
              ))}
            </select>
            <button onClick={handleUpdateStatus} disabled={busy} className={primaryBtn}>Update Status</button>
          </div>
        </div>

        <div className={card}>
          <h3 className="text-[15px] font-bold text-gray-800">Route Alerts</h3>
          {alerts.length ? (
            alerts.map((a) => (
              <div key={a.id} className="flex items-start justify-between p-3 bg-gray-50 rounded-xl">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-orange-500 mt-0.5" />
                  <div>
                    <p className="text-sm font-medium text-gray-700">{a.title}</p>
                    <p className="text-xs text-gray-500">{a.description}</p>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button onClick={() => handleAlertInProgress(a.id)} disabled={busy} className="p-1 text-yellow-600 hover:bg-yellow-100 rounded" title="Mark In Progress">
                    <Clock className="w-4 h-4" />
                  </button>
                  <button onClick={() => run(() => transportApi.escalateTransportAlert(a.id))} disabled={busy} className="p-1 text-orange-600 hover:bg-orange-100 rounded" title="Escalate">
                    <ArrowUpCircle className="w-4 h-4" />
                  </button>
                  <button onClick={() => handleResolveAlert(a.id)} disabled={busy} className="p-1 text-green-600 hover:bg-green-100 rounded" title="Resolve">
                    <CheckCircle className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          ) : empty('No alerts for this route.')}
        </div>

        <div className="fixed bottom-0 left-0 right-0 lg:left-64 bg-white border-t border-gray-200 p-3 flex gap-3 z-30">
          <button onClick={() => openComposer('reply')} className="flex-1 py-3 bg-primary-500 text-white rounded-xl text-xs font-bold hover:bg-primary-600">
            Message Dispatcher
          </button>
          <button onClick={() => navigate('/transport?page=emergency-push')} className="flex-1 py-3 bg-gray-800 text-white rounded-xl text-xs font-bold hover:bg-gray-900">
            Broadcast to Route
          </button>
        </div>

        {modal}
      </div>
    );
  }

  // ======================= Coordinator / dispatcher view =======================
  return (
    <div className="space-y-4 max-w-3xl">
      {backHeader}

      <div className="space-y-1">
        <p className="text-[17px] font-bold text-gray-800">{formatRouteCode(route.id)} {route.name}</p>
        <p className="text-xs text-gray-500">Program: {program?.name || '-'}</p>
      </div>

      {seatShortfall > 0 && (
        <div className="bg-white rounded-2xl border border-yellow-400 p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-yellow-600" />
              <span className="text-[15px] font-bold text-yellow-600">Capacity Shortage</span>
            </div>
            <Badge label="SHORTAGE" tone="warning" />
          </div>
          <p className="text-[13px] font-semibold text-yellow-600">
            {seatShortfall} Over Capacity | {confirmedCount}/{totalAssignedSeats} Riders
          </p>
          <p className="text-xs text-gray-500">Assigned coordinator: {coordinatorName || 'Unassigned'}</p>
        </div>
      )}

      <div className={card}>
        <SectionTitle icon={<MessageSquare className="w-4 h-4 text-primary-500" />} title="Coordinator Communication" chevron />
        {latestMessage ? (
          <>
            <div className="flex items-center gap-2">
              <Badge label={latestMessage.type.toUpperCase()} tone="info" />
              <span className="text-xs text-gray-500">Last &middot; {formatTimeAgo(latestMessage.created_at)}</span>
            </div>
            <div className="bg-gray-50 rounded-xl p-3 space-y-1.5">
              <p className="text-[13px] text-gray-800">{latestMessage.content}</p>
              <p className="text-[11px] text-gray-500">{senderName(latestMessage)} &middot; {formatTimeAgo(latestMessage.created_at)}</p>
            </div>
          </>
        ) : empty('No coordinator messages yet.')}
        <div className="flex gap-2">
          <button onClick={() => openComposer('reply')} className={`${primaryBtn} flex-1`}>Reply to Coordinator</button>
          <button onClick={() => openComposer('request_update')} className={`${secondaryBtn} flex-1`}>Request Update</button>
        </div>
        <button
          onClick={handleEscalate}
          disabled={!primaryAlert || busy}
          className="flex items-center justify-between w-full px-3 py-3 rounded-xl border border-red-400 text-red-600 font-bold text-[13px] disabled:opacity-60"
        >
          <span className="flex items-center gap-2"><AlertTriangle className="w-4 h-4" />Escalate to Transport Lead</span>
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      <div className="space-y-2.5">
        <h3 className="text-[15px] font-bold text-gray-800">Route Actions</h3>
        <button
          onClick={handleProceedAsPlanned}
          disabled={busy}
          className="flex items-center justify-between w-full px-3 py-3 rounded-xl border border-green-400 text-green-700 font-bold text-[13px] bg-white disabled:opacity-60"
        >
          <span className="flex items-center gap-2"><CheckCircle className="w-4 h-4" />{busy ? 'Confirming...' : 'Proceed as Planned'}</span>
          <ChevronRight className="w-4 h-4" />
        </button>
        <div className="grid grid-cols-2 gap-3">
          <button onClick={() => openComposer('request_ahead')} className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-left">
            <p className="text-sm font-bold text-blue-700">Request</p>
            <p className="text-xs text-blue-700">Ahead</p>
          </button>
          {user?.selectedRole === 'transport_coordinator' && (
            <button onClick={() => openComposer('request_vehicles')} className="p-3 rounded-xl bg-yellow-50 border border-yellow-300 text-left">
              <p className="text-sm font-bold text-yellow-700">Request Additional</p>
              <p className="text-xs text-yellow-700">Vehicle</p>
            </button>
          )}
        </div>
      </div>

      {assignedVehicles}

      <div className="space-y-2">
        <h3 className="text-[15px] font-bold text-gray-800">Conductors on This Route</h3>
        {routeConductors.length ? (
          routeConductors.map((rc) => (
            <div key={rc.id} className="p-3 bg-white border border-gray-100 rounded-xl">
              <span className="text-sm font-bold text-gray-800">{conductorName(rc)}</span>
            </div>
          ))
        ) : empty('No conductors rostered onto this route yet.')}
      </div>


      {latestLog && (
        <div className="bg-white rounded-xl border border-gray-100 p-3 space-y-1">
          <p className="text-sm font-bold text-gray-800">Latest Route Data</p>
          <p className="text-xs text-gray-700">Count: {latestLog.confirmed_live_count}</p>
          <p className="text-xs text-gray-700">Status: {latestLog.route_status}</p>
          {latestLog.notes ? <p className="text-xs text-gray-700">Notes: {latestLog.notes}</p> : null}
        </div>
      )}

      {modal}
    </div>
  );
};

export default RouteDetail;
