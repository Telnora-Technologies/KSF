import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { transportApi, chatApi } from '../../services/api';
import { useAuth } from '../../hooks/useAuth';
import { getDispatcherId } from '../../utils/transportDispatcher';
import { TransportProgram, TransportAlert, TransportTeamGroup } from '../../types';

type AlertTab = 'pending' | 'resolved';
type LeadFilter = 'critical' | 'warning' | 'all';
type BadgeType = 'error' | 'warning' | 'info' | 'success';

const BADGE_CLASSES: Record<BadgeType, string> = {
  error: 'bg-red-100 text-red-700',
  warning: 'bg-yellow-100 text-yellow-700',
  info: 'bg-blue-100 text-blue-700',
  success: 'bg-green-100 text-green-700',
};

const StatusBadge: React.FC<{ label: string; type: BadgeType }> = ({ label, type }) => (
  <span className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-bold ${BADGE_CLASSES[type]}`}>{label}</span>
);

const formatRouteCode = (routeId?: number) => `KSF-${String(routeId || 0).padStart(4, '0')}`;

const formatTimeAgo = (iso?: string) => {
  if (!iso) return 'Now';
  const diffMins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (diffMins < 60) return `${diffMins} min ago`;
  if (diffMins < 1440) return `${Math.floor(diffMins / 60)} hr ago`;
  return `${Math.floor(diffMins / 1440)} day ago`;
};

const severityRank = (alert: TransportAlert) => {
  if (alert.severity === 'critical' || alert.severity === 'high') return 0;
  if (alert.severity === 'medium') return 1;
  return 2;
};

const AlertsManagement: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const basePath = location.pathname;
  const isLead = user?.selectedRole === 'transport_lead';

  const [alerts, setAlerts] = useState<TransportAlert[]>([]);
  const [programs, setPrograms] = useState<TransportProgram[]>([]);
  const [team, setTeam] = useState<TransportTeamGroup[]>([]);
  const [focusedAlert, setFocusedAlert] = useState<TransportAlert | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedProgram, setSelectedProgram] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<AlertTab>('pending');
  const [leadFilter, setLeadFilter] = useState<LeadFilter>('critical');
  const [resolvingAlertId, setResolvingAlertId] = useState<number | null>(null);
  const [resolveNote, setResolveNote] = useState('');
  const [actioningId, setActioningId] = useState<number | null>(null);

  // Same program the phone uses: the one currently in pickup, unless the
  // dropdown (web-only) picks another one.
  const activeProgram = useMemo(
    () =>
      selectedProgram
        ? programs.find((p) => p.id === selectedProgram)
        : programs.find((p) => p.status === 'pickup_active'),
    [programs, selectedProgram]
  );

  const focusedAlertId = searchParams.get('id') ? Number(searchParams.get('id')) : undefined;

  const fetchPrograms = useCallback(async () => {
    try {
      const [programsRes, teamRes] = await Promise.all([
        transportApi.getAllTransportPrograms(),
        transportApi.getMyTransportTeam().catch(() => null),
      ]);
      if (programsRes.success) setPrograms(programsRes.data || []);
      if (teamRes?.success) setTeam(teamRes.data || []);
    } catch (error) {
      console.error('Failed to fetch programs:', error);
    }
  }, []);

  const fetchAlerts = useCallback(async () => {
    if (!activeProgram) {
      setAlerts([]);
      return;
    }
    try {
      const res = await transportApi.getProgramAlerts(activeProgram.id, activeTab === 'resolved');
      if (res.success) setAlerts(res.data || []);
    } catch (error) {
      console.error('Failed to fetch alerts:', error);
    }
  }, [activeProgram, activeTab]);

  // An escalation notification always points at one specific alert, which
  // may belong to a different program than the active one - fetched by id so
  // it always lands on the real alert (same as the phone).
  const fetchFocused = useCallback(async () => {
    if (!focusedAlertId) {
      setFocusedAlert(null);
      return;
    }
    try {
      const res = await transportApi.getTransportAlertById(focusedAlertId);
      if (res.success) setFocusedAlert(res.data || null);
    } catch (error) {
      console.error('Failed to fetch alert:', error);
    }
  }, [focusedAlertId]);

  useEffect(() => {
    fetchPrograms().finally(() => setLoading(false));
  }, [fetchPrograms]);

  useEffect(() => {
    fetchAlerts();
  }, [fetchAlerts]);

  useEffect(() => {
    fetchFocused();
  }, [fetchFocused]);

  const refreshAll = () => {
    fetchAlerts();
    fetchFocused();
  };

  const sortedAlerts = useMemo(
    () =>
      [...alerts].sort((a, b) => {
        const diff = severityRank(a) - severityRank(b);
        if (diff !== 0) return diff;
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      }),
    [alerts]
  );

  const handleMarkInProgress = async (alertId: number) => {
    setActioningId(alertId);
    try {
      await transportApi.markTransportAlertInProgress(alertId);
      refreshAll();
    } catch (error) {
      console.error('Failed to mark alert in progress:', error);
    } finally {
      setActioningId(null);
    }
  };

  const handleEscalate = async (alertId: number) => {
    setActioningId(alertId);
    try {
      await transportApi.escalateTransportAlert(alertId);
      refreshAll();
    } catch (error) {
      console.error('Failed to escalate alert:', error);
    } finally {
      setActioningId(null);
    }
  };

  const handleResolve = async () => {
    if (resolvingAlertId === null || !resolveNote.trim()) return;
    try {
      await transportApi.resolveTransportAlert(resolvingAlertId, resolveNote.trim());
      setResolvingAlertId(null);
      setResolveNote('');
      refreshAll();
    } catch (error) {
      console.error('Failed to resolve alert:', error);
    }
  };

  const closeResolveModal = () => {
    setResolvingAlertId(null);
    setResolveNote('');
  };

  const goToRoute = () => navigate(`${basePath}?page=routes`);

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

  const actionBtn = 'px-2.5 py-2 rounded-lg text-[11px] font-bold text-white disabled:opacity-60';

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-500"></div>
      </div>
    );
  }

  const header = (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold text-gray-800">Alerts &amp; Tasks</h1>
        <p className="text-gray-600">{activeProgram?.name || 'No active pickup program right now'}</p>
      </div>
      <select
        value={selectedProgram || ''}
        onChange={(e) => setSelectedProgram(e.target.value ? parseInt(e.target.value) : null)}
        className="w-full sm:w-auto px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
      >
        <option value="">Active pickup program</option>
        {programs.map((prog) => (
          <option key={prog.id} value={prog.id}>{prog.name}</option>
        ))}
      </select>
    </div>
  );

  const resolveModal = resolvingAlertId !== null && (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-6">
      <div className="bg-white rounded-2xl p-5 w-full max-w-[420px] space-y-3">
        <h2 className="text-base font-bold text-gray-800">Resolve Alert</h2>
        <textarea
          value={resolveNote}
          onChange={(e) => setResolveNote(e.target.value)}
          rows={4}
          placeholder="Resolution note (required)..."
          className="w-full px-3 py-3 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500"
        />
        <div className="flex items-center justify-end gap-2.5">
          <button onClick={closeResolveModal} className="px-3.5 py-2.5 rounded-lg text-sm font-semibold text-gray-500 hover:bg-gray-100">
            Cancel
          </button>
          <button
            onClick={handleResolve}
            disabled={!resolveNote.trim()}
            className="px-4 py-2.5 rounded-lg text-sm font-bold text-white bg-green-500 hover:bg-green-600 disabled:opacity-50"
          >
            Resolve
          </button>
        </div>
      </div>
    </div>
  );

  if (isLead) {
    const visibleAlerts = sortedAlerts.filter((alert) => {
      if (leadFilter === 'all') return true;
      if (leadFilter === 'critical') return severityRank(alert) === 0;
      return severityRank(alert) > 0;
    });

    return (
      <div className="space-y-4">
        {header}

        {focusedAlert && (
          <div className="bg-white rounded-2xl border border-red-500 p-3 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge label="ESCALATED TO YOU" type="error" />
              <span className="flex-1 text-[13px] font-bold text-red-600">
                {focusedAlert.title} {focusedAlert.route_id ? formatRouteCode(focusedAlert.route_id) : ''}
              </span>
            </div>
            <p className="text-[13px] text-gray-800">{focusedAlert.description}</p>
            <p className="text-[11px] text-gray-500">Updated {formatTimeAgo(focusedAlert.updated_at || focusedAlert.created_at)}</p>
            {!focusedAlert.is_resolved && (
              <div className="flex flex-wrap gap-2">
                {focusedAlert.status !== 'in_progress' && (
                  <button
                    onClick={() => handleMarkInProgress(focusedAlert.id)}
                    disabled={actioningId === focusedAlert.id}
                    className={`${actionBtn} bg-primary-500 hover:bg-primary-600`}
                  >
                    In Progress
                  </button>
                )}
                <button onClick={() => setResolvingAlertId(focusedAlert.id)} className={`${actionBtn} bg-primary-500 hover:bg-primary-600`}>
                  Resolve
                </button>
              </div>
            )}
          </div>
        )}

        <div className="flex gap-2">
          {(['critical', 'warning', 'all'] as LeadFilter[]).map((filter) => (
            <button
              key={filter}
              onClick={() => setLeadFilter(filter)}
              className={`flex-1 py-2 rounded-lg border text-xs font-bold ${
                leadFilter === filter
                  ? 'bg-primary-500 border-primary-500 text-white'
                  : 'bg-white border-gray-200 text-gray-500 hover:bg-gray-50'
              }`}
            >
              {filter.toUpperCase()}
            </button>
          ))}
        </div>

        <div className="bg-white rounded-2xl border border-gray-200 p-3.5 space-y-1">
          <p className="text-[15px] font-bold text-gray-800">
            {visibleAlerts.length} Alerts ({visibleAlerts.filter((alert) => alert.status === 'escalated').length} Escalated)
          </p>
          <p className="text-[11px] text-gray-500">
            Updated {formatTimeAgo(visibleAlerts[0]?.updated_at || visibleAlerts[0]?.created_at)}
          </p>
        </div>

        <div className="space-y-2.5">
          {visibleAlerts.map((alert) => {
            const statusLabel =
              alert.status === 'escalated' ? 'ESCALATED' :
              alert.status === 'in_progress' ? 'IN PROGRESS' :
              alert.status === 'resolved' ? 'RESOLVED' : 'NEW';
            const statusType: BadgeType =
              alert.status === 'escalated' ? 'error' :
              alert.status === 'in_progress' ? 'warning' :
              'info';
            return (
              <div key={alert.id} className="bg-white rounded-[14px] border border-gray-200 p-3 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="flex-1 text-sm font-bold text-gray-800">
                    {alert.title} {alert.route_id ? formatRouteCode(alert.route_id) : ''}
                  </p>
                  <StatusBadge label={statusLabel} type={statusType} />
                </div>
                <p className="text-xs text-gray-500 leading-[17px]">{alert.description}</p>
                <p className="text-[11px] text-gray-500">Updated {formatTimeAgo(alert.updated_at || alert.created_at)}</p>
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={handleMessageDispatcher}
            className="flex-1 min-w-[96px] bg-primary-500 hover:bg-primary-600 text-white rounded-[10px] py-3 text-[11px] font-bold"
          >
            Message Dispatcher
          </button>
          <button
            onClick={() => navigate(`${basePath}?page=emergency-push`)}
            className="flex-1 min-w-[96px] bg-primary-700 hover:bg-primary-800 text-white rounded-[10px] py-3 text-[11px] font-bold"
          >
            Broadcast Instruction
          </button>
          <button
            onClick={() => visibleAlerts[0] && handleEscalate(visibleAlerts[0].id)}
            className="flex-1 min-w-[96px] bg-red-500 hover:bg-red-600 text-white rounded-[10px] py-3 text-[11px] font-bold"
          >
            Escalate
          </button>
        </div>

        {resolveModal}
      </div>
    );
  }

  const criticalAlerts = sortedAlerts.filter((alert) => severityRank(alert) === 0);
  const standardGroups = Array.from(
    sortedAlerts
      .filter((alert) => severityRank(alert) > 0)
      .reduce((map, alert) => {
        const key = `${alert.route_id || 0}`;
        map.set(key, [...(map.get(key) || []), alert]);
        return map;
      }, new Map<string, TransportAlert[]>())
      .entries()
  ).map(([routeId, items]) => ({ routeId: Number(routeId), items, latest: items[0] }));

  return (
    <div className="space-y-4">
      {header}

      <div className="flex gap-2">
        {(['pending', 'resolved'] as AlertTab[]).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`px-3.5 py-2 rounded-lg border text-xs font-bold ${
              activeTab === tab
                ? 'bg-primary-500 border-primary-500 text-white'
                : 'bg-white border-gray-200 text-gray-500 hover:bg-gray-50'
            }`}
          >
            {tab === 'pending' ? 'Pending' : 'Resolved'}
          </button>
        ))}
      </div>

      {activeTab === 'pending' ? (
        <>
          <div data-tour="trn.alerts_list" className="bg-white rounded-2xl border border-gray-200 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-bold text-gray-800">Critical Alerts - {criticalAlerts.length}</h2>
              <ChevronRight className="w-4 h-4 text-gray-400" />
            </div>

            {criticalAlerts.length ? (
              criticalAlerts.map((alert) => (
                <div key={alert.id} className="bg-white rounded-[14px] border border-red-500 p-3 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge label="URGENT" type="error" />
                    <span className="flex-1 text-[13px] font-bold text-red-600">
                      {formatRouteCode(alert.route_id)} {alert.title}
                    </span>
                    {alert.type === 'capacity_shortage' && <StatusBadge label="SHORTAGE" type="warning" />}
                  </div>
                  <p className="text-[13px] leading-[18px] text-gray-800">{alert.description}</p>
                  <p className="text-[11px] text-gray-500">Coordinator update | {formatTimeAgo(alert.created_at)}</p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => handleMarkInProgress(alert.id)}
                      disabled={actioningId === alert.id}
                      className={`${actionBtn} bg-primary-500 hover:bg-primary-600`}
                    >
                      In Progress
                    </button>
                    <button
                      onClick={() => handleEscalate(alert.id)}
                      disabled={actioningId === alert.id}
                      className={`${actionBtn} bg-red-500 hover:bg-red-600`}
                    >
                      Escalate
                    </button>
                    <button onClick={() => setResolvingAlertId(alert.id)} data-tour="trn.alert_resolve" className={`${actionBtn} bg-primary-500 hover:bg-primary-600`}>
                      Resolve
                    </button>
                    <button onClick={goToRoute} className="px-2.5 py-2 rounded-lg text-[11px] font-bold text-gray-800 bg-white border border-gray-200 hover:bg-gray-50">
                      View All Critical
                    </button>
                  </div>
                </div>
              ))
            ) : (
              <p className="text-[13px] text-gray-500">No critical alerts.</p>
            )}
          </div>

          {standardGroups.map((group, index) => (
            <div key={`${group.routeId}-${index}`} className="bg-white rounded-2xl border border-gray-200 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-[15px] font-bold text-gray-800">Standard Alerts - {group.items.length}</h2>
                <ChevronRight className="w-4 h-4 text-gray-400" />
              </div>
              {group.items.map((alert) => (
                <div key={alert.id} className="bg-white rounded-xl p-3 space-y-1">
                  <p className="text-[13px] font-bold text-gray-800">{alert.title} {formatRouteCode(alert.route_id)}</p>
                  <p className="text-xs text-gray-500 leading-[17px]">{alert.description}</p>
                  <p className="text-[11px] text-gray-500">Updated {formatTimeAgo(alert.created_at)}</p>
                </div>
              ))}
              <div className="flex items-center justify-between gap-2.5">
                <button onClick={goToRoute} className="bg-green-500 hover:bg-green-600 text-white px-3 py-2 rounded-lg text-[11px] font-bold">
                  {group.latest?.title.includes('Delayed') ? 'Proceed to Route' : 'View Route'}
                </button>
              </div>
            </div>
          ))}
        </>
      ) : (
        <div className="bg-white rounded-2xl border border-gray-200 p-3.5">
          {sortedAlerts.length ? (
            sortedAlerts.map((alert) => (
              <div key={alert.id} className="py-2.5 border-b border-gray-200 last:border-b-0 space-y-1">
                <p className="text-[13px] font-bold text-gray-800">{formatRouteCode(alert.route_id)} {alert.title}</p>
                <p className="text-xs text-gray-500 leading-[17px]">{alert.description}</p>
                <p className="text-[11px] text-gray-500">Resolved {formatTimeAgo(alert.resolved_at || alert.updated_at)}</p>
              </div>
            ))
          ) : (
            <p className="text-[13px] text-gray-500">No resolved alerts.</p>
          )}
        </div>
      )}

      {resolveModal}
    </div>
  );
};

export default AlertsManagement;
