import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { transportApi, chatApi } from '../../services/api';
import { TransportOperationsLog, TransportTeamGroup, TransportProgram } from '../../types';
import { getDispatcherId } from '../../utils/transportDispatcher';
import BroadcastModal from '../../components/modals/BroadcastModal';

type LogTab = 'all' | 'program' | 'route' | 'vehicle' | 'alert' | 'return';

// What each tab shows. The log records: program, route, route_data_log, vehicle,
// vehicle_assignment, vehicle_request, alert, return_transport and
// return_vehicle_assignment, so those are grouped into a few plain tabs.
const TAB_TYPES: Record<Exclude<LogTab, 'all'>, string[]> = {
  program: ['program'],
  route: ['route', 'route_data_log'],
  vehicle: ['vehicle', 'vehicle_assignment', 'vehicle_request'],
  alert: ['alert'],
  return: ['return_transport', 'return_vehicle_assignment'],
};
const TAB_LABELS: Record<LogTab, string> = {
  all: 'ALL',
  program: 'PROGRAMS',
  route: 'ROUTES',
  vehicle: 'VEHICLES',
  alert: 'ALERTS',
  return: 'RETURNS',
};
const TABS: LogTab[] = ['all', 'program', 'route', 'vehicle', 'alert', 'return'];
const matchesTab = (tab: LogTab, entityType: string) => tab === 'all' || TAB_TYPES[tab].includes(entityType);
const formatTimeAgo = (iso?: string) => {
  if (!iso) return 'Now';
  const diff = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (diff < 60) return `${diff} min ago`;
  if (diff < 1440) return `${Math.floor(diff / 60)} hr ago`;
  return `${Math.floor(diff / 1440)} day ago`;
};

interface OperationsLogProps {
  // Where "Message Dispatcher" opens Team Chat. Defaults to the Transport
  // dashboard's chat page; M&E passes its own.
  chatPath?: string;
  // The phone's "Alerts" button opens the Transport alerts page. M&E has no
  // equivalent page on web, so it can hide the button.
  alertsPath?: string | null;
}

const OperationsLog: React.FC<OperationsLogProps> = ({
  chatPath = '/transport?page=chat',
  alertsPath = '/transport?page=alerts',
}) => {
  const navigate = useNavigate();
  const [logs, setLogs] = useState<TransportOperationsLog[]>([]);
  const [team, setTeam] = useState<TransportTeamGroup[]>([]);
  const [activeProgram, setActiveProgram] = useState<TransportProgram | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<LogTab>('all');
  const [showBroadcast, setShowBroadcast] = useState(false);
  const [messaging, setMessaging] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        const [logRes, programsRes, teamRes] = await Promise.all([
          transportApi.getTransportOperationsLog(),
          transportApi.getAllTransportPrograms().catch(() => null),
          transportApi.getMyTransportTeam().catch(() => null),
        ]);
        if (logRes.success) setLogs(logRes.data || []);
        if (programsRes?.success) {
          setActiveProgram((programsRes.data || []).find((p) => p.status === 'pickup_active' || p.status === 'return_active'));
        }
        if (teamRes?.success) setTeam(teamRes.data || []);
      } catch (error) {
        console.error('Failed to fetch operations log:', error);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const visibleLogs = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return logs
      .filter((log) => matchesTab(activeTab, log.entity_type))
      .filter((log) => {
        if (!query) return true;
        return `${log.action} ${log.details || ''}`.toLowerCase().includes(query);
      })
      .slice(0, 100);
  }, [activeTab, logs, searchQuery]);

  const handleMessageDispatcher = async () => {
    const dispatcherId = getDispatcherId(team, activeProgram);
    if (!dispatcherId) {
      navigate(chatPath);
      return;
    }
    setMessaging(true);
    try {
      await chatApi.createDirectChat(dispatcherId);
    } catch (error) {
      console.error('Failed to open chat with dispatcher:', error);
    } finally {
      setMessaging(false);
      navigate(chatPath);
    }
  };

  if (loading && !logs.length) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-500"></div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-gray-800">Operations Log</h1>
        <p className="text-gray-600">Transport activity feed</p>
      </div>

      <div data-tour="trn.oplog_tabs" className="flex gap-2 overflow-x-auto pb-1">
        {TABS.map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            aria-label={`${TAB_LABELS[tab].toLowerCase()} tab`}
            className={`px-3.5 py-2 rounded-lg border text-xs font-bold whitespace-nowrap ${
              activeTab === tab
                ? 'bg-primary-500 border-primary-500 text-white'
                : 'bg-white border-gray-200 text-gray-500 hover:bg-gray-50'
            }`}
          >
            {TAB_LABELS[tab]}
          </button>
        ))}
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-[18px] h-[18px] text-gray-400" />
        <input
          type="text"
          placeholder="Search logs..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full pl-10 pr-4 py-3 text-sm bg-white border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500"
        />
      </div>

      <p className="text-[11px] text-gray-500">{visibleLogs.length} of {logs.length} entries shown</p>

      <div className="space-y-2.5">
        {visibleLogs.map((log) => {
          const authorName = log.user
            ? `${log.user.firstname || ''} ${log.user.lastname || ''}`.trim() || 'System'
            : 'System';
          return (
            <div key={log.id} className="bg-white rounded-[14px] border border-gray-200 p-3">
              <div className="flex gap-2.5">
                <span className="w-[42px] flex-shrink-0 text-[11px] text-gray-500">
                  {new Date(log.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="flex-1 text-[13px] font-bold text-gray-800 truncate">{authorName}</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-700">
                      {(log.entity_type || '').toUpperCase()}
                    </span>
                  </div>
                  <p className="text-xs font-bold text-gray-800 mb-1">
                    {log.action}{log.entity_name ? ` · ${log.entity_name}` : ''}
                  </p>
                  <p className="text-xs text-gray-500 leading-[17px] mb-1">{log.details || 'No additional details'}</p>
                  <p className="text-[11px] text-gray-500">Log ID {log.id} · {formatTimeAgo(log.created_at)}</p>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          onClick={handleMessageDispatcher}
          disabled={messaging}
          aria-label="Message dispatcher"
          className="flex-1 min-w-[96px] py-3 rounded-[10px] bg-primary-500 text-white text-[11px] font-bold hover:bg-primary-600 disabled:opacity-60"
        >
          Message Dispatcher
        </button>
        <button
          onClick={() => setShowBroadcast(true)}
          aria-label="Broadcast instruction"
          className="flex-1 min-w-[96px] py-3 rounded-[10px] bg-primary-700 text-white text-[11px] font-bold hover:bg-primary-800"
        >
          Broadcast Instruction
        </button>
        {alertsPath && (
          <button
            onClick={() => navigate(alertsPath)}
            aria-label="Alerts"
            className="flex-1 min-w-[96px] py-3 rounded-[10px] bg-red-500 text-white text-[11px] font-bold hover:bg-red-600"
          >
            Alerts
          </button>
        )}
      </div>

      {showBroadcast && <BroadcastModal onClose={() => setShowBroadcast(false)} />}
    </div>
  );
};

export default OperationsLog;
