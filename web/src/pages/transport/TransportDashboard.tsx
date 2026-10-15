import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Calendar,
  Route,
  Truck,
  AlertTriangle,
  CheckCircle,
  ArrowUpRight,
  ArrowDownRight,
  RefreshCw,
  Car,
  GitBranch,
  Bus,
  MessageCircle,
  PlusCircle,
  Star,
  Map as MapIcon,
  List as ListIcon,
} from 'lucide-react';
import { TileGrid, COLORS } from '../../components/dashboard/DashboardParts';
import ForYouCard from '../../components/shared/ForYouCard';
import { GuideCard } from '../../components/shared/AttendanceCard';
import { useAuth } from '../../hooks/useAuth';
import { transportApi, chatApi } from '../../services/api';
import {
  TransportProgram,
  TransportProgramStatus,
  TransportAlert,
  TransportRoute,
  TransportMessage,
  TransportTeamGroup,
  VehicleRequest,
  TransportFleetVehicle,
} from '../../types';
import EmergencyAlertButton from '../shared/EmergencyAlertButton';
import RouteDetail from './RouteDetail';
import { getDispatcherId } from '../../utils/transportDispatcher';

const formatRouteCode = (id?: number) => `KSF-${String(id || 0).padStart(4, '0')}`;

// Forward-only status progression, same as the phone's Transport Lead
// dashboard (frontend/src/features/transport/screens/TransportLeadDashboardScreen.tsx)
// - the backend itself doesn't enforce ordering, so the UI shouldn't offer
// anything but the correct next step.
const NEXT_PROGRAM_STATUS: Partial<Record<TransportProgramStatus, TransportProgramStatus>> = {
  planned: 'pickup_active',
  pickup_active: 'return_active',
  return_active: 'closed',
};

const NEXT_PROGRAM_STATUS_LABEL: Partial<Record<TransportProgramStatus, string>> = {
  planned: 'Start Pickup',
  pickup_active: 'Start Return',
  return_active: 'Close Program',
};

const formatTimeAgo = (iso?: string) => {
  if (!iso) return 'Now';
  const diffMinutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (diffMinutes < 60) return `${diffMinutes} min ago`;
  if (diffMinutes < 1440) return `${Math.floor(diffMinutes / 60)} hr ago`;
  return `${Math.floor(diffMinutes / 1440)} day ago`;
};

type QueueItem = {
  id: string;
  kind: 'route' | 'alert' | 'message';
  routeId?: number;
  timestamp: string;
  title: string;
  subtitle: string;
  badge: string;
  badgeType: 'error' | 'warning' | 'info';
  alertId?: number;
};

const getRouteStatusBadge = (route: TransportRoute) => {
  if (route.status === 'paused') return { label: 'Paused', type: 'warning' as const };
  if ((route.capacity_gap ?? 0) < 0) return { label: 'Critical Gap', type: 'error' as const };
  switch (route.status) {
    case 'completed': return { label: 'Completed', type: 'success' as const };
    case 'pickup_done': return { label: 'At Venue', type: 'success' as const };
    case 'loading': return { label: 'Loading...', type: 'warning' as const };
    case 'return': return { label: 'Return Trip', type: 'info' as const };
    case 'active': return { label: 'In Transit', type: 'info' as const };
    default: return { label: 'Standby', type: 'neutral' as const };
  }
};

const badgeClasses: Record<string, string> = {
  error: 'bg-red-100 text-red-700',
  warning: 'bg-orange-100 text-orange-700',
  info: 'bg-blue-100 text-blue-700',
  success: 'bg-green-100 text-green-700',
  neutral: 'bg-gray-100 text-gray-700',
};

const TransportDashboard: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isLead = user?.selectedRole !== 'transport_dispatcher';

  const [programs, setPrograms] = useState<TransportProgram[]>([]);
  const [routes, setRoutes] = useState<TransportRoute[]>([]);
  const [alerts, setAlerts] = useState<TransportAlert[]>([]);
  const [routeMessages, setRouteMessages] = useState<Record<number, TransportMessage[]>>({});
  const [team, setTeam] = useState<TransportTeamGroup[]>([]);
  const [pendingRequests, setPendingRequests] = useState<VehicleRequest[]>([]);
  const [allVehicles, setAllVehicles] = useState<TransportFleetVehicle[]>([]);
  const [activeVehicles, setActiveVehicles] = useState<TransportFleetVehicle[]>([]);
  const [fulfillingId, setFulfillingId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<string>('');
  const [selectedRouteId, setSelectedRouteId] = useState<number | null>(null);
  const [advancingProgramId, setAdvancingProgramId] = useState<number | null>(null);
  const [escalatingId, setEscalatingId] = useState<number | null>(null);
  const [messagingDispatcher, setMessagingDispatcher] = useState(false);

  // Same pick as the phone: the program currently in pickup, falling back
  // to the first one, so the dashboard has one obvious "current" program.
  const activeProgram = useMemo(
    () => programs.find((p) => p.status === 'pickup_active') || programs[0],
    [programs]
  );

  const fetchDashboard = useCallback(async () => {
    try {
      // G: the backend's /transport/dashboard/overview always 400s without a
      // program_id (it's GetProgramOverview underneath, a per-program
      // metrics call, not the org-wide aggregate this screen's old
      // TransportDashboardOverview shape assumed) - so this used to throw
      // inside Promise.all and silently fail the ENTIRE fetch, programs and
      // routes included, any time a program existed to show. There's no
      // backend endpoint that returns that aggregate shape at all, so the
      // stat tiles below are computed from the same program/route/vehicle/
      // alert data already fetched for the rest of this page instead.
      const [programsRes, pendingRes, vehiclesRes] = await Promise.all([
        transportApi.getAllTransportPrograms(),
        transportApi.getPendingVehicleRequests(),
        transportApi.getAllTransportVehicles(),
      ]);

      if (pendingRes.success) setPendingRequests(pendingRes.data || []);
      if (vehiclesRes.success) {
        setAllVehicles(vehiclesRes.data || []);
        setActiveVehicles((vehiclesRes.data || []).filter((v) => v.is_active));
      }

      let currentProgram: TransportProgram | undefined;
      if (programsRes.success && programsRes.data) {
        const activePrograms = programsRes.data.filter((p) => p.status !== 'closed');
        setPrograms(activePrograms);
        currentProgram = activePrograms.find((p) => p.status === 'pickup_active') || activePrograms[0];
      }

      if (currentProgram) {
        const [routesRes, alertsRes] = await Promise.all([
          transportApi.getTransportRoutesByProgram(currentProgram.id),
          transportApi.getProgramAlerts(currentProgram.id),
        ]);
        const liveRoutes = routesRes.success ? routesRes.data || [] : [];
        setRoutes(liveRoutes);
        setAlerts(alertsRes.success ? (alertsRes.data || []).filter((a) => !a.is_resolved) : []);

        // Route-scoped message threads feed the Dispatcher's Action Queue
        // and the Active Routes Monitor's unread badge - fetched for every
        // route in the active program, same scope the phone pulls (it only
        // ever fetches its first 3 routes; this program's route count is
        // small enough that fetching all of them is fine).
        const messageEntries = await Promise.all(
          liveRoutes.map(async (route) => {
            const res = await transportApi.getTransportMessages(route.id);
            return [route.id, res.success ? res.data || [] : []] as const;
          })
        );
        setRouteMessages(Object.fromEntries(messageEntries));
      } else {
        setRoutes([]);
        setAlerts([]);
        setRouteMessages({});
      }

      if (isLead) {
        const teamRes = await transportApi.getMyTransportTeam();
        if (teamRes.success) setTeam(teamRes.data || []);
      }
    } catch (error) {
      console.error('Failed to fetch dashboard data:', error);
    } finally {
      setLoading(false);
      setLastUpdated(new Date().toLocaleTimeString());
    }
  }, [isLead]);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  const handleFulfillRequest = async (request: VehicleRequest) => {
    const stillNeeded = request.requested_count - request.fulfilled_count;
    const vehicleIds = activeVehicles.slice(0, stillNeeded).map((v) => v.id);
    if (vehicleIds.length < stillNeeded) {
      alert(`This request needs ${stillNeeded} vehicle(s), but only ${vehicleIds.length} are currently active in the fleet.`);
      return;
    }
    setFulfillingId(request.id);
    try {
      await transportApi.fulfillVehicleRequest(request.id, vehicleIds);
      fetchDashboard();
    } catch (error) {
      console.error('Failed to fulfill vehicle request:', error);
      alert('Failed to fulfill this request. Please try again.');
    } finally {
      setFulfillingId(null);
    }
  };

  const handleAdvanceProgramStatus = async (programId: number, nextStatus: TransportProgramStatus) => {
    setAdvancingProgramId(programId);
    try {
      await transportApi.updateTransportProgramStatus(programId, nextStatus);
      fetchDashboard();
    } catch (error) {
      console.error('Failed to update program status:', error);
      alert('Failed to update the program status. Please try again.');
    } finally {
      setAdvancingProgramId(null);
    }
  };

  const handleEscalateAlert = async (alertId: number) => {
    setEscalatingId(alertId);
    try {
      await transportApi.escalateTransportAlert(alertId);
      fetchDashboard();
    } catch (error) {
      console.error('Failed to escalate alert:', error);
    } finally {
      setEscalatingId(null);
    }
  };

  // Gets (or creates) the direct chat with this program's dispatcher and
  // opens Team Chat on it - the closest web equivalent of the phone's
  // router.push({ pathname: '/(app)/chat', params: { startUserId } }) deep
  // link, since Team Chat itself has no concept of opening to a specific
  // conversation on load. Falls back to the bare chat list if there's no
  // dispatcher on record for this operation.
  const handleMessageDispatcher = async () => {
    const dispatcherId = getDispatcherId(team, activeProgram);
    if (!dispatcherId) {
      navigate('/transport?page=chat');
      return;
    }
    setMessagingDispatcher(true);
    try {
      await chatApi.createDirectChat(dispatcherId);
    } catch (error) {
      console.error('Failed to open chat with dispatcher:', error);
    } finally {
      setMessagingDispatcher(false);
      navigate('/transport?page=chat');
    }
  };

  // routes with a real seat shortfall (capacity_gap: seats minus confirmed
  // riders, negative = short), worst shortage first - same rule the phone
  // and the Dispatcher's route-status badge below both use.
  const flaggedRoutes = useMemo(
    () => routes.filter((r) => (r.capacity_gap ?? 0) < 0).sort((a, b) => (a.capacity_gap ?? 0) - (b.capacity_gap ?? 0)),
    [routes]
  );

  const criticalAlerts = useMemo(
    () => alerts.filter((a) => a.severity === 'critical' || a.severity === 'high'),
    [alerts]
  );

  // Dispatcher's unified priority queue: capacity/loading routes + active
  // alerts + unread route messages, critical first then most recent -
  // mirrors DispatcherDashboardScreen.tsx's queueItems.
  const queueItems = useMemo<QueueItem[]>(() => {
    const routeItems: QueueItem[] = routes
      .filter((r) => (r.capacity_gap ?? 0) < 0 || r.status === 'loading')
      .map((r) => ({
        id: `route-${r.id}`,
        kind: 'route',
        routeId: r.id,
        timestamp: new Date().toISOString(),
        title: (r.capacity_gap ?? 0) < 0 ? 'Capacity Shortage' : 'Loading in Progress',
        subtitle: (r.capacity_gap ?? 0) < 0
          ? `Needs +${Math.abs(r.capacity_gap ?? 0)} seats | ${r.name}`
          : `Currently loading at ${r.meeting_point_address}`,
        badge: (r.capacity_gap ?? 0) < 0 ? 'CRITICAL' : 'MONITOR',
        badgeType: (r.capacity_gap ?? 0) < 0 ? 'error' : 'warning',
      }));

    const alertItems: QueueItem[] = alerts.map((a) => ({
      id: `alert-${a.id}`,
      kind: 'alert',
      routeId: a.route_id,
      alertId: a.id,
      timestamp: a.created_at,
      title: a.title,
      subtitle: `${a.description || ''} | ${formatRouteCode(a.route_id)}`.trim(),
      badge: a.severity === 'critical' || a.severity === 'high' ? 'URGENT ALERT' : 'ACTION REQUIRED',
      badgeType: a.severity === 'critical' || a.severity === 'high' ? 'error' : a.severity === 'medium' ? 'warning' : 'info',
    }));

    const messageItems: QueueItem[] = Object.values(routeMessages)
      .flat()
      .filter((m) => !m.is_read)
      .map((m) => ({
        id: `message-${m.id}`,
        kind: 'message',
        routeId: m.route_id,
        timestamp: m.created_at,
        title: m.type === 'urgent' ? 'Route Update' : 'Dispatcher Message',
        subtitle: `${m.content} | ${formatRouteCode(m.route_id)}`,
        badge: m.type === 'urgent' ? 'MESSAGE' : 'REPLY',
        badgeType: 'info',
      }));

    return [...routeItems, ...alertItems, ...messageItems].sort((a, b) => {
      const aPriority = a.badge === 'CRITICAL' || a.badge === 'URGENT ALERT' ? 2 : 1;
      const bPriority = b.badge === 'CRITICAL' || b.badge === 'URGENT ALERT' ? 2 : 1;
      if (aPriority !== bPriority) return bPriority - aPriority;
      return new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime();
    });
  }, [routes, alerts, routeMessages]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-500"></div>
      </div>
    );
  }

  // Active Routes counts the current program's routes only (same scope the
  // phone's own activeRouteCount uses) - there's no working backend
  // endpoint for an org-wide figure (see the fetchDashboard comment above).
  const activeRouteCount = routes.filter((r) => r.status === 'active' || r.status === 'loading').length;

  const statCards = [
    {
      title: 'Active Programs',
      value: programs.length,
      icon: Calendar,
      color: 'bg-blue-500',
      change: programs.length > 0 ? `${programs.length} in progress` : 'No active programs',
      trend: programs.length > 0 ? 'up' : 'stable',
    },
    {
      title: 'Active Routes',
      value: activeRouteCount,
      icon: Route,
      color: 'bg-green-500',
      change: `${routes.length} total this program`,
      trend: 'stable',
    },
    {
      title: 'Available Vehicles',
      value: `${activeVehicles.length}/${allVehicles.length}`,
      icon: Truck,
      color: 'bg-purple-500',
      change: `${activeVehicles.length} ready`,
      trend: 'stable',
    },
    {
      title: 'Active Alerts',
      value: alerts.length,
      icon: AlertTriangle,
      color: alerts.length > 0 ? 'bg-red-500' : 'bg-gray-500',
      change: alerts.length > 0 ? 'Requires attention' : 'All clear',
      trend: alerts.length > 0 ? 'down' : 'stable',
    },
  ];

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'planned': return 'bg-gray-100 text-gray-700';
      case 'pickup_active': return 'bg-green-100 text-green-700';
      case 'return_active': return 'bg-orange-100 text-orange-700';
      case 'closed': return 'bg-red-100 text-red-700';
      default: return 'bg-gray-100 text-gray-700';
    }
  };

  const getAlertSeverityColor = (severity: string) => {
    switch (severity) {
      case 'critical': return 'bg-red-50 border-red-200 text-red-700';
      case 'high': return 'bg-orange-50 border-orange-200 text-orange-700';
      case 'medium': return 'bg-yellow-50 border-yellow-200 text-yellow-700';
      case 'low': return 'bg-blue-50 border-blue-200 text-blue-700';
      default: return 'bg-gray-50 border-gray-200 text-gray-700';
    }
  };

  if (selectedRouteId !== null) {
    return (
      <RouteDetail
        routeId={selectedRouteId}
        onBack={() => {
          setSelectedRouteId(null);
          fetchDashboard();
        }}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">{isLead ? 'Transport Lead Dashboard' : 'Dispatcher Dashboard'}</h1>
          <p className="text-gray-600">{activeProgram?.name || (isLead ? 'Transport Command' : 'Transport Operations')}</p>
        </div>
        <div className="flex items-center space-x-4">
          <span className="text-sm text-gray-500">
            Last updated: {lastUpdated}
          </span>
          <button
            onClick={fetchDashboard}
            className="p-2 text-gray-600 hover:bg-gray-100 rounded-lg"
            title="Refresh"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div data-tour="trn.emergency_button"><EmergencyAlertButton basePath="/transport" /></div>

      <div className="max-w-3xl space-y-4"><GuideCard /><ForYouCard /></div>

      {/* Quick Actions (Lead) / Quick Links (Dispatcher) - same tiles as the phone. */}
      <div className="space-y-3">
        <h2 className="text-xl font-extrabold text-gray-900">{isLead ? 'Quick Actions' : 'Quick Links'}</h2>
        <div className="max-w-3xl">
          <TileGrid items={isLead ? [
            { Icon: PlusCircle, color: COLORS.info, title: 'Add Program', subtitle: 'Create a new transport program', tour: 'trn.add_program_tile', onClick: () => navigate('/transport?page=programs') },
            { Icon: GitBranch, color: COLORS.info, title: 'Add Route', subtitle: 'Create a new route for a program', tour: 'trn.add_route_tile', onClick: () => navigate('/transport?page=routes') },
            { Icon: Star, color: COLORS.info, title: 'My Team', subtitle: 'Lead duties for this operation', tour: 'team.my_team', onClick: () => navigate('/transport?page=myteam') },
            { Icon: MapIcon, color: COLORS.info, title: 'Central Map', subtitle: 'Live operations map', onClick: () => navigate('/transport?page=central-map') },
            { Icon: ListIcon, color: COLORS.info, title: 'Operations Log', subtitle: 'Activity log', tour: 'trn.ops_log_tile', onClick: () => navigate('/transport?page=operations') },
          ] : [
            { Icon: ListIcon, color: COLORS.info, title: 'Operations Log', subtitle: 'Activity log', tour: 'trn.ops_log_tile', onClick: () => navigate('/transport?page=operations') },
          ]} />
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {statCards.map((stat, index) => {
          const Icon = stat.icon;
          return (
            <div
              key={index}
              className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 hover:shadow-md transition-shadow"
            >
              <div className="flex items-center justify-between">
                <div className={`p-3 rounded-lg ${stat.color}`}>
                  <Icon className="w-6 h-6 text-white" />
                </div>
                {stat.trend === 'up' && (
                  <ArrowUpRight className="w-4 h-4 text-green-500" />
                )}
                {stat.trend === 'down' && (
                  <ArrowDownRight className="w-4 h-4 text-red-500" />
                )}
              </div>
              <div className="mt-4">
                <h3 className="text-3xl font-bold text-gray-800">{stat.value}</h3>
                <p className="text-sm font-medium text-gray-600 mt-1">{stat.title}</p>
                <p className="text-xs text-gray-400 mt-1">{stat.change}</p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Lead-only: routes genuinely short on seats, with the same
          Split Route / Add Vehicle / Message Dispatcher resolution actions
          the phone's "Command Resolutions Required" section offers. */}
      {isLead && (
        <div data-tour="trn.resolutions" className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
          <h3 className="text-lg font-semibold text-gray-800 mb-4">
            Command Resolutions Required ({flaggedRoutes.length})
          </h3>
          {flaggedRoutes.length === 0 ? (
            <div className="flex flex-col items-center py-8 gap-2 text-center">
              <CheckCircle className="w-10 h-10 text-green-500" />
              <p className="text-gray-500">All routes within capacity</p>
            </div>
          ) : (
            <div className="space-y-3">
              {flaggedRoutes.map((route) => (
                <div key={route.id} className="p-4 rounded-lg border-l-4 border-red-500 bg-red-50/40 border border-red-100">
                  <div className="flex items-center justify-between gap-3 mb-2">
                    <span className="font-semibold text-gray-800">{route.name} {formatRouteCode(route.id)}</span>
                    <span className="px-2 py-1 rounded text-xs font-bold bg-red-100 text-red-700">
                      SHORTAGE: {Math.abs(route.capacity_gap ?? 0)}
                    </span>
                  </div>
                  <p className="text-sm text-gray-600 mb-3">
                    {route.expected_attendance} Expected | {route.meeting_point_address}
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setSelectedRouteId(route.id)}
                      className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-red-600 text-white text-sm font-medium hover:bg-red-700"
                    >
                      <GitBranch className="w-3.5 h-3.5" /> Split Route
                    </button>
                    <button
                      onClick={() => navigate('/transport?page=assignments')}
                      className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-blue-100 text-blue-700 text-sm font-medium hover:bg-blue-200"
                    >
                      <Bus className="w-3.5 h-3.5" /> Add Vehicle
                    </button>
                    <button
                      onClick={handleMessageDispatcher}
                      disabled={messagingDispatcher}
                      title="Message Dispatcher"
                      className="px-3 py-2 rounded-lg bg-gray-200 text-gray-700 hover:bg-gray-300 disabled:opacity-60"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Dispatcher-only: the unified priority queue (capacity/loading
          routes + active alerts + unread route messages), same ranking as
          DispatcherDashboardScreen.tsx's queueItems. */}
      {!isLead && (
        <div data-tour="trn.action_queue" className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-semibold text-gray-800">Action Queue ({queueItems.length})</h3>
          </div>
          <div className="grid grid-cols-3 gap-3 mb-4">
            <div className="rounded-lg border border-red-200 p-3 text-center">
              <p className="text-xl font-bold text-red-600">{queueItems.filter((i) => i.badgeType === 'error').length}</p>
              <p className="text-xs text-gray-500 uppercase">Critical</p>
            </div>
            <div className="rounded-lg border border-orange-200 p-3 text-center">
              <p className="text-xl font-bold text-orange-600">{queueItems.filter((i) => i.badgeType === 'warning').length}</p>
              <p className="text-xs text-gray-500 uppercase">Pending</p>
            </div>
            <div className="rounded-lg border border-blue-200 p-3 text-center">
              <p className="text-xl font-bold text-blue-600">{queueItems.filter((i) => i.badgeType === 'info').length}</p>
              <p className="text-xs text-gray-500 uppercase">Messages</p>
            </div>
          </div>

          {queueItems.length === 0 ? (
            <p className="text-gray-500 text-center py-8">No pending tasks or unread route messages.</p>
          ) : (
            <div className="space-y-3">
              {queueItems.map((item) => (
                <div key={item.id} className="p-4 rounded-lg border border-gray-100 bg-gray-50">
                  <div className="flex items-center justify-between gap-3 mb-1.5">
                    <span className="font-semibold text-gray-800 text-sm">{item.title}</span>
                    <span className={`px-2 py-0.5 rounded text-xs font-bold ${badgeClasses[item.badgeType]}`}>
                      {item.badge}
                    </span>
                  </div>
                  <p className="text-sm text-gray-600 mb-3">{item.subtitle}</p>
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-gray-400">{formatTimeAgo(item.timestamp)}</span>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => (item.routeId ? setSelectedRouteId(item.routeId) : navigate('/transport?page=alerts'))}
                        className="px-3 py-1.5 rounded-lg bg-gray-600 text-white text-xs font-medium hover:bg-gray-700"
                      >
                        {item.kind === 'route' ? 'Progress' : 'Reply'}
                      </button>
                      {item.kind === 'alert' && item.alertId ? (
                        <button
                          onClick={() => handleEscalateAlert(item.alertId!)}
                          disabled={escalatingId === item.alertId}
                          className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-medium hover:bg-red-700 disabled:opacity-60"
                        >
                          Escalate
                        </button>
                      ) : null}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Pending Vehicle Requests */}
      <div data-tour="trn.vehicle_requests" className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
        <h3 className="text-lg font-semibold text-gray-800 mb-4">Pending Vehicle Requests ({pendingRequests.length})</h3>
        {pendingRequests.length === 0 ? (
          <p className="text-gray-500 text-center py-8">No pending vehicle requests</p>
        ) : (
          <div className="space-y-3">
            {pendingRequests.map((request) => (
              <div key={request.id} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                <div className="flex items-start space-x-3">
                  <Car className="w-5 h-5 text-primary-500 flex-shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-medium text-gray-700">
                      {request.route?.name || `Route #${request.route_id}`} needs {request.requested_count - request.fulfilled_count} vehicle(s)
                    </p>
                    <p className="text-xs text-gray-500">
                      {request.notes || `Requested by ${request.coordinator ? `${request.coordinator.firstname} ${request.coordinator.lastname}` : 'coordinator'}`}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => handleFulfillRequest(request)}
                  data-tour="trn.fulfill_button"
                  disabled={fulfillingId === request.id}
                  className="px-3 py-1 bg-primary-500 text-white rounded-lg text-sm hover:bg-primary-600 disabled:opacity-60"
                >
                  {fulfillingId === request.id ? 'Fulfilling...' : 'Fulfill'}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Quick Actions & Status */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Active Programs - Lead gets the full resolution toolkit, Dispatcher the plain list */}
        <div data-tour={isLead ? 'trn.programs_overview' : undefined} className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
          <h3 className="text-lg font-semibold text-gray-800 mb-4">
            {isLead ? 'Programs Overview' : 'Active Programs'}
          </h3>
          {programs.length === 0 ? (
            <p className="text-gray-500 text-center py-8">No active programs</p>
          ) : isLead ? (
            <div className="space-y-4">
              {programs.map((program) => {
                const programRoutes = program.id === activeProgram?.id ? routes : [];
                const programIssues = programRoutes.filter((r) => (r.capacity_gap ?? 0) < 0).length;
                const nextStatus = NEXT_PROGRAM_STATUS[program.status];

                return (
                  <div key={program.id} className="p-4 bg-gray-50 rounded-lg">
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="font-medium text-gray-700">{program.name}</span>
                      <span className={`px-2 py-1 rounded-full text-xs font-medium ${getStatusColor(program.status)}`}>
                        {program.status.replace('_', ' ')}
                      </span>
                    </div>
                    {programIssues > 0 && (
                      <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-orange-100 text-orange-700 text-xs font-bold mb-2">
                        <AlertTriangle className="w-3 h-3" /> CAPACITY ISSUES
                      </div>
                    )}
                    <p className="text-xs text-gray-500 mb-3">
                      {programRoutes.length} routes · Last updated {formatTimeAgo(program.updated_at)}
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        onClick={() => navigate('/transport?page=chat')}
                        className="px-3 py-1.5 rounded-lg bg-orange-100 text-orange-700 text-xs font-semibold hover:bg-orange-200"
                      >
                        Follow Up
                      </button>
                      <button
                        onClick={handleMessageDispatcher}
                        disabled={messagingDispatcher}
                        className="px-3 py-1.5 rounded-lg bg-primary-700 text-white text-xs font-semibold hover:bg-primary-800 disabled:opacity-60"
                      >
                        Message Dispatcher
                      </button>
                      {nextStatus && (
                        <button
                          onClick={() => handleAdvanceProgramStatus(program.id, nextStatus)}
                          disabled={advancingProgramId === program.id}
                          className="px-3 py-1.5 rounded-lg bg-green-600 text-white text-xs font-semibold hover:bg-green-700 disabled:opacity-60"
                        >
                          {advancingProgramId === program.id ? 'Updating…' : NEXT_PROGRAM_STATUS_LABEL[program.status]}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-4">
              {programs.slice(0, 5).map((program) => (
                <div key={program.id} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                  <div className="flex items-center space-x-3">
                    <div className={`w-2 h-2 rounded-full ${
                      program.status === 'pickup_active' ? 'bg-green-500' :
                      program.status === 'return_active' ? 'bg-orange-500' : 'bg-yellow-500'
                    }`}></div>
                    <span className="font-medium text-gray-700">{program.name}</span>
                  </div>
                  <span className={`px-2 py-1 rounded-full text-xs font-medium ${getStatusColor(program.status)}`}>
                    {program.status.replace('_', ' ')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Alerts */}
        <div data-tour="trn.alerts_section" className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
          <h3 className="text-lg font-semibold text-gray-800 mb-4">
            Alerts - {criticalAlerts.length} Critical / {alerts.length - criticalAlerts.length} Pending
          </h3>
          {alerts.length === 0 ? (
            <p className="text-gray-500 text-center py-8">No active alerts</p>
          ) : (
            <div className="space-y-3">
              {alerts.slice(0, 4).map((alert) => (
                <div
                  key={alert.id}
                  className={`p-3 rounded-lg flex items-start space-x-3 ${getAlertSeverityColor(alert.severity)}`}
                >
                  <AlertTriangle className="w-5 h-5 flex-shrink-0" />
                  <div className="flex-1">
                    <p className="text-sm font-medium">{alert.title}</p>
                    {alert.description && (
                      <p className="text-xs mt-1 opacity-75">{alert.description}</p>
                    )}
                    <p className="text-xs mt-1 opacity-50">
                      {new Date(alert.created_at).toLocaleString()}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Dispatcher-only: live route monitor with per-route Chat/Monitor,
          mirroring DispatcherDashboardScreen.tsx's "Active Routes Monitor". */}
      {!isLead && (
        <div data-tour="trn.active_routes" className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
          <h3 className="text-lg font-semibold text-gray-800 mb-4">Active Routes Monitor</h3>
          {routes.length === 0 ? (
            <p className="text-gray-500 text-center py-8">No active routes for the current program.</p>
          ) : (
            <div className="space-y-3">
              {routes.map((route) => {
                const badge = getRouteStatusBadge(route);
                const assignedSeats = route.total_seats ?? Math.max(route.expected_attendance + (route.capacity_gap ?? 0), 0);
                const unreadCount = (routeMessages[route.id] || []).filter((m) => !m.is_read).length;
                const routeAlertCount = alerts.filter((a) => a.route_id === route.id).length;

                return (
                  <div key={route.id} className="p-4 rounded-lg border border-gray-100 bg-gray-50">
                    <div className="flex items-start justify-between gap-3 mb-3">
                      <div>
                        <p className="font-semibold text-gray-800">{route.name}</p>
                        <p className="text-xs text-gray-500">{formatRouteCode(route.id)} | {route.meeting_point_address}</p>
                      </div>
                      <span className={`px-2 py-1 rounded text-xs font-bold whitespace-nowrap ${badgeClasses[badge.type]}`}>
                        {badge.label}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 mb-3">
                      <div className="bg-white rounded-lg py-2 text-center border border-gray-100">
                        <p className="font-bold text-gray-800">{assignedSeats}</p>
                        <p className="text-[11px] text-gray-500">Seats</p>
                      </div>
                      <div className="bg-white rounded-lg py-2 text-center border border-gray-100">
                        <p className="font-bold text-gray-800">{route.expected_attendance}</p>
                        <p className="text-[11px] text-gray-500">Expected</p>
                      </div>
                      <div className="bg-white rounded-lg py-2 text-center border border-gray-100">
                        <p className={`font-bold ${routeAlertCount > 0 ? 'text-red-600' : 'text-gray-800'}`}>{routeAlertCount}</p>
                        <p className="text-[11px] text-gray-500">Alerts</p>
                      </div>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-orange-600">
                        {(route.capacity_gap ?? 0) < 0
                          ? `${Math.abs(route.capacity_gap ?? 0)} seat capacity gap`
                          : route.pickup_time_window || 'Operational'}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => setSelectedRouteId(route.id)}
                          title="Open route chat"
                          className="relative w-8 h-8 flex items-center justify-center rounded-lg bg-primary-100 text-primary-700 hover:bg-primary-200"
                        >
                          <MessageCircle className="w-4 h-4" />
                          {unreadCount > 0 && (
                            <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-red-500 border border-white" />
                          )}
                        </button>
                        <button
                          onClick={() => setSelectedRouteId(route.id)}
                          className="px-3 py-1.5 rounded-lg bg-blue-500 text-white text-xs font-semibold hover:bg-blue-600"
                        >
                          Monitor
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Lead: Active Shifts list + summary footer, as on the phone. */}
      {isLead && (
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
          <h3 className="text-lg font-semibold text-gray-800 mb-4">Active Shifts - {routes.length} Routes</h3>
          {routes.length === 0 ? (
            <p className="text-gray-500 text-center py-6">No routes for the current program.</p>
          ) : (
            <div className="divide-y divide-gray-100">
              {routes.slice(0, 5).map((route) => (
                <div key={route.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-gray-800">{route.name}</p>
                    <p className="text-xs text-gray-500">{formatRouteCode(route.id)} {route.meeting_point_address}</p>
                    <p className="text-xs text-gray-500">
                      {route.expected_attendance} Expected · {(route.capacity_gap ?? 0) < 0 ? `${Math.abs(route.capacity_gap ?? 0)} short on seats` : `${route.capacity_gap ?? 0} spare seats`}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <button onClick={() => setSelectedRouteId(route.id)} aria-label={`View ${route.name}`}
                      className="px-3 py-1.5 rounded-lg bg-blue-100 text-blue-700 text-xs font-semibold hover:bg-blue-200">View</button>
                    {(route.capacity_gap ?? 0) < 0 && (
                      <span className="px-2 py-0.5 rounded bg-red-100 text-red-700 text-xs font-bold">Shortage</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="flex items-center justify-between mt-4 pt-3 border-t border-gray-100 text-sm font-semibold text-gray-600">
            <span>{activeRouteCount} active</span>
            <span>{flaggedRoutes.length} flagged</span>
          </div>
        </div>
      )}

      {/* Program Details */}
      {programs.length > 0 && (
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
          <h3 className="text-lg font-semibold text-gray-800 mb-4">Program Venues</h3>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="text-left text-sm text-gray-500 border-b">
                  <th className="pb-3 font-medium">Program</th>
                  <th className="pb-3 font-medium">Venue</th>
                  <th className="pb-3 font-medium">Status</th>
                  <th className="pb-3 font-medium">Pickup Window</th>
                  <th className="pb-3 font-medium">Return Window</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {programs.map((program) => (
                  <tr key={program.id} className="text-sm">
                    <td className="py-3 font-medium text-gray-700">{program.name}</td>
                    <td className="py-3 text-gray-600">{program.venue_name}</td>
                    <td className="py-3">
                      <span className={`px-2 py-1 rounded-full text-xs font-medium ${getStatusColor(program.status)}`}>
                        {program.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="py-3 text-gray-600">{program.pickup_window}</td>
                    <td className="py-3 text-gray-600">{program.return_window}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

export default TransportDashboard;
